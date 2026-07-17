import {
  Archivo_400Regular,
  Archivo_500Medium,
  Archivo_600SemiBold,
  Archivo_700Bold,
} from '@expo-google-fonts/archivo';
import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { LogBox, useColorScheme } from 'react-native';

// Avertissement émis par certaines tuiles OpenFreeMap (géométrie invalide
// dans une couche de lignes) : connu, cosmétique, et sa bannière LogBox
// masque l'interface en dev.
LogBox.ignoreLogs([/Invalid geometry in line layer/]);

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { Colors, Fonts } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { t } from '@/lib/i18n';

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

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const bootstrap = useSession((s) => s.bootstrap);
  const [fontsLoaded] = useFonts({
    Fraunces_600SemiBold,
    Archivo_400Regular,
    Archivo_500Medium,
    Archivo_600SemiBold,
    Archivo_700Bold,
  });

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  if (!fontsLoaded) {
    return null; // l'écran de lancement reste affiché
  }

  const scheme = colorScheme === 'dark' ? 'dark' : 'light';

  return (
    <ThemeProvider value={navigationTheme(scheme)}>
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
      </Stack>
    </ThemeProvider>
  );
}
