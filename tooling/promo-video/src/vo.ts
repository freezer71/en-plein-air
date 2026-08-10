/**
 * Durées mesurées des clips de voix off — GÉNÉRÉ par scripts/genere-vo.mjs,
 * NE PAS ÉDITER À LA MAIN. Régénérer : `npm run vo` (ou avec des slugs).
 */

export interface ClipVo {
  fichier: string;
  durS: number;
  durF: number;
}

/** Les clips ont-ils été générés et mesurés ? */
export const VO_MESUREE = true;

export const VO: Record<string, ClipVo> = {
  "v1-aube": { fichier: "audio/vo/v1-aube.wav", durS: 2.06, durF: 62 },
  "v2-randonneuse": { fichier: "audio/vo/v2-randonneuse.wav", durS: 2.80, durF: 84 },
  "v3-guidage": { fichier: "audio/vo/v3-guidage.wav", durS: 4.23, durF: 127 },
  "v4-horsligne": { fichier: "audio/vo/v4-horsligne.wav", durS: 4.86, durF: 146 },
  "v5-meteo": { fichier: "audio/vo/v5-meteo.wav", durS: 3.58, durF: 108 },
  "v6-bivouac": { fichier: "audio/vo/v6-bivouac.wav", durS: 5.17, durF: 156 },
  "v7-bonus": { fichier: "audio/vo/v7-bonus.wav", durS: 4.62, durF: 139 },
  "v8-cta": { fichier: "audio/vo/v8-cta.wav", durS: 4.86, durF: 146 },
};
