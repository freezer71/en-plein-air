import * as FileSystem from 'expo-file-system';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';

import { formatDurationMin } from '@epa/core';
import { EffortBadge } from '@/components/effort-badge';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MapMarker, TrailMap } from '@/components/trail-map';
import { Button } from '@/components/ui/button';
import { Radii, Spacing } from '@/constants/theme';
import { api, useSession } from '@/features/auth/session';
import { toPolyline } from '@/features/trails/api';
import { deleteUserTrail, useUserTrail } from '@/features/user-trails/api';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

export default function UserTrailDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: trail, loading } = useUserTrail(id);
  const signedIn = useSession((s) => s.status) === 'signedIn';

  const line = useMemo(() => (trail ? toPolyline(trail.geometry) : []), [trail]);
  const [exporting, setExporting] = useState(false);
  const [busy, setBusy] = useState(false);

  const exportGpx = async () => {
    if (!trail) return;
    setExporting(true);
    try {
      const res = await api.GET('/me/trails/{trailId}/gpx', {
        params: { path: { trailId: id } },
        parseAs: 'text',
      });
      if (!res.data) return;
      const file = new FileSystem.File(FileSystem.Paths.cache, `${id}.gpx`);
      if (file.exists) file.delete();
      file.write(res.data);
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/gpx+xml',
        UTI: 'com.topografix.gpx',
        dialogTitle: trail.name,
      });
    } catch {
      // Partage annulé ou export impossible : rien à faire.
    } finally {
      setExporting(false);
    }
  };

  const confirmDelete = () => {
    Alert.alert(
      t('userTrails.deleteConfirmTitle'),
      t('userTrails.deleteConfirmMessage'),
      [
        { text: t('userTrails.cancel'), style: 'cancel' },
        {
          text: t('userTrails.delete'),
          style: 'destructive',
          onPress: () => void remove(),
        },
      ],
    );
  };

  const remove = async () => {
    setBusy(true);
    const ok = await deleteUserTrail(id);
    setBusy(false);
    if (ok) router.back();
  };

  if (loading || !trail) {
    return (
      <ThemedView style={styles.loader}>
        <ActivityIndicator />
      </ThemedView>
    );
  }

  const spots = trail.bivouacSpots ?? [];
  const pois = trail.pois ?? [];

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: trail.name }} />
      <View style={styles.mapContainer}>
        <TrailMap line={line}>
          {spots.map((spot, i) => (
            <MapMarker key={`spot-${i}`} lngLat={[spot.lng, spot.lat]}>
              <View style={styles.spotMarker}>
                <ThemedText style={styles.markerEmoji}>⛺</ThemedText>
              </View>
            </MapMarker>
          ))}
          {pois.map((poi, i) => (
            <MapMarker key={`poi-${i}`} lngLat={[poi.lng, poi.lat]}>
              <View
                style={
                  poi.kind === 'camp'
                    ? styles.campMarker
                    : poi.potable
                      ? styles.waterMarker
                      : styles.waterMarkerUntreated
                }>
                <ThemedText style={styles.markerEmoji}>
                  {poi.kind === 'camp' ? '🏕' : '💧'}
                </ThemedText>
              </View>
            </MapMarker>
          ))}
        </TrailMap>
      </View>

      <ScrollView style={styles.sheet} contentContainerStyle={styles.sheetContent}>
        <ThemedText type="title">{trail.name}</ThemedText>
        <View style={styles.badgeRow}>
          {trail.effortLevel != null && <EffortBadge level={trail.effortLevel} />}
          {trail.ref && <ThemedText type="small">{trail.ref}</ThemedText>}
        </View>
        {trail.description ? (
          <ThemedText style={styles.description}>{trail.description}</ThemedText>
        ) : null}

        <View style={styles.statsRow}>
          <Stat label={t('trail.distance')} value={`${(trail.lengthM / 1000).toFixed(1)} km`} />
          {trail.ascentM != null && <Stat label={t('trail.ascent')} value={`${trail.ascentM} m`} />}
          {trail.descentM != null && <Stat label={t('trail.descent')} value={`${trail.descentM} m`} />}
          {trail.durationEstMin != null && (
            <Stat label={t('trail.duration')} value={formatDurationMin(trail.durationEstMin)} />
          )}
          {trail.effortLevel != null && (
            <Stat label={t('trail.effort')} value={`${trail.effortLevel}/5`} />
          )}
        </View>

        {(spots.length > 0 || pois.length > 0) && (
          <ThemedView
            type="backgroundElement"
            style={[styles.infoCard, { borderColor: theme.contour }]}>
            {spots.length > 0 && (
              <ThemedText type="small" themeColor="textSecondary">
                {t('checkpoints.suggested', { count: spots.length })}
              </ThemedText>
            )}
            {pois.filter((p) => p.kind === 'water').length +
              pois.filter((p) => p.kind === 'camp').length >
              0 && (
              <ThemedText type="small" themeColor="textSecondary" testID="user-trail-poi-count">
                {t('trail.poiCount', {
                  water: pois.filter((p) => p.kind === 'water').length,
                  camp: pois.filter((p) => p.kind === 'camp').length,
                })}
              </ThemedText>
            )}
          </ThemedView>
        )}

        <ThemedText type="small" themeColor="textSecondary">
          {t('trail.estimatedNote')}
        </ThemedText>

        <Button
          label={t('trail.exportGpx')}
          variant="ghost"
          fullWidth
          loading={exporting}
          onPress={() => void exportGpx()}
          testID="user-trail-export-gpx"
        />
        <Button
          label={t('userTrails.delete')}
          variant="secondary"
          fullWidth
          loading={busy}
          disabled={!signedIn}
          onPress={confirmDelete}
          testID="user-trail-delete"
        />
      </ScrollView>
    </ThemedView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="subtitle">{value}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapContainer: {
    height: 260,
  },
  spotMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: '#2e7d46',
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterMarkerUntreated: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#208AEF',
    backgroundColor: '#f6f3ea',
    alignItems: 'center',
    justifyContent: 'center',
  },
  campMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#ffffff',
    backgroundColor: '#b26a00',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerEmoji: {
    fontSize: 13,
    lineHeight: 17,
  },
  sheet: {
    flex: 1,
  },
  sheetContent: {
    padding: Spacing.four,
    gap: Spacing.three,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  description: {
    lineHeight: 22,
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.four,
  },
  stat: {
    gap: 2,
  },
  infoCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.two,
  },
});
