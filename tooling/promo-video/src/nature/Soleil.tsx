/**
 * LE soleil de la vidéo — un seul dessin partagé par toutes les scènes
 * (paysage de montagne, forêt) : halo doux, huit rayons en rotation lente
 * qui respirent, disque plein. Seule la teinte varie avec l'heure (lever
 * orangé → jour doré), jamais la structure.
 */

export const Soleil: React.FC<{
  cx: number;
  cy: number;
  r: number;
  couleur: string;
  /** Pilote la rotation et la respiration des rayons. */
  frame: number;
}> = ({ cx, cy, r, couleur, frame }) => {
  const rot = frame / 6;
  return (
    <g>
      <circle cx={cx} cy={cy} r={r * 1.6} fill={couleur} opacity={0.16} />
      {/* Rayons fins et courts — délicats, pas bruts. */}
      <g stroke={couleur} strokeWidth={r * 0.055} strokeLinecap="round" opacity={0.85}>
        {Array.from({ length: 8 }, (_, i) => {
          const a = ((i * 45 + rot) * Math.PI) / 180;
          const l = r * (0.28 + 0.06 * Math.sin(frame / 60 + i * 1.3));
          const d0 = r * 1.32;
          return (
            <line
              key={i}
              x1={cx + Math.cos(a) * d0}
              y1={cy + Math.sin(a) * d0}
              x2={cx + Math.cos(a) * (d0 + l)}
              y2={cy + Math.sin(a) * (d0 + l)}
            />
          );
        })}
      </g>
      <circle cx={cx} cy={cy} r={r} fill={couleur} />
    </g>
  );
};
