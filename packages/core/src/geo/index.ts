export { DEPARTEMENTS, formatPlaceContext } from "./departements";

/** Coordonnée géographique WGS84 (degrés décimaux). */
export interface LatLng {
  lat: number;
  lng: number;
}

/** Point projeté en repère local plan (mètres), valable à l'échelle d'une randonnée. */
export interface LocalXY {
  x: number;
  y: number;
}

const EARTH_RADIUS_M = 6_371_008.8;
const DEG = Math.PI / 180;

/** Distance géodésique (haversine) en mètres. */
export function haversineDistance(a: LatLng, b: LatLng): number {
  const dLat = (b.lat - a.lat) * DEG;
  const dLng = (b.lng - a.lng) * DEG;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(a.lat * DEG) * Math.cos(b.lat * DEG) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Arrondit un point au centième de degré (~1,1 km) avant de le transmettre au
 * serveur. Apple qualifie de « Precise Location » toute résolution égale ou
 * supérieure à trois décimales ; en rester à deux fait sortir la donnée de
 * cette définition, et sa grossièreté suffit à ce qu'elle ne désigne plus une
 * personne.
 *
 * À n'appliquer QU'À la frontière réseau : l'affichage de la position sur la
 * carte et le guidage travaillent sur le relevé GPS brut, qui ne quitte jamais
 * l'appareil.
 */
export function coarseLatLng(p: LatLng): LatLng {
  return {
    lat: Math.round(p.lat * 100) / 100,
    lng: Math.round(p.lng * 100) / 100,
  };
}

/** Cap initial de a vers b, en degrés [0, 360). */
export function bearing(a: LatLng, b: LatLng): number {
  const φ1 = a.lat * DEG;
  const φ2 = b.lat * DEG;
  const dLng = (b.lng - a.lng) * DEG;
  const y = Math.sin(dLng) * Math.cos(φ2);
  const x =
    Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dLng);
  const θ = Math.atan2(y, x) / DEG;
  return (θ + 360) % 360;
}

/**
 * Projection équirectangulaire autour d'une origine locale.
 * Suffisamment précise (< 0,1 % d'erreur) à l'échelle d'un itinéraire de
 * randonnée ; permet des calculs point-segment en géométrie plane.
 */
export function toLocalXY(origin: LatLng, p: LatLng): LocalXY {
  const x = (p.lng - origin.lng) * DEG * Math.cos(origin.lat * DEG) * EARTH_RADIUS_M;
  const y = (p.lat - origin.lat) * DEG * EARTH_RADIUS_M;
  return { x, y };
}

/**
 * Projette `p` sur le segment [a, b] (repère local plan).
 * Retourne le point projeté, la distance à ce point et la position
 * relative t ∈ [0, 1] le long du segment.
 */
export function projectOnSegment(
  p: LocalXY,
  a: LocalXY,
  b: LocalXY,
): { point: LocalXY; distance: number; t: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const len2 = abx * abx + aby * aby;
  const t =
    len2 === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2));
  const point = { x: a.x + t * abx, y: a.y + t * aby };
  const dx = p.x - point.x;
  const dy = p.y - point.y;
  return { point, distance: Math.hypot(dx, dy), t };
}

/** Différence angulaire signée minimale entre deux caps, en degrés (-180, 180]. */
export function angleDelta(fromDeg: number, toDeg: number): number {
  let d = (toDeg - fromDeg) % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

/** Pas de quantification du cap de la boussole, en degrés. */
export const HEADING_STEP_DEG = 3;

/**
 * Cap de boussole filtré du bruit : retourne le cap précédent tant que la
 * variation reste sous `stepDeg`, sinon le nouveau cap.
 *
 * La boussole du téléphone émet en continu des variations d'une fraction de
 * degré. Retourner `prev` *à l'identique* (et non une valeur arrondie égale)
 * permet à l'appelant de comparer par référence — un `setState` reçoit la même
 * valeur et n'entraîne aucun rendu.
 */
export function quantizeHeading(
  prev: number | null,
  next: number,
  stepDeg = HEADING_STEP_DEG,
): number {
  if (prev === null) return next;
  // Écart angulaire, pour que le passage par le nord (359 → 1) reste un
  // mouvement de 2° et non un saut de 358°.
  return Math.abs(angleDelta(prev, next)) < stepDeg ? prev : next;
}

/**
 * Altitude interpolée linéairement à la distance d dans un profil
 * [distance cumulée, altitude], bornée aux extrémités (miroir TS du
 * seed.ElevationAt du backend Go). Null sur profil vide.
 */
export function elevationAtM(
  profile: readonly (readonly [number, number])[],
  d: number,
): number | null {
  if (profile.length === 0) return null;
  const first = profile[0]!;
  if (d <= first[0]) return first[1];
  const last = profile[profile.length - 1]!;
  if (d >= last[0]) return last[1];
  for (let i = 1; i < profile.length; i++) {
    const b = profile[i]!;
    if (d <= b[0]) {
      const a = profile[i - 1]!;
      if (b[0] === a[0]) return b[1];
      const t = (d - a[0]) / (b[0] - a[0]);
      return a[1] + t * (b[1] - a[1]);
    }
  }
  return last[1];
}

/**
 * Point interpolé à `atM` mètres le long d'une polyligne (distances
 * haversine cumulées), borné aux extrémités. Null sur polyligne vide.
 */
export function pointAtM(line: readonly LatLng[], atM: number): LatLng | null {
  if (line.length === 0) return null;
  if (atM <= 0 || line.length === 1) return line[0]!;
  let traveled = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const seg = haversineDistance(a, b);
    if (traveled + seg >= atM) {
      const t = seg === 0 ? 0 : (atM - traveled) / seg;
      return { lat: a.lat + t * (b.lat - a.lat), lng: a.lng + t * (b.lng - a.lng) };
    }
    traveled += seg;
  }
  return line[line.length - 1]!;
}

/**
 * Distances cumulées (haversine) le long d'une polyligne : `cum[0] = 0` puis
 * `cum[i] = cum[i-1] + distance(line[i-1], line[i])`. Longueur du tableau =
 * `line.length` ; tableau vide sur polyligne vide. Le dernier élément est la
 * longueur totale du tracé.
 */
export function polylineCumulativeM(line: readonly LatLng[]): number[] {
  if (line.length === 0) return [];
  const cum: number[] = [0];
  for (let i = 1; i < line.length; i++) {
    cum.push(cum[i - 1]! + haversineDistance(line[i - 1]!, line[i]!));
  }
  return cum;
}

/**
 * Point interpolé linéairement à `m` mètres le long d'une polyligne (distances
 * haversine cumulées), borné aux extrémités. Null sur polyligne vide — sert à
 * remonter la position carto correspondant à un point du profil altimétrique.
 */
export function pointAtDistanceM(line: readonly LatLng[], m: number): LatLng | null {
  if (line.length === 0) return null;
  const first = line[0]!;
  if (m <= 0 || line.length === 1) return { lat: first.lat, lng: first.lng };
  const cum = polylineCumulativeM(line);
  const total = cum[cum.length - 1]!;
  if (m >= total) {
    const last = line[line.length - 1]!;
    return { lat: last.lat, lng: last.lng };
  }
  for (let i = 1; i < line.length; i++) {
    if (cum[i]! >= m) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const segStart = cum[i - 1]!;
      const seg = cum[i]! - segStart;
      const t = seg === 0 ? 0 : (m - segStart) / seg;
      return { lat: a.lat + t * (b.lat - a.lat), lng: a.lng + t * (b.lng - a.lng) };
    }
  }
  const last = line[line.length - 1]!;
  return { lat: last.lat, lng: last.lng };
}

/**
 * Extrait la polyligne (`LatLng[]`) d'une géométrie GeoJSON MultiLineString.
 *
 * L'API sert la géométrie des sentiers en MultiLineString, dont les positions
 * sont des `[lng, lat]` (ordre GeoJSON) réparties en plusieurs brins, alors que
 * tout le reste du code — guidage, profil altimétrique, emprises — raisonne sur
 * une suite plate de `LatLng`. La conversion est donc faite une fois, ici, à la
 * frontière du domaine.
 *
 * Volontairement tolérante (`unknown` en entrée, `[]` en sortie) : la géométrie
 * vient de l'API ou du cache disque, jamais d'un type garanti à la compilation.
 */
export function toPolyline(geometry: unknown): LatLng[] {
  const g = geometry as { type?: string; coordinates?: [number, number][][] };
  if (g?.type !== "MultiLineString" || !g.coordinates?.length) return [];
  return g.coordinates.flat().map(([lng, lat]) => ({ lat, lng }));
}

/**
 * Test de parité (ray casting) d'un point contre un anneau GeoJSON.
 * Chaque position est un `[lng, lat]` : on lance une demi-droite vers l'ouest
 * et on compte les arêtes traversées — parité impaire ⇒ dedans.
 *
 * Calcul mené directement en degrés, sans projection : la V1 est française
 * (métropole + DROM), donc jamais à cheval sur l'antiméridien ni sur un pôle,
 * les seuls cas où le plan lng/lat cesse d'être topologiquement valide.
 *
 * Un anneau de moins de 3 points ne délimite aucune aire → false.
 */
function pointInRing(lat: number, lng: number, ring: number[][]): boolean {
  if (ring.length < 3) return false;
  let inside = false;
  // j suit i d'un cran : le couple (j, i) parcourt chaque arête, y compris
  // celle qui referme l'anneau si la donnée n'est pas explicitement fermée.
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    const aLng = a[0]!;
    const aLat = a[1]!;
    const bLng = b[0]!;
    const bLat = b[1]!;
    // L'arête doit enjamber la latitude du point (comparaison stricte d'un
    // seul côté : une arête horizontale est ignorée, un sommet n'est compté
    // qu'une fois — c'est ce qui rend le test de parité stable sur les bords).
    if (aLat > lat !== bLat > lat) {
      const crossingLng = ((bLng - aLng) * (lat - aLat)) / (bLat - aLat) + aLng;
      if (lng < crossingLng) inside = !inside;
    }
  }
  return inside;
}

/**
 * Vrai si `p` est à l'intérieur d'une géométrie GeoJSON MultiPolygon dont on
 * passe le tableau `coordinates` — soit `Polygon[]`, chaque polygone étant un
 * `Ring[]` de positions `[lng, lat]` (ordre GeoJSON, inverse de `LatLng`).
 *
 * Sémantique GeoJSON : dans un polygone si le point est dans son anneau
 * extérieur (le premier) ET dans aucun de ses trous (les suivants) ; dans le
 * MultiPolygon si au moins un de ses polygones le contient.
 *
 * Fonction pure et tolérante : géométrie vide, polygone sans anneau ou anneau
 * dégénéré (< 3 points) donnent false plutôt qu'une exception — les contours
 * viennent de sources externes (OSM, IGN) qu'on ne contrôle pas.
 */
export function pointInMultiPolygon(p: LatLng, coordinates: number[][][][]): boolean {
  for (const polygon of coordinates) {
    const outer = polygon[0];
    if (!outer || !pointInRing(p.lat, p.lng, outer)) continue;
    let inHole = false;
    for (let i = 1; i < polygon.length; i++) {
      if (pointInRing(p.lat, p.lng, polygon[i]!)) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

/** Emprise rectangulaire en degrés WGS84 (bornes incluses). */
export interface GeoBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

/**
 * Emprise englobant une géométrie GeoJSON MultiPolygon dont on passe le tableau
 * `coordinates` (mêmes conventions que `pointInMultiPolygon`). Null si la
 * géométrie ne contient aucune position.
 *
 * Seuls les anneaux extérieurs sont parcourus : les trous sont par définition
 * intérieurs à leur anneau extérieur et ne peuvent pas élargir l'emprise — les
 * ignorer évite aussi qu'une donnée incohérente venue d'une source externe ne
 * dilate l'emprise.
 *
 * Sert de pré-filtre bon marché devant `pointInMultiPolygon` : comparer un
 * point à quatre bornes coûte infiniment moins que le test de parité sur tous
 * les anneaux d'une zone réglementaire.
 */
export function multiPolygonBounds(coordinates: number[][][][]): GeoBounds | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const polygon of coordinates) {
    const outer = polygon[0];
    if (!outer) continue;
    for (const position of outer) {
      const lng = position[0];
      const lat = position[1];
      if (lng === undefined || lat === undefined) continue;
      if (lng < west) west = lng;
      if (lng > east) east = lng;
      if (lat < south) south = lat;
      if (lat > north) north = lat;
    }
  }
  if (!Number.isFinite(west) || !Number.isFinite(south)) return null;
  return { west, south, east, north };
}

/** Vrai si `p` est dans l'emprise `b`, bornes incluses. */
export function boundsContainPoint(b: GeoBounds, p: LatLng): boolean {
  return p.lng >= b.west && p.lng <= b.east && p.lat >= b.south && p.lat <= b.north;
}

/**
 * Cap cible exprimé relativement à l'orientation du téléphone (boussole),
 * normalisé [0, 360) — la rotation à appliquer à la flèche de guidage.
 */
export function headingRelativeBearing(
  targetBearingDeg: number,
  headingDeg: number,
): number {
  return ((targetBearingDeg - headingDeg) % 360 + 360) % 360;
}
