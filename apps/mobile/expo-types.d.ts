// Rend les déclarations de types d'Expo (modules '*.css' / '*.module.css',
// images, etc. — voir expo/types/global.d.ts) disponibles au typecheck, y
// compris en CI où le fichier généré `expo-env.d.ts` (gitignoré) est absent.
// Sans cette référence, `pnpm typecheck` échoue sur les imports CSS
// (`@/global.css`, `animated-icon.module.css`).
/// <reference types="expo/types" />
