import { router } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandLockup } from '@/components/brand-lockup';
import { Contours } from '@/components/contours';
import { EmergencyCard } from '@/components/emergency-card';
import { GrBlaze } from '@/components/gr-blaze';
import { TrashIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { BottomTabInset, Fonts, MaxContentWidth, Radii, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useOfflinePacks, type PackInfo } from '@/features/offline/offline-packs';
import { useTheme } from '@/hooks/use-theme';
import { t } from '@/lib/i18n';
import { MAP_STYLES } from '@/lib/map-styles';
import { useThemePreference } from '@/lib/theme-preference';

/** Pages légales publiées sur le site, ouvertes dans un navigateur in-app. */
const LEGAL_BASE_URL = 'https://enpleinair.koumalabs.org';
const LEGAL_LINKS = [
  { key: 'privacy', path: '/confidentialite', labelKey: 'legal.privacy' },
  { key: 'terms', path: '/cgu', labelKey: 'legal.terms' },
  { key: 'notice', path: '/mentions-legales', labelKey: 'legal.notice' },
  { key: 'cookies', path: '/cookies', labelKey: 'legal.cookies' },
  { key: 'osm', path: '/donnees-osm', labelKey: 'legal.osmData' },
] as const;

/** Profil — reprend la composition du héros du site : balise GR, titre Fraunces. */
export default function ProfilScreen() {
  const theme = useTheme();
  const { status, user, logout } = useSession();
  const { packs, remove } = useOfflinePacks();
  const preference = useThemePreference((s) => s.preference);
  const setPreference = useThemePreference((s) => s.setPreference);

  const confirmRemovePack = (pack: PackInfo) => {
    Alert.alert(t('offline.deletePackTitle'), t('offline.deletePackMessage', { name: pack.name }), [
      { text: t('offline.cancel'), style: 'cancel' },
      {
        text: t('offline.deletePackConfirm'),
        style: 'destructive',
        onPress: () => remove(pack.slug),
      },
    ]);
  };

  return (
    <ThemedView style={styles.container}>
      <Contours />
      <SafeAreaView style={styles.safeArea}>
        {/* Scrollable : selon l'état (connecté, packs hors-ligne), le contenu
            dépasse la hauteur d'écran et passerait sous la barre d'onglets. */}
        <ScrollView contentContainerStyle={styles.content} testID="profil-scroll">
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
              <View style={styles.profileActions}>
                <Button
                  label={t('account.open')}
                  variant="secondary"
                  size="sm"
                  onPress={() => router.push('/compte')}
                  testID="home-account"
                />
                <Button
                  label={t('auth.logout')}
                  variant="danger"
                  size="sm"
                  onPress={() => void logout()}
                  testID="home-logout"
                />
              </View>
            </View>
          )}

          {/* Apparence — bascule Clair / Sombre / Système du thème de l'app. */}
          <ThemedView
            type="backgroundElement"
            style={[styles.appearanceCard, { borderColor: theme.contour }]}
            testID="appearance-card">
            <ThemedText type="subtitle">{t('settings.appearance')}</ThemedText>
            <SegmentedControl
              accessibilityLabel={t('settings.appearance')}
              options={[
                { value: 'light', label: t('settings.themeLight'), testID: 'theme-mode-light' },
                { value: 'dark', label: t('settings.themeDark'), testID: 'theme-mode-dark' },
                { value: 'system', label: t('settings.themeSystem'), testID: 'theme-mode-system' },
              ]}
              value={preference}
              onChange={setPreference}
            />
          </ThemedView>

          {/* Cartes de tuiles téléchargées pour la consultation hors-ligne. */}
          <ThemedView
            type="backgroundElement"
            style={[styles.offlineCard, { borderColor: theme.contour }]}
            testID="offline-packs">
            <ThemedText type="subtitle">{t('offline.sectionTitle')}</ThemedText>
            {packs.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                {t('offline.sectionEmpty')}
              </ThemedText>
            ) : (
              packs.map((pack) => (
                <View key={pack.slug} style={[styles.packRow, { borderColor: theme.contour }]}>
                  <View style={styles.packInfo}>
                    <ThemedText type="small" style={styles.packName}>
                      {pack.name}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {pack.status === 'downloading'
                        ? t('offline.packDownloading', {
                            percent: pack.percent,
                            style: t(MAP_STYLES[pack.styleId].labelKey),
                          })
                        : t('offline.packSize', {
                            size: formatMo(pack.sizeBytes),
                            style: t(MAP_STYLES[pack.styleId].labelKey),
                          })}
                    </ThemedText>
                  </View>
                  <PressableScale
                    haptic="warning"
                    onPress={() => confirmRemovePack(pack)}
                    hitSlop={8}
                    accessibilityLabel={`${t('offline.deletePackConfirm')} ${pack.name}`}
                    testID={`pack-delete-${pack.slug}`}>
                    <TrashIcon size={18} color={theme.blaze} />
                  </PressableScale>
                </View>
              ))
            )}
          </ThemedView>

          {/* Numéros de secours, toujours à portée depuis le Profil. Sans
              coordonnées ici : cet écran ne doit pas demander la géolocalisation
              (la position live est proposée pendant le guidage). */}
          <EmergencyCard />

          {/* Informations légales — ouvrent les pages du site en navigateur in-app. */}
          <ThemedView
            type="backgroundElement"
            style={[styles.legalCard, { borderColor: theme.contour }]}
            testID="legal-card">
            <ThemedText type="subtitle">{t('legal.sectionTitle')}</ThemedText>
            {LEGAL_LINKS.map((link, index) => (
              <PressableScale
                key={link.key}
                haptic="selection"
                accessibilityRole="link"
                accessibilityLabel={t(link.labelKey)}
                testID={`legal-${link.key}`}
                onPress={() => void openBrowserAsync(`${LEGAL_BASE_URL}${link.path}`)}
                style={[
                  styles.legalRow,
                  index > 0 && { borderTopWidth: 1, borderColor: theme.contour },
                ]}>
                <ThemedText type="small">{t(link.labelKey)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  ↗
                </ThemedText>
              </PressableScale>
            ))}
          </ThemedView>

          {/* Signature co-brandée, comme le footer du site. */}
          <BrandLockup />
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

/** Taille d'un pack en Mo entiers (min 1 dès qu'un octet est stocké). */
function formatMo(bytes: number): number {
  if (bytes <= 0) return 0;
  return Math.max(1, Math.round(bytes / (1024 * 1024)));
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    flexDirection: 'row',
  },
  safeArea: {
    flex: 1,
    maxWidth: MaxContentWidth,
  },
  content: {
    // flexGrow : quand le contenu tient à l'écran (déconnecté, sans pack), le
    // héros s'étire comme avant ; au-delà, la page défile.
    flexGrow: 1,
    paddingHorizontal: Spacing.four,
    alignItems: 'stretch',
    gap: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.three,
  },
  heroSection: {
    justifyContent: 'center',
    // flexBasis auto (et non 0 comme `flex: 1`) : dans un ScrollView, le héros
    // garde sa hauteur naturelle au lieu d'être écrasé quand la page déborde.
    flexGrow: 1,
    flexBasis: 'auto',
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
    marginBottom: Spacing.three,
    alignItems: 'flex-start',
  },
  profileActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  appearanceCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.two,
    marginBottom: Spacing.three,
  },
  offlineCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.two,
    marginBottom: Spacing.three,
  },
  packRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    borderTopWidth: 1,
    paddingTop: Spacing.two,
  },
  packInfo: {
    flex: 1,
    gap: 2,
  },
  packName: {
    fontFamily: Fonts.sansSemiBold,
  },
  legalCard: {
    borderRadius: Radii.card,
    borderWidth: 1,
    padding: Spacing.four,
    gap: Spacing.two,
    marginBottom: Spacing.three,
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingTop: Spacing.two,
  },
});
