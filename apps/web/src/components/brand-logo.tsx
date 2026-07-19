/**
 * Logo d'En Plein Air — la montagne aux nuages sur pastille papier,
 * même dessin que l'icône de l'app (apps/mobile/scripts/epa-full.svg).
 * SVG inline : net à toutes les tailles, lisible sur thème clair et sombre.
 * Palette fixe (hex codés) volontairement : c'est l'icône de l'app, identique
 * au mobile ; comme une icône iOS elle garde ses couleurs sur fond sombre.
 */
export function BrandLogo({ size = 30 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      aria-hidden
      focusable="false">
      <rect width="1024" height="1024" rx="212" fill="#f6f3ea" />
      <path
        d="M-40 872 C 200 822, 320 922, 560 872 S 900 812, 1070 862"
        fill="none"
        stroke="#8a9a90"
        strokeOpacity="0.35"
        strokeWidth="14"
      />
      <polygon points="170,780 380,360 590,780" fill="#3f6150" />
      <g fill="#fffdf6">
        <circle cx="320" cy="560" r="34" />
        <circle cx="370" cy="538" r="44" />
        <circle cx="420" cy="565" r="30" />
        <rect x="295" y="560" width="160" height="38" rx="19" />
      </g>
      <polygon points="330,780 620,240 700,780" fill="#1e3a2b" />
      <polygon points="620,240 920,780 700,780" fill="#2e5b45" />
      <path d="M620 240 L676 345 L648 330 L620 362 L592 332 L564 345 Z" fill="#fffdf6" />
      <rect x="460" y="648" width="84" height="56" rx="8" fill="#fffdf6" />
      <path d="M460 676 h84 v20 a8 8 0 0 1 -8 8 h-68 a8 8 0 0 1 -8 -8 Z" fill="#c0331b" />
      <g fill="#fffdf6">
        <circle cx="615" cy="505" r="44" />
        <circle cx="688" cy="478" r="58" />
        <circle cx="758" cy="508" r="40" />
        <rect x="575" y="512" width="230" height="44" rx="22" />
      </g>
    </svg>
  );
}
