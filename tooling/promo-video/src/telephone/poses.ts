/**
 * Poses du téléphone : position, échelle et rotations 3D. Pures et sans
 * dépendance — testées en node:test. La dérive lente (le téléphone n'est
 * JAMAIS statique) est une somme de sinus déphasés, déterministe.
 */

export interface Pose {
  x: number;
  y: number;
  echelle: number;
  rotX: number;
  rotY: number;
  rotZ: number;
}

export const POSE_NEUTRE: Pose = { x: 0, y: 0, echelle: 1, rotX: 0, rotY: 0, rotZ: 0 };

function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

/** Interpolation linéaire champ à champ (l'easing se fait en amont). */
export function melange(a: Pose, b: Pose, t: number): Pose {
  const k = clamp01(t);
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    echelle: a.echelle + (b.echelle - a.echelle) * k,
    rotX: a.rotX + (b.rotX - a.rotX) * k,
    rotY: a.rotY + (b.rotY - a.rotY) * k,
    rotZ: a.rotZ + (b.rotZ - a.rotZ) * k,
  };
}

/** Somme champ à champ (pose de base + dérive, + secousse éventuelle). */
export function ajoute(a: Pose, b: Pose): Pose {
  return {
    x: a.x + b.x,
    y: a.y + b.y,
    echelle: a.echelle * b.echelle,
    rotX: a.rotX + b.rotX,
    rotY: a.rotY + b.rotY,
    rotZ: a.rotZ + b.rotZ,
  };
}

/**
 * Dérive lente : rotations et translations bornées par `amplitude`
 * (degrés pour les rotations, `amplitude*4` px pour x/y), échelle 1.
 * Fréquences incommensurables : le mouvement ne boucle pas visiblement.
 */
export function derive(frame: number, amplitude: number): Pose {
  return {
    x: Math.sin(frame * 0.021) * amplitude * 4,
    y: Math.cos(frame * 0.017) * amplitude * 3,
    echelle: 1,
    rotX: Math.sin(frame * 0.013 + 1.1) * amplitude,
    rotY: Math.cos(frame * 0.019 + 0.4) * amplitude * 1.4,
    rotZ: Math.sin(frame * 0.009 + 2.6) * amplitude * 0.5,
  };
}
