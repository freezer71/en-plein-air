import { router } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Contours } from '@/components/contours';
import { GrBlaze } from '@/components/gr-blaze';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { BottomTabInset, MaxContentWidth, Radii, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';

/** Profil — reprend la composition du héros du site : balise GR, titre Fraunces. */
export default function ProfilScreen() {
  const theme = useTheme();
  const { status, user, logout } = useSession();

  return (
    <ThemedView style={styles.container}>
      <Contours />
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.heroSection}>
          <View style={styles.eyebrow}>
            <GrBlaze />
            <ThemedText type="smallBold" style={[styles.eyebrowText, { color: theme.blaze }]}>
              {t('app.eyebrow')}
            </ThemedText>
          </View>
          <ThemedText type="title" style={styles.heroTitle}>
            {t('app.name')}
          </ThemedText>
          <ThemedText themeColor="textSecondary">{t('app.tagline')}</ThemedText>
        </View>

        {status === 'loading' && <ActivityIndicator />}

        {status === 'signedOut' && (
          <View style={styles.actions}>
            <Button
              label={t('auth.login')}
              fullWidth
              onPress={() => router.push('/login')}
              testID="home-login"
            />
            <Button
              label={`${t('auth.noAccount')} ${t('auth.register')}`}
              variant="ghost"
              size="sm"
              fullWidth
              onPress={() => router.push('/register')}
              testID="home-register"
            />
          </View>
        )}

        {status === 'signedIn' && user && (
          <View
            style={[
              styles.profileCard,
              { backgroundColor: theme.backgroundElement, borderColor: theme.contour },
            ]}>
            <ThemedText type="small" themeColor="textSecondary">
              {t('auth.signedInAs')}
            </ThemedText>
            <ThemedText type="subtitle">{user.displayName || user.email}</ThemedText>
            <Button
              label={t('auth.logout')}
              variant="danger"
              size="sm"
              onPress={() => void logout()}
              testID="home-logout"
            />
          </View>
        )}

        <ThemedText type="small" themeColor="textSecondary" style={styles.safetyNote}>
          {t('safety.emergencyNumber')}
        </ThemedText>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    flexDirection: 'row',
  },
  safeArea: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    alignItems: 'stretch',
    gap: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.three,
    maxWidth: MaxContentWidth,
  },
  heroSection: {
    justifyContent: 'center',
    flex: 1,
    gap: Spacing.two,
  },
  eyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginBottom: Spacing.two,
  },
  eyebrowText: {
    textTransform: 'uppercase',
    letterSpacing: 2,
  },
  heroTitle: {
    fontSize: 40,
    lineHeight: 46,
  },
  actions: {
    gap: Spacing.two,
    paddingBottom: Spacing.five,
  },
  profileCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.two,
    marginBottom: Spacing.five,
    alignItems: 'flex-start',
  },
  safetyNote: {
    textAlign: 'center',
  },
});
