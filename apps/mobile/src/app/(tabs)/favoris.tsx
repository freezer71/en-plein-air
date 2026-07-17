import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Contours } from '@/components/contours';
import { GrBlaze } from '@/components/gr-blaze';
import { OfflineBanner } from '@/components/offline-banner';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TrailRow } from '@/components/trail-row';
import { TrailRowSkeleton } from '@/components/trail-row-skeleton';
import { Button } from '@/components/ui/button';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useSavedTrails } from '@/features/trails/api';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

const SKELETON_ROWS = [0, 1, 2, 3, 4];

/** Onglet Favoris : les sentiers sauvegardés, synchronisés avec le site. */
export default function FavorisScreen() {
  const theme = useTheme();
  const sessionStatus = useSession((s) => s.status);
  const signedIn = sessionStatus === 'signedIn';
  const saved = useSavedTrails(signedIn);

  // Un favori ajouté ailleurs (fiche, web) doit apparaître au retour ici.
  useFocusEffect(
    useCallback(() => {
      if (signedIn) saved.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sessionStatus]),
  );

  // Pull-to-refresh : rejoue le reload sans retomber sur les fantômes (qui ne
  // s'affichent qu'au premier chargement, quand aucune donnée n'est encore là).
  const [refreshing, setRefreshing] = useState(false);
  const refreshSawLoading = useRef(false);
  const onRefresh = useCallback(() => {
    refreshSawLoading.current = false;
    setRefreshing(true);
    saved.reload();
  }, [saved.reload]);
  useEffect(() => {
    if (!refreshing) return;
    if (saved.loading) refreshSawLoading.current = true;
    else if (refreshSawLoading.current) setRefreshing(false);
  }, [refreshing, saved.loading]);

  return (
    <ThemedView style={styles.container}>
      <Contours opacity={0.7} />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.titleRow}>
          <GrBlaze />
          <ThemedText type="title">{t('favorites.title')}</ThemedText>
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {t('favorites.subtitle')}
        </ThemedText>

        {signedIn && <OfflineBanner stale={saved.stale} storedAt={saved.storedAt} />}

        {sessionStatus === 'signedOut' && (
          <View style={styles.messageBox}>
            <ThemedText style={styles.centered}>
              {t('favorites.signedOut')}
            </ThemedText>
            <Button
              label={t('auth.login')}
              onPress={() => router.push('/login')}
              testID="favoris-login"
            />
          </View>
        )}

        {/* Fantômes au tout premier chargement seulement — pas pendant un
            pull-to-refresh, où la liste (et son indicateur) doit rester. */}
        {signedIn && saved.loading && !refreshing && saved.data == null && (
          <View style={styles.listContent}>
            {SKELETON_ROWS.map((k) => (
              <TrailRowSkeleton key={k} />
            ))}
          </View>
        )}

        {signedIn && !(saved.loading && !refreshing && saved.data == null) && (
          <FlatList
            data={saved.data ?? []}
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
              refreshing ? null : saved.error ? (
                <View style={styles.messageBox}>
                  <ThemedText style={styles.centered} themeColor="textSecondary">
                    {t('trails.loadError')}
                  </ThemedText>
                  <Button
                    label={t('trails.retry')}
                    variant="secondary"
                    onPress={saved.reload}
                    testID="favorites-retry"
                  />
                </View>
              ) : (
                <View style={styles.messageBox}>
                  <ThemedText style={styles.centered} themeColor="textSecondary">
                    {t('favorites.empty')}
                  </ThemedText>
                  <Button
                    label={t('favorites.explore')}
                    variant="secondary"
                    onPress={() => router.push('/')}
                    testID="favoris-explore"
                  />
                </View>
              )
            }
            renderItem={({ item }) => <TrailRow trail={item} />}
          />
        )}
      </SafeAreaView>
    </ThemedView>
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
});
