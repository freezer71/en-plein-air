// Config Metro par défaut d'Expo + prise en charge des assets .html (la vue 3D
// embarque une page maplibre-gl auto-suffisante, cf. assets/three-d/).
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('html');

module.exports = config;
