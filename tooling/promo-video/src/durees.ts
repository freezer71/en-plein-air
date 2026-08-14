/**
 * SOURCE UNIQUE du montage V12 « Une rando, six stations » : stations,
 * durées et repères de synchro. Scènes, légendes et mixage audio (via
 * scripts/mixage.mjs, Node 24 type-stripping) dérivent tous d'ici : ce
 * fichier ne doit JAMAIS importer `remotion` ni React.
 *
 * Montage en COUPES FRANCHES calées sur la musique, plans inégaux exprès :
 * ample → staccato (montage éclair) → posé → climax → respiration → final.
 * La vidéo est SANS VOIX : légendes écran + musique + SFX.
 */

export const FPS = 30;

export interface StationDef {
  id: string;
  /** Durée en frames (30 fps). */
  duree: number;
}

/** Montage principal — 900 frames = 30 s pile. */
const DEFS: readonly StationDef[] = [
  { id: "appel", duree: 105 },    // 3,5 s — le papier se dessine, le téléphone entre
  { id: "preparer", duree: 180 }, // 6 s — montage éclair : 4 micro-coupes de 45 f
  { id: "guider", duree: 135 },   // 4,5 s — à plat vu de haut, le puck avance
  { id: "orage", duree: 210 },    // 7 s — climax, la SEULE plongée dans l'écran
  { id: "bivouac", duree: 150 },  // 5 s — soir doré, zones autorisées
  { id: "cta", duree: 120 },      // 4 s — face caméra, badge, mentions
];

/** Cut 15 s — 450 frames : appel écourté → orage → CTA. */
const DEFS_15: readonly StationDef[] = [
  { id: "appel", duree: 90 },
  { id: "orage", duree: 210 },
  { id: "cta", duree: 150 },
];

export interface Station extends StationDef {
  /** Frame de début dans le montage. */
  debut: number;
}

function calcule(defs: readonly StationDef[]): Station[] {
  const stations: Station[] = [];
  let curseur = 0;
  for (const def of defs) {
    stations.push({ ...def, debut: curseur });
    curseur += def.duree;
  }
  return stations;
}

export const STATIONS: readonly Station[] = calcule(DEFS);
export const STATIONS_15: readonly Station[] = calcule(DEFS_15);
export const TOTAL_FRAMES = STATIONS.reduce((s, c) => s + c.duree, 0);
export const TOTAL_FRAMES_15 = STATIONS_15.reduce((s, c) => s + c.duree, 0);

/** Station par id — null si absente du montage (cut 15 s). */
export function station(
  stations: readonly Station[],
  id: string,
): Station | null {
  return stations.find((s) => s.id === id) ?? null;
}

/** Micro-coupes du montage éclair, locales à `preparer` (4 plans de 45 f). */
export const MICRO_COUPES = [0, 45, 90, 135] as const;

/**
 * Repères ABSOLUS du montage — partagés entre scènes, légendes et
 * scripts/mixage.mjs. Calculés depuis la liste de stations passée :
 * le montage principal et le cut 15 s obtiennent chacun les leurs.
 */
export function reperes(stations: readonly Station[]) {
  const prep = station(stations, "preparer");
  const orage = station(stations, "orage");
  const cta = station(stations, "cta");
  if (!orage || !cta) throw new Error("Montage sans orage ou sans CTA");
  return {
    /** Débuts de station (hors frame 0) : un thump par coupe franche. */
    coupes: stations.slice(1).map((s) => s.debut),
    /** Micro-coupes du montage éclair (vide sur le cut 15 s). */
    microCoupes: prep ? MICRO_COUPES.map((d) => prep.debut + d) : [],
    /** Apparition de la légende « 4 000 sentiers » (accent doux). */
    quatreMille: prep ? prep.debut + 12 : null,
    tonnerre: orage.debut + 78,
    /** L'écran remplit le cadre (fin de plongée). */
    pleinCadre: orage.debut + 96,
    pluie: orage.debut + 108,
    ctaBadge: cta.debut + 30,
    ctaAction: cta.debut + 58,
  };
}
