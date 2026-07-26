import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatDurationMin } from '@epa/core';
import { Contours } from '@/components/contours';
import { GrBlaze } from '@/components/gr-blaze';
import { ArrowRightIcon, BackpackIcon } from '@/components/icons';
import { OfflineBanner } from '@/components/offline-banner';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { BottomTabInset, Radii, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useMyTrips, type Trip } from '@/features/trips/api';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/** Onglet Trips : les trips multi-jours planifiés, synchronisés au compte. */
export default function TripsScreen() {
  const theme = useTheme();
  const sessionStatus = useSession((s) => s.status);
  const signedIn = sessionStatus === 'signedIn';
  const trips = useMyTrips(signedIn);

  // Un trip créé depuis une fiche (ou sur le web) apparaît au retour ici.
  useFocusEffect(
    useCallback(() => {
      if (signedIn) trips.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sessionStatus]),
  );

  // Pull-to-refresh : on n'éteint l'indicateur qu'après avoir vu le chargement
  // repartir puis se terminer (pas d'extinction prématurée sur l'état stale).
  const [refreshing, setRefreshing] = useState(false);
  const refreshSawLoading = useRef(false);
  const onRefresh = useCallback(() => {
    refreshSawLoading.current = false;
    setRefreshing(true);
    trips.reload();
  }, [trips.reload]);
  useEffect(() => {
    if (!refreshing) return;
    if (trips.loading) refreshSawLoading.current = true;
    else if (refreshSawLoading.current) setRefreshing(false);
  }, [refreshing, trips.loading]);

  return (
    <ThemedView style={styles.container}>
      <Contours opacity={0.7} />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.titleRow}>
          <GrBlaze />
          <ThemedText type="title">{t('trips.title')}</ThemedText>
        </View>
        <Pressable
          onPress={() => router.push('/guide-sac')}
          testID="trips-guide-link"
          accessibilityRole="button">
          <View style={styles.guideLink}>
            <BackpackIcon size={16} color={theme.textSecondary} />
            <ThemedText type="small" themeColor="textSecondary">
              {t('trips.guideLink')}
            </ThemedText>
            <ArrowRightIcon size={14} color={theme.textSecondary} />
          </View>
        </Pressable>

        {signedIn && <OfflineBanner stale={trips.stale} storedAt={trips.storedAt} />}

        {sessionStatus === 'signedOut' && (
          <View style={styles.messageBox}>
            <ThemedText style={styles.centered}>{t('trips.signedOut')}</ThemedText>
            <Button
              label={t('auth.login')}
              onPress={() => router.push('/login')}
              testID="trips-login"
            />
          </View>
        )}

        {/* Spinner au tout premier chargement seulement : pendant un
            pull-to-refresh, la liste (et son indicateur) reste affichée. */}
        {signedIn && trips.loading && !refreshing && trips.data == null && (
          <ActivityIndicator style={styles.loader} />
        )}

        {signedIn && !(trips.loading && !refreshing && trips.data == null) && (
          <FlatList
            data={trips.data ?? []}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={theme.blaze}
                colors={[theme.blaze]}
              />
            }
            ListEmptyComponent={
              refreshing ? null : (
                <View style={styles.messageBox}>
                  <ThemedText style={styles.centered} themeColor="textSecondary">
                    {trips.error ? t('trips.loadError') : t('trips.empty')}
                  </ThemedText>
                  {trips.error && (
                    <Button
                      label={t('trails.retry')}
                      variant="secondary"
                      onPress={trips.reload}
                      testID="trips-retry"
                    />
                  )}
                  <Button
                    label={t('favorites.explore')}
                    variant="secondary"
                    onPress={() => router.push('/')}
                    testID="trips-explore"
                  />
                </View>
              )
            }
            renderItem={({ item }) => <TripCard trip={item} />}
          />
        )}
      </SafeAreaView>
    </ThemedView>
  );
}

function TripCard({ trip }: { trip: Trip }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={() => router.push(`/trip/${trip.id}`)}
      testID={`trip-${trip.id}`}>
      <ThemedView
        type="backgroundElement"
        style={[styles.card, { borderColor: theme.contour }]}>
        <ThemedText type="subtitle">{trip.trail.name}</ThemedText>
        <ThemedText type="small">
          {t('trips.dayCount', { count: trip.days })}
          {'  ·  '}
          {t('trips.peopleCount', { count: trip.partySize })}
          {trip.trail.durationEstMin != null &&
            `  ·  ${formatDurationMin(trip.trail.durationEstMin)}`}
        </ThemedText>
        {trip.startDate && (
          <ThemedText type="small" themeColor="textSecondary">
            {t('trips.departOn', { date: trip.startDate })}
          </ThemedText>
        )}
      </ThemedView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.three,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginTop: Spacing.three,
  },
  guideLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  loader: {
    marginTop: Spacing.six,
  },
  messageBox: {
    marginTop: Spacing.six,
    gap: Spacing.three,
    alignItems: 'center',
  },
  centered: {
    textAlign: 'center',
  },
  listContent: {
    gap: Spacing.two,
    paddingTop: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.three,
  },
  card: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.three,
    gap: Spacing.one,
  },
});
