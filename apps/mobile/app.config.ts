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
 *
 * Attention : sans options, le plugin expo-location injecte SES textes par
 * défaut (en anglais) pour NSLocationAlways*, NSLocationAlwaysAndWhenInUse* et
 * NSMotionUsageDescription. On reprend donc la main dessus (config-plugins
 * retire la clé du plist sur `false`, et l'écrase sur une chaîne) :
 *   - les deux clés « Always » sont supprimées : aucun code ne demande le
 *     suivi en arrière-plan, et les déclarer est un motif de rejet ;
 *   - NSMotionUsageDescription est CONSERVÉE, avec un texte français. La
 *     supprimer fait échouer la validation Apple à l'upload (erreur 90683) :
 *     le binaire d'expo-location référence CoreMotion, et une purpose string
 *     est exigée dès qu'une API sensible est référencée, même inutilisée.
 * Corollaire : les purpose strings vivent ici, dans les options du plugin, et
 * nulle part ailleurs — une seule source de vérité.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "En Plein Air",
  slug: "en-plein-air",
  owner: "tharsan71",
  version: "1.2.0",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  scheme: "enpleinair",
  userInterfaceStyle: "automatic",
  ios: {
    icon: "./assets/expo.icon",
    bundleIdentifier: "app.koumalabs.enpleinair",
    // Universal Links : les fiches sentier du site s'ouvrent dans l'app.
    // Le versant serveur est apps/web/public/.well-known/apple-app-site-association
    // (appID = <TeamID>.app.koumalabs.enpleinair) ; l'alias de route
    // src/app/sentiers/[slug].tsx fait le pont web (pluriel) → app (singulier).
    associatedDomains: ["applinks:enpleinair.koumalabs.org"],
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      // La fiche App Store déduit sa liste « Langues » des localisations
      // déclarées par le binaire — il n'existe aucun champ éditable côté App
      // Store Connect. Le template Expo laisse CFBundleDevelopmentRegion à
      // $(DEVELOPMENT_LANGUAGE), que Xcode résout depuis `developmentRegion =
      // en` du pbxproj : l'app, 100 % française, s'affichait donc « Anglais ».
      // Une valeur littérale écrase la variable au prebuild (le provider
      // infoPlist applique la config par-dessus le plist du template).
      // « fr » et non « fr-FR » : un iPhone en fr-CA ou fr-BE correspond
      // aussi. CFBundleAllowMixedLocalizations reste absente à dessein — sans
      // effet sur la fiche, elle ouvrirait les ressources localisées des
      // frameworks embarqués (MapLibre en embarque une soixantaine).
      CFBundleDevelopmentRegion: "fr",
      CFBundleLocalizations: ["fr"],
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
    [
      "expo-location",
      {
        locationWhenInUsePermission:
          "Votre position affiche votre progression sur le sentier et permet le guidage pendant la randonnée.",
        locationAlwaysPermission: false,
        locationAlwaysAndWhenInUsePermission: false,
        motionUsagePermission:
          "Les données de mouvement de l'appareil affinent la précision du suivi de votre progression pendant le guidage.",
        isIosBackgroundLocationEnabled: false,
        isAndroidBackgroundLocationEnabled: false,
      },
    ],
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
