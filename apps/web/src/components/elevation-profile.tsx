"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import { formatKmValue, pointAtDistanceM, type LatLng } from "@epa/core";

import { IconGlyph } from "@/components/icons";

/** Point remonté pendant le survol, pour surligner la carte. */
export interface ScrubPoint {
  lat: number;
  lng: number;
  distanceM: number;
  elevationM: number;
}

interface Props {
  /** Échantillons [distance_m, altitude_m]. */
  profile: [number, number][];
  /** Coupures d'étapes d'un trip (alongM) : repères de bivouac sur le profil. */
  cutsM?: number[];
  /** Tracé carto, pour remonter lat/lng au point survolé. Optionnel : sans lui
   *  le profil reste un graphe autonome (planificateur de trip, page trip). */
  line?: LatLng[];
  /** Point survolé (ou null à la sortie du graphe). */
  onScrub?: (point: ScrubPoint | null) => void;
}

// Hauteur fixe en pixels : le graphe doit rester lisible d'un coup d'œil avec
// la carte au-dessus (survoler l'un pointe sur l'autre). Un viewBox à ratio
// constant étiré en `w-full` faisait grandir la hauteur avec la largeur de la
// fenêtre — 540 px sur un grand écran, la carte passait hors champ.
const HEIGHT = 190;
// Largeur du viewBox avant la première mesure (SSR et premier rendu client).
// On dessine quand même : le graphe fait partie du HTML servi, quitte à être
// brièvement mis à l'échelle par `w-full` avant que le ResizeObserver ne
// rétablisse l'échelle 1.
const FALLBACK_WIDTH = 640;
const PAD = { top: 12, right: 8, bottom: 22, left: 44 };

/**
 * Profil altimétrique : aire distance→altitude avec survol (règle + infobulle).
 * Une seule série — le titre la nomme, pas de légende.
 *
 * Comme la version mobile, on dessine en pixels réels : la largeur du
 * conteneur est mesurée et injectée dans le viewBox, dont la hauteur est fixe.
 * L'échelle du SVG vaut donc 1 — les `<text>` (« 0 km », « 2404 m ») gardent
 * leur taille sans être déformés, ce qu'un `preserveAspectRatio="none"` sur un
 * viewBox de largeur constante aurait fait (étirement horizontal ~1,5×).
 */
export function ElevationProfile({ profile, cutsM, line, onScrub }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  const [hover, setHover] = useState<number | null>(null);
  // Miroir de `hover` lisible sans attendre le rendu : le pointermove arrive
  // des dizaines de fois par seconde, on veut sortir tout de suite quand
  // l'échantillon survolé n'a pas changé.
  const hoverRef = useRef<number | null>(null);

  // Largeur réelle du conteneur : le SVG est redessiné à cette largeur à chaque
  // redimensionnement (fenêtre, colonne, zoom du navigateur). Ref de rappel
  // plutôt que ref + effet, parce que le composant peut ne rien rendre du tout
  // (profil trop court) : l'observation démarre pile quand la figure existe et
  // s'arrête avec elle. Le ResizeObserver émet une première fois dès
  // `observe()`, la largeur de repli est donc remplacée sans attendre un
  // « resize ».
  const measureRef = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      const w = entry?.contentRect.width ?? 0;
      // Largeur nulle (conteneur masqué, onglet en arrière-plan…) : on garde la
      // dernière largeur connue plutôt que de produire un tracé dégénéré.
      if (w > 0) setWidth(Math.round(w));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // pointAtDistanceM reparcourt toute la polyligne (cumul des distances
  // haversine) à chaque appel. Le profil ne compte qu'une centaine
  // d'échantillons : on mémoïse la position déjà résolue par index, le cache se
  // remplit en quelques survols puis le geste devient gratuit. Vidé dès que le
  // tracé ou le profil change, sinon on renverrait des points d'un autre sentier.
  const positions = useMemo(() => new Map<number, LatLng | null>(), [profile, line]);

  const emitScrub = useCallback(
    (index: number) => {
      if (!onScrub) return;
      const sample = profile[index];
      if (!sample) return;
      let point = positions.get(index);
      if (point === undefined) {
        // Position de l'échantillon lui-même (et non d'une distance
        // interpolée) : le cercle dessiné sur la courbe et le pointeur posé sur
        // la carte désignent ainsi exactement le même endroit.
        point = line ? pointAtDistanceM(line, sample[0]) : null;
        positions.set(index, point);
      }
      // Pas de tracé (ou polyligne vide) : mieux vaut ne rien émettre qu'un
      // point faux.
      if (!point) return;
      onScrub({
        lat: point.lat,
        lng: point.lng,
        distanceM: sample[0],
        elevationM: sample[1],
      });
    },
    [profile, line, positions, onScrub],
  );

  const onMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || profile.length === 0) return;
      // Passage écran → viewBox. À l'échelle 1 (cas nominal) `rect.width` vaut
      // `width` et le ratio se simplifie en `e.clientX - rect.left` ; on garde
      // la division pour rester juste pendant la frame où la mesure est encore
      // en retard sur un redimensionnement.
      const xRatio = (e.clientX - rect.left) / rect.width;
      const x = xRatio * width;
      const maxDist = profile[profile.length - 1][0];
      const target = ((x - PAD.left) / (width - PAD.left - PAD.right)) * maxDist;
      let best = 0;
      for (let i = 1; i < profile.length; i++) {
        if (
          Math.abs(profile[i][0] - target) < Math.abs(profile[best][0] - target)
        ) {
          best = i;
        }
      }
      if (best === hoverRef.current) return;
      hoverRef.current = best;
      setHover(best);
      emitScrub(best);
    },
    [profile, width, emitScrub],
  );

  const onLeave = useCallback(() => {
    hoverRef.current = null;
    setHover(null);
    onScrub?.(null);
  }, [onScrub]);

  if (profile.length < 2) return null;

  const maxDist = profile[profile.length - 1][0];
  const elevations = profile.map(([, e]) => e);
  const minEle = Math.min(...elevations);
  const maxEle = Math.max(...elevations);
  const eleSpan = Math.max(50, maxEle - minEle);

  const sx = (d: number) =>
    PAD.left + (d / maxDist) * (width - PAD.left - PAD.right);
  const sy = (e: number) =>
    HEIGHT - PAD.bottom - ((e - minEle) / eleSpan) * (HEIGHT - PAD.top - PAD.bottom);

  const linePath = profile
    .map(([d, e], i) => `${i === 0 ? "M" : "L"}${sx(d).toFixed(1)},${sy(e).toFixed(1)}`)
    .join("");
  const areaPath = `${linePath}L${sx(maxDist).toFixed(1)},${HEIGHT - PAD.bottom}L${PAD.left},${HEIGHT - PAD.bottom}Z`;

  // Graduations discrètes : min/max d'altitude, 3 repères de distance.
  const distTicks = [0, maxDist / 2, maxDist];
  const hoverPoint = hover != null ? profile[hover] : null;

  return (
    <figure ref={measureRef}>
      <figcaption className="mb-2 text-sm font-medium">
        Profil altimétrique
      </figcaption>
      {/* height fixe + viewBox à la largeur mesurée = échelle 1 : rien n'est
          déformé et la hauteur ne suit plus la largeur de la fenêtre. */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${HEIGHT}`}
        height={HEIGHT}
        className="block w-full touch-none select-none"
        role="img"
        aria-label={`Profil altimétrique de ${minEle.toFixed(0)} à ${maxEle.toFixed(0)} mètres`}
        onPointerMove={onMove}
        onPointerLeave={onLeave}>
        {/* Grille recessive : deux lignes d'altitude */}
        {[minEle, maxEle].map((e) => (
          <g key={e}>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={sy(e)}
              y2={sy(e)}
              className="stroke-contour"
              strokeWidth="1"
            />
            <text
              x={PAD.left - 6}
              y={sy(e) + 4}
              textAnchor="end"
              className="fill-ink-faint text-[11px]">
              {Math.round(e)} m
            </text>
          </g>
        ))}
        {distTicks.map((d) => (
          <text
            key={d}
            x={sx(d)}
            y={HEIGHT - 6}
            textAnchor={d === 0 ? "start" : d === maxDist ? "end" : "middle"}
            className="fill-ink-faint text-[11px]">
            {d === 0 ? "0" : formatKmValue(d)} km
          </text>
        ))}

        <path d={areaPath} className="fill-info" opacity="0.15" />
        <path d={linePath} fill="none" className="stroke-info" strokeWidth="2" />

        {/* Coupures d'étapes du trip : nuits en bivouac. */}
        {(cutsM ?? []).map((cut, i) => (
          <g key={`cut-${i}`} pointerEvents="none">
            <line
              x1={sx(cut)}
              x2={sx(cut)}
              y1={PAD.top + 10}
              y2={HEIGHT - PAD.bottom}
              className="stroke-blaze"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            {/* Tente à l'échelle 13/24 du cadre d'icône, centrée sur la coupure. */}
            <g
              className="text-blaze"
              transform={`translate(${sx(cut) - 6.5} ${PAD.top - 5}) scale(0.542)`}>
              <IconGlyph name="tente" strokeWidth={2.6} />
            </g>
          </g>
        ))}

        {hoverPoint && (
          <g pointerEvents="none">
            <line
              x1={sx(hoverPoint[0])}
              x2={sx(hoverPoint[0])}
              y1={PAD.top}
              y2={HEIGHT - PAD.bottom}
              className="stroke-ink-faint"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            <circle
              cx={sx(hoverPoint[0])}
              cy={sy(hoverPoint[1])}
              r="4"
              className="fill-info stroke-paper-raised"
              strokeWidth="2"
            />
          </g>
        )}
      </svg>
      <p className="mt-1 h-5 text-xs text-ink-soft">
        {hoverPoint
          ? `${formatKmValue(hoverPoint[0])} km — ${Math.round(hoverPoint[1])} m`
          : " "}
      </p>
    </figure>
  );
}
