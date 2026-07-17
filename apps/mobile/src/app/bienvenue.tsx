import { router } from 'expo-router';
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Contours } from '@/components/contours';
import { GrBlaze } from '@/components/gr-blaze';
import { MountainIcon, SunsetIcon, TentIcon } from '@/components/icons';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Spacing } from '@/constants/theme';
import { markWelcomeSeen } from '@/features/onboarding/first-launch';
import { useTheme } from '@/hooks/use-theme';
import { requestLocationPermission } from '@/hooks/use-user-location';
import { t } from '@/lib/i18n';

/**
 * Onboarding un écran, présenté en modale au tout premier lancement : promesse
 * de l'app en trois lignes, puis trois portes de sortie — explorer la vallée
 * pilote, autoriser la géoloc (moment de priming), ou passer. Toutes marquent
 * l'onboarding comme vu : il ne se represente plus.
 */
export default function BienvenueScreen() {
  const theme = useTheme();

  const dismiss = () => {
    markWelcomeSeen();
    router.back();
  };

  const locate = async () => {
    // Priming : la permission n'est demandée qu'ici, sur un geste explicite.
    await requestLocationPermission();
    dismiss();
  };

  return (
    <ThemedView style={styles.container} testID="welcome-screen">
      <Contours opacity={0.6} />
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        <View style={styles.hero}>
          <GrBlaze width={34} />
          <ThemedText type="title" style={styles.title}>
            {t('welcome.title')}
          </ThemedText>
          <ThemedText themeColor="textSecondary" style={styles.subtitle}>
            {t('welcome.subtitle')}
          </ThemedText>
        </View>

        <View style={styles.promises}>
          <PromiseRow
            icon={<TentIcon size={26} color={theme.text} />}
            text={t('welcome.promiseTrails')}
          />
          <PromiseRow
            icon={<MountainIcon size={26} color={theme.text} />}
            text={t('welcome.promiseOffline')}
          />
          <PromiseRow
            icon={<SunsetIcon size={26} color={theme.text} />}
            text={t('welcome.promiseWeather')}
          />
        </View>

        <View style={styles.actions}>
          <Button
            label={t('welcome.explore')}
            fullWidth
            onPress={dismiss}
            testID="welcome-explore"
          />
          <Button
            label={t('welcome.locate')}
            variant="secondary"
            fullWidth
            onPress={() => void locate()}
            testID="welcome-locate"
          />
          <Button
            label={t('welcome.skip')}
            variant="ghost"
            fullWidth
            onPress={dismiss}
            testID="welcome-skip"
          />
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

function PromiseRow({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <View style={styles.promise}>
      <View style={styles.promiseIcon}>{icon}</View>
      <ThemedText style={styles.promiseText}>{text}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safe: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    justifyContent: 'space-between',
  },
  hero: {
    marginTop: Spacing.six,
    gap: Spacing.three,
  },
  title: {
    marginTop: Spacing.two,
  },
  subtitle: {
    lineHeight: 22,
  },
  promises: {
    gap: Spacing.four,
  },
  promise: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  promiseIcon: {
    width: 34,
    alignItems: 'center',
  },
  promiseText: {
    flex: 1,
    lineHeight: 22,
  },
  actions: {
    gap: Spacing.two,
    marginBottom: Spacing.four,
  },
});
