import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { ActivityIndicator, ScrollView, Share, StyleSheet, View } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatClock, formatDistanceM, type OutingMarker } from '@epa/core';
import { GrBlaze } from '@/components/gr-blaze';
import { PeopleIcon, PhotoIcon, PinIcon, TentIcon, type IconProps } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TrailMap } from '@/components/trail-map';
import { Button } from '@/components/ui/button';
import { Fonts, Spacing } from '@/constants/theme';
import { toPolyline, useTrail } from '@/features/trails/api';
import { useTheme } from '@/hooks/use-theme';
import { haptic } from '@/lib/haptics';
import { t } from '@/lib/i18n';

/** Icône du marqueur selon son type (mêmes dessins que sur la carte). */
function markerIcon(kind: OutingMarker['kind'], props: IconProps) {
  switch (kind) {
    case 'tente':
      return <TentIcon {...props} />;
    case 'amis':
      return <PeopleIcon {...props} />;
    case 'vue':
      return <PhotoIcon {...props} />;
    default:
      return <PinIcon {...props} />;
  }
}

/** Balise GR « tamponnée » : arrive en gros, translucide, puis se pose net. */
const stampKeyframe = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 2.4 }, { rotate: '-8deg' }] },
  55: {
    opacity: 1,
    transform: [{ scale: 0.9 }, { rotate: '-8deg' }],
    easing: Easing.out(Easing.quad),
  },
  100: { opacity: 1, transform: [{ scale: 1 }, { rotate: '-8deg' }] },
});

/**
 * Récap de fin de sortie : le tracé plein cadre, la durée et la distance en
 * gros, les marqueurs posés, et la balise GR « tamponnée » en récompense.
 * Alimenté par les paramètres de navigation (aucune reprise : la sortie
 * active a déjà été purgée par l'écran de guidage avant d'arriver ici).
 */
export default function OutingRecapScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{
    slug: string;
    name?: string;
    elapsedMs?: string;
    traveledM?: string;
    markers?: string;
  }>();

  const { data: trail } = useTrail(params.slug);
  const line = useMemo(
    () => (trail ? toPolyline(trail.geometry) : []),
    [trail],
  );

  const name = params.name ?? trail?.name ?? '';
  const elapsedMs = Number(params.elapsedMs ?? 0);
  const traveledM = Number(params.traveledM ?? 0);
  const markers = useMemo<OutingMarker[]>(() => {
    if (!params.markers) return [];
    try {
      const parsed = JSON.parse(params.markers) as OutingMarker[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [params.markers]);

  const duration = formatClock(elapsedMs);
  const distance = formatDistanceM(traveledM);

  // Retour haptique de réussite à l'arrivée sur le récap.
  useEffect(() => {
    haptic.success();
  }, []);

  const onShare = () => {
    void Share.share({
      message: t('recap.shareMessage', { name, distance, duration }),
    }).catch(() => {});
  };

  const onClose = () => {
    // Retour à l'Explorer : on dépile toute la navigation de la sortie.
    if (router.canDismiss()) router.dismissAll();
    else router.replace('/');
  };

  return (
    <ThemedView style={styles.container} testID="recap-screen">
      <Stack.Screen options={{ title: t('recap.title'), headerBackVisible: false }} />

      <View style={styles.mapContainer}>
        {/* Rendu une fois le tracé prêt (relu du cache) : la carte se cadre
            alors sur l'emprise dès son montage (fitBounds à l'init). */}
        {line.length >= 2 ? (
          <TrailMap line={line} />
        ) : (
          <View style={styles.mapPlaceholder}>
            <ActivityIndicator />
          </View>
        )}
        <Animated.View
          entering={stampKeyframe.duration(480)}
          style={styles.stamp}
          pointerEvents="none">
          <GrBlaze width={64} />
        </Animated.View>
      </View>

      <SafeAreaView edges={['bottom']} style={styles.panel}>
        <ScrollView contentContainerStyle={styles.panelContent}>
          {!!name && (
            <ThemedText type="subtitle" style={styles.name}>
              {name}
            </ThemedText>
          )}

          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <ThemedText type="small" themeColor="textSecondary">
                {t('recap.duration')}
              </ThemedText>
              <ThemedText
                style={styles.statValue}
                testID="recap-duration"
                numberOfLines={1}
                adjustsFontSizeToFit>
                {duration}
              </ThemedText>
            </View>
            <View style={styles.stat}>
              <ThemedText type="small" themeColor="textSecondary">
                {t('recap.distance')}
              </ThemedText>
              <ThemedText
                style={styles.statValue}
                testID="recap-distance"
                numberOfLines={1}
                adjustsFontSizeToFit>
                {distance}
              </ThemedText>
            </View>
          </View>

          {markers.length > 0 && (
            <View style={styles.markers}>
              <ThemedText type="small" themeColor="textSecondary">
                {t('recap.markersTitle', { count: markers.length })}
              </ThemedText>
              {markers.map((m) => (
                <View key={m.id} style={styles.markerRow}>
                  {markerIcon(m.kind, { size: 18, color: theme.text })}
                  <ThemedText type="small" style={styles.flex}>
                    {m.name}
                  </ThemedText>
                </View>
              ))}
            </View>
          )}

          <View style={styles.actions}>
            <View style={styles.flex}>
              <Button
                label={t('recap.share')}
                variant="ink"
                fullWidth
                onPress={onShare}
                testID="recap-share"
              />
            </View>
            <View style={styles.flex}>
              <Button
                label={t('recap.close')}
                variant="secondary"
                fullWidth
                onPress={onClose}
                testID="recap-close"
              />
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  mapContainer: {
    flex: 1,
  },
  mapPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stamp: {
    position: 'absolute',
    top: Spacing.four,
    right: Spacing.four,
  },
  panel: {
    maxHeight: '52%',
  },
  panelContent: {
    padding: Spacing.four,
    gap: Spacing.three,
  },
  name: {
    textAlign: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    gap: Spacing.four,
  },
  stat: {
    flex: 1,
    gap: 2,
  },
  statValue: {
    fontFamily: Fonts.display,
    fontSize: 40,
    lineHeight: 46,
    fontVariant: ['tabular-nums'],
  },
  markers: {
    gap: Spacing.two,
  },
  markerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  flex: {
    flex: 1,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.three,
  },
});
