import {
  Archivo_400Regular,
  Archivo_500Medium,
  Archivo_600SemiBold,
  Archivo_700Bold,
} from '@expo-google-fonts/archivo';
import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import { useFonts } from 'expo-font';
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  type ErrorBoundaryProps,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useRef } from 'react';
import { LogBox, Pressable, StyleSheet, Text, View } from 'react-native';

// Avertissement émis par certaines tuiles OpenFreeMap (géométrie invalide
// dans une couche de lignes) : connu, cosmétique, et sa bannière LogBox
// masque l'interface en dev.
LogBox.ignoreLogs([/Invalid geometry in line layer/]);

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { ToastHost } from '@/components/toast-host';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { useBlockedAuthorsStore } from '@/features/moderation/blocked-authors';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { t } from '@/lib/i18n';
import { showToast } from '@/lib/toast';
import { useDistanceUnit } from '@/lib/distance-unit';
import { useThemePreference } from '@/lib/theme-preference';

SplashScreen.preventAutoHideAsync();

/** Thème de navigation aligné sur l'identité topo du site (headers compris). */
function navigationTheme(scheme: 'light' | 'dark') {
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const c = Colors[scheme];
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: c.blaze,
      background: c.background,
      card: c.backgroundElement,
      text: c.text,
      border: c.contour,
    },
  };
}

/**
 * Filet de sécurité d'expo-router : remplace l'écran rouge de React Native par
 * un écran maîtrisé si une erreur de rendu remonte jusqu'à la racine. Il se rend
 * *à la place* du layout — donc pas de ThemedView ni de contexte de navigation
 * ici, uniquement les tokens du design system.
 */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const scheme = useColorScheme();
  const c = Colors[scheme];
  return (
    <View style={[errorStyles.container, { backgroundColor: c.background }]}>
      <Text style={[errorStyles.title, { color: c.text }]}>{t('errorScreen.title')}</Text>
      <Text style={[errorStyles.message, { color: c.textSecondary }]}>
        {t('errorScreen.message')}
      </Text>
      <Text style={[errorStyles.detail, { color: c.textSecondary }]} numberOfLines={3}>
        {error.message}
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        testID="error-boundary-retry"
        style={[errorStyles.button, { backgroundColor: c.blaze }]}>
        <Text style={errorStyles.buttonLabel}>{t('errorScreen.retry')}</Text>
      </Pressable>
    </View>
  );
}

const errorStyles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  title: { fontFamily: Fonts.display, fontSize: 22, textAlign: 'center' },
  message: { fontFamily: Fonts.sans, fontSize: 15, textAlign: 'center', lineHeight: 22 },
  detail: { fontFamily: Fonts.mono, fontSize: 12, textAlign: 'center' },
  button: {
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  buttonLabel: { color: '#ffffff', fontFamily: Fonts.sansSemiBold, fontSize: 16 },
});

export default function RootLayout() {
  const scheme = useColorScheme();
  const bootstrap = useSession((s) => s.bootstrap);
  const status = useSession((s) => s.status);
  const user = useSession((s) => s.user);
  const themeHydrated = useThemePreference((s) => s.hydrated);
  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    Archivo_400Regular,
    Archivo_500Medium,
    Archivo_600SemiBold,
    Archivo_700Bold,
  });

  useEffect(() => {
    void bootstrap();
    // Relit la préférence de thème (SecureStore) et applique l'override natif
    // avant le premier rendu — le splash natif masque cette lecture.
    void useThemePreference.getState().hydrate();
    // Unité des distances du guidage : pas de gate splash, le défaut km
    // affiché une fraction de seconde est sans conséquence.
    void useDistanceUnit.getState().hydrate();
  }, [bootstrap]);

  // Fond des fenêtres natives (overscroll, transitions entre écrans) : le fond
  // figé dans app.config au build ne suit pas le thème → on le pilote ici.
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(Colors[scheme].background);
  }, [scheme]);

  // Toast de bienvenue au passage signedOut → signedIn (connexion/inscription).
  // Point d'accroche neutre : l'inscription ferme sa modale sans feedback, et on
  // n'a pas à toucher auth-form.tsx ni session.ts. La restauration au démarrage
  // (loading → signedIn) n'est pas concernée : elle ne part pas de signedOut.
  const prevStatus = useRef(status);
  useEffect(() => {
    if (prevStatus.current === 'signedOut' && status === 'signedIn' && user) {
      showToast(t('toast.welcome', { name: user.displayName }), 'success');
    }
    prevStatus.current = status;
  }, [status, user]);

  // Auteurs masqués : chargés à la connexion (et à la restauration de session)
  // pour filtrer les listes servies du cache hors ligne, oubliés à la
  // déconnexion — le masquage appartient à un compte.
  useEffect(() => {
    if (status === 'signedIn') {
      void useBlockedAuthorsStore.getState().hydrate();
    } else if (status === 'signedOut') {
      useBlockedAuthorsStore.getState().clear();
    }
  }, [status]);

  if (!fontsLoaded || !themeHydrated) {
    // L'écran de lancement natif reste affiché : il masque la lecture de la
    // préférence de thème (SecureStore) → aucun flash clair→sombre au démarrage.
    return null;
  }

  return (
    <ThemeProvider value={navigationTheme(scheme)}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {/* Overlay de splash volontairement clair (calé sur l'icône) : il ne suit
          pas le thème, c'est une transition de marque de quelques centaines de ms. */}
      <AnimatedSplashOverlay />
      <Stack
        screenOptions={{
          headerTitleStyle: { fontFamily: Fonts.display, fontSize: 18 },
          headerTintColor: Colors[scheme].blaze,
          // Chevron seul, sans libellé : évite que « (tabs) » fuite dans l'UI
          // et le doublon « Lac Cornu / Lac Cornu » en guidage (iOS 26).
          headerBackButtonDisplayMode: 'minimal',
        }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="login"
          options={{ title: t('auth.login'), presentation: 'modal' }}
        />
        <Stack.Screen
          name="register"
          options={{ title: t('auth.register'), presentation: 'modal' }}
        />
        <Stack.Screen
          name="verifier-email"
          options={{ title: t('verifyEmail.title'), presentation: 'modal' }}
        />
        <Stack.Screen
          name="compte"
          options={{ title: t('account.title'), presentation: 'modal' }}
        />
        <Stack.Screen
          name="bienvenue"
          options={{ headerShown: false, presentation: 'modal' }}
        />
      </Stack>
      <ToastHost />
    </ThemeProvider>
  );
}
