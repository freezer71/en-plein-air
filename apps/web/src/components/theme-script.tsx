/**
 * Script anti-FOUC : pose `data-theme="light"|"dark"` sur <html> AVANT le
 * premier paint, en résolvant la préférence stockée. Doit rester le PREMIER
 * enfant de <body> pour s'exécuter au plus tôt.
 *
 * La logique est alignée sur `resolveTheme()` de @epa/core/theme :
 *   - "dark"                          → dark
 *   - "light"                         → light
 *   - "system" / absent / illisible   → suit `prefers-color-scheme`
 * Le mode « système » n'est jamais matérialisé dans le DOM : l'attribut est
 * toujours résolu en clair ou sombre (cf. store `@/lib/theme`).
 */
const THEME_SCRIPT =
  'document.documentElement.dataset.theme=(function(){try{var p=localStorage.getItem("epa.theme");if(p==="dark"||(p!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))return"dark"}catch(e){}return"light"})()';

export function ThemeScript() {
  return <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />;
}
