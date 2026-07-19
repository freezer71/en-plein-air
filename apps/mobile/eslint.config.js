// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ["dist/*"],
  },
  {
    // Le thème effectif passe par le hook maison (préférence Clair/Sombre/Système
    // + override natif). L'import direct de `useColorScheme` depuis react-native
    // court-circuiterait la préférence utilisateur.
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{
          name: "react-native",
          importNames: ["useColorScheme"],
          message: "utiliser @/hooks/use-color-scheme",
        }],
      }],
    },
  },
  {
    // Les deux hooks eux-mêmes composent le thème système : ils ont le droit
    // d'importer `useColorScheme` de react-native.
    files: ["**/use-color-scheme.ts", "**/use-color-scheme.web.ts"],
    rules: {
      "no-restricted-imports": "off",
    },
  },
]);
