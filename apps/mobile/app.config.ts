import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Configuration Expo d'En Plein Air.
 *
 * Localisation « pendant l'utilisation » uniquement : le guidage tourne au
 * premier plan (jalon 1). Le suivi écran éteint (arrière-plan) arrivera à un
 * jalon ultérieur ; tant qu'aucun code de suivi en arrière-plan n'existe, on
 * ne déclare NI permission NI capacité d'arrière-plan — sinon rejet en review
 * App Store / Google Play (permission non justifiée par une fonctionnalité).
 * Le texte du purpose string conditionne la review — ne pas le raccourcir.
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
      NSLocationWhenInUseUsageDescription:
        "Votre position affiche votre progression sur le sentier et permet le guidage pendant la randonnée.",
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
    permissions: ["ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION"],
  },
  web: {
    output: "static",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "expo-router",
    "expo-sharing",
    "@maplibre/maplibre-react-native",
    "expo-location",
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
