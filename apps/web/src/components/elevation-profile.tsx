"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import { pointAtDistanceM, type LatLng } from "@epa/core";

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
  /** Coupures d'étapes d'un trip (alongM) : repères ⛺ sur le profil. */
  cutsM?: number[];
  /** Tracé carto, pour remonter lat/lng au point survolé. Optionnel : sans lui
   *  le profil reste un graphe autonome (planificateur de trip, page trip). */
  line?: LatLng[];
  /** Point survolé (ou null à la sortie du graphe). */
  onScrub?: (point: ScrubPoint | null) => void;
}

const WIDTH = 640;
const HEIGHT = 180;
const PAD = { top: 12, right: 8, bottom: 22, left: 44 };

/**
 * Profil altimétrique : aire distance→altitude avec survol (règle + infobulle).
 * Une seule série — le titre la nomme, pas de légende.
 */
export function ElevationProfile({ profile, cutsM, line, onScrub }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  // Miroir de `hover` lisible sans attendre le rendu : le pointermove arrive
  // des dizaines de fois par seconde, on veut sortir tout de suite quand
  // l'échantillon survolé n'a pas changé.
  const hoverRef = useRef<number | null>(null);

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
      if (!rect || profile.length === 0) return;
      const xRatio = (e.clientX - rect.left) / rect.width;
      const x = xRatio * WIDTH;
      const maxDist = profile[profile.length - 1][0];
      const target = ((x - PAD.left) / (WIDTH - PAD.left - PAD.right)) * maxDist;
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
    [profile, emitScrub],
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
    PAD.left + (d / maxDist) * (WIDTH - PAD.left - PAD.right);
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
    <figure>
      <figcaption className="mb-2 text-sm font-medium">
        Profil altimétrique
      </figcaption>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="w-full touch-none select-none"
        role="img"
        aria-label={`Profil altimétrique de ${minEle.toFixed(0)} à ${maxEle.toFixed(0)} mètres`}
        onPointerMove={onMove}
        onPointerLeave={onLeave}>
        {/* Grille recessive : deux lignes d'altitude */}
        {[minEle, maxEle].map((e) => (
          <g key={e}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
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
            {(d / 1000).toFixed(d === 0 ? 0 : 1)} km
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
            <text x={sx(cut)} y={PAD.top + 8} textAnchor="middle" fontSize="12">
              ⛺
            </text>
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
          ? `${(hoverPoint[0] / 1000).toFixed(1)} km — ${Math.round(hoverPoint[1])} m`
          : " "}
      </p>
    </figure>
  );
}
