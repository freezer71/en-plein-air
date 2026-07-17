import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Contours } from '@/components/contours';
import { GrBlaze } from '@/components/gr-blaze';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { UserTrailRow } from '@/components/user-trail-row';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { importUserTrail, useUserTrails } from '@/features/user-trails/api';
import { t } from '@/lib/i18n';

/** Onglet « Mes traces » : import de fichiers GPX privés + liste. */
export default function MesTracesScreen() {
  const sessionStatus = useSession((s) => s.status);
  const signedIn = sessionStatus === 'signedIn';
  const traces = useUserTrails(signedIn);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (signedIn) traces.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [signedIn]),
  );

  const pickAndImport = async () => {
    setError(null);
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/gpx+xml', 'application/octet-stream', '*/*'],
      copyToCacheDirectory: true,
    });
    const asset = res.assets?.[0];
    if (res.canceled || !asset) return;
    setImporting(true);
    try {
      const gpx = await new FileSystem.File(asset.uri).text();
      const name = asset.name.replace(/\.gpx$/i, '');
      const err = await importUserTrail(name, gpx);
      if (err) {
        setError(t('userTrails.importError'));
      } else {
        traces.reload();
      }
    } catch {
      setError(t('userTrails.importError'));
    } finally {
      setImporting(false);
    }
  };

  return (
    <ThemedView style={styles.container}>
      <Contours opacity={0.7} />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.titleRow}>
          <GrBlaze />
          <ThemedText type="title">{t('userTrails.title')}</ThemedText>
        </View>
        <ThemedText type="small" themeColor="textSecondary">
          {t('userTrails.subtitle')}
        </ThemedText>

        {sessionStatus === 'signedOut' && (
          <View style={styles.messageBox}>
            <ThemedText style={styles.centered}>
              {t('userTrails.signedOut')}
            </ThemedText>
            <Button
              label={t('auth.login')}
              onPress={() => router.push('/login')}
              testID="mes-traces-login"
            />
          </View>
        )}

        {signedIn && (
          <>
            <View style={styles.importRow}>
              <Button
                label={t('userTrails.import')}
                loading={importing}
                onPress={() => void pickAndImport()}
                testID="mes-traces-import"
              />
              {error && (
                <ThemedText type="small" style={styles.error}>
                  {error}
                </ThemedText>
              )}
            </View>

            {traces.loading ? (
              <ActivityIndicator style={styles.loader} />
            ) : (
              <FlatList
                data={traces.data ?? []}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.listContent}
                ListEmptyComponent={
                  traces.error ? (
                    <View style={styles.messageBox}>
                      <ThemedText style={styles.centered} themeColor="textSecondary">
                        {t('trails.loadError')}
                      </ThemedText>
                      <Button
                        label={t('trails.retry')}
                        variant="secondary"
                        onPress={traces.reload}
                        testID="user-trails-retry"
                      />
                    </View>
                  ) : (
                    <View style={styles.messageBox}>
                      <ThemedText style={styles.centered} themeColor="textSecondary">
                        {t('userTrails.empty')}
                      </ThemedText>
                    </View>
                  )
                }
                renderItem={({ item }) => <UserTrailRow trail={item} />}
              />
            )}
          </>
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
  importRow: {
    marginTop: Spacing.three,
    gap: Spacing.two,
  },
  error: {
    color: '#D0342C',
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
