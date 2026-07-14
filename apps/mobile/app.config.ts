import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Configuration Expo d'En Plein Air.
 *
 * Les permissions de localisation sont volontairement progressives :
 * « pendant l'utilisation » à l'onboarding, « toujours » demandée uniquement
 * au premier démarrage de sortie (exigence Apple 2.5.4 / prominent
 * disclosure Google Play). Les textes des purpose strings conditionnent la
 * review des stores — ne pas les raccourcir.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "En Plein Air",
  slug: "en-plein-air",
  owner: "tharsan71",
  version: "0.1.0",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: "enpleinair",
  userInterfaceStyle: "automatic",
  ios: {
    icon: "./assets/expo.icon",
    bundleIdentifier: "app.koumalabs.enpleinair",
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      UIBackgroundModes: ["location"],
      NSLocationWhenInUseUsageDescription:
        "Votre position affiche votre progression sur le sentier et permet le guidage pendant la randonnée.",
      NSLocationAlwaysAndWhenInUseUsageDescription:
        "L'accès en arrière-plan permet de poursuivre le guidage et l'enregistrement de votre trace écran éteint, et de vous alerter si vous vous écartez du sentier.",
    },
  },
  android: {
    package: "app.koumalabs.enpleinair",
    adaptiveIcon: {
      backgroundColor: "#f6f3ea",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    permissions: [
      "ACCESS_COARSE_LOCATION",
      "ACCESS_FINE_LOCATION",
      "ACCESS_BACKGROUND_LOCATION",
      "FOREGROUND_SERVICE",
      "FOREGROUND_SERVICE_LOCATION",
    ],
  },
  web: {
    output: "static",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "expo-router",
    "expo-sharing",
    "@maplibre/maplibre-react-native",
    [
      "expo-location",
      {
        isAndroidBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    "expo-task-manager",
    [
      "expo-splash-screen",
      {
        backgroundColor: "#f6f3ea",
        image: "./assets/images/splash-icon.png",
        imageWidth: 120,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    eas: {
      projectId: "3d4c8ad6-c98e-4d3f-b25b-8083f2285287",
    },
  },
});
