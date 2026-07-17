import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Contours } from '@/components/contours';
import { GrBlaze } from '@/components/gr-blaze';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { TrailRow } from '@/components/trail-row';
import { Button } from '@/components/ui/button';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useSavedTrails } from '@/features/trails/api';
import { t } from '@/lib/i18n';

/** Onglet Favoris : les sentiers sauvegardés, synchronisés avec le site. */
export default function FavorisScreen() {
  const sessionStatus = useSession((s) => s.status);
  const saved = useSavedTrails(sessionStatus === 'signedIn');

  // Un favori ajouté ailleurs (fiche, web) doit apparaître au retour ici.
  useFocusEffect(
    useCallback(() => {
      if (sessionStatus === 'signedIn') saved.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sessionStatus]),
  );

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

        {sessionStatus === 'signedIn' && saved.loading && (
          <ActivityIndicator style={styles.loader} />
        )}

        {sessionStatus === 'signedIn' && !saved.loading && (
          <FlatList
            data={saved.data ?? []}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            ListEmptyComponent={
              saved.error ? (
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
});
