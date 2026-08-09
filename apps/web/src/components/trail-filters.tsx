"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import {
  ASCENT_RANGES,
  DURATION_RANGES,
  LENGTH_RANGES,
  coarseLatLng,
  type FilterRange,
} from "@epa/core";

import { CloseIcon, PinIcon, TrailIcon } from "@/components/icons";
import {
  searchPlaces,
  searchTrailsByName,
  type Place,
  type TrailSuggestion,
} from "@/lib/geocode";
import { t } from "@/lib/i18n";

const EFFORT_LEVELS = [1, 2, 3, 4, 5];

/** Classes partagées de toutes les chips de filtre (effort, tranches, boucle). */
function chipClass(active: boolean): string {
  return `rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
    active
      ? "border-blaze bg-blaze text-white"
      : "border-contour bg-paper-raised text-ink-soft hover:border-ink-faint"
  }`;
}

interface RangeChipsProps {
  /** Intitulé de la dimension (Distance, Durée, Dénivelé). */
  label: string;
  /** Tranches partagées de `@epa/core`, bornes en unité native du champ. */
  ranges: readonly FilterRange[];
  /** Préfixe i18n des libellés, index-alignés sur `ranges`. */
  labelsKey: string;
  /** Noms des params d'URL (verbatim API) : lmin/lmax, dmin/dmax, amin/amax. */
  minParam: string;
  maxParam: string;
  /** Valeurs courantes des params dans l'URL (null si absents). */
  currentMin: string | null;
  currentMax: string | null;
  onNavigate: (patch: Record<string, string | null>) => void;
}

/**
 * Rangée de chips d'une dimension numérique : sélection unique, re-clic =
 * désélection. L'état actif est dérivé de l'URL en comparant le couple
 * min/max courant aux bornes de chaque tranche — pas d'état local.
 */
function RangeChips({
  label,
  ranges,
  labelsKey,
  minParam,
  maxParam,
  currentMin,
  currentMax,
  onNavigate,
}: RangeChipsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
        {label}
      </span>
      {ranges.map((range, i) => {
        // Bornes ouvertes aux extrêmes : côté absent = param absent de l'URL.
        const min = range.min != null ? String(range.min) : null;
        const max = range.max != null ? String(range.max) : null;
        const active = currentMin === min && currentMax === max;
        return (
          <button
            key={range.key}
            onClick={() =>
              onNavigate(
                active
                  ? { [minParam]: null, [maxParam]: null }
                  : { [minParam]: min, [maxParam]: max },
              )
            }
            aria-pressed={active}
            className={chipClass(active)}>
            {t(`${labelsKey}.${i}`)}
          </button>
        );
      })}
    </div>
  );
}

interface Suggestions {
  places: Place[];
  trails: TrailSuggestion[];
}

/**
 * Barre de filtres du catalogue : recherche unifiée (sentiers + lieux),
 * niveaux d'effort, « autour de moi ». L'état vit dans l'URL (partageable,
 * rendue côté serveur) ; choisir un lieu pose near=coordonnées + lieu=label.
 */
export function TrailFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  // Lecture toujours fraîche des params : le callback débouncé (350 ms) capture
  // sinon les searchParams du rendu où il a été armé, et une navigation
  // déclenchée pendant la fenêtre repartirait d'un état d'URL périmé — écrasant
  // le filtre qui vient d'être appliqué.
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const [search, setSearch] = useState(params.get("q") ?? "");
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const selected = new Set(
    (params.get("effort") ?? "").split(",").filter(Boolean).map(Number),
  );
  // « Autour de moi » n'est actif que si near vient bien de la géolocalisation :
  // ni d'un lieu choisi (lieu), ni de la carte (radius, écrit par elle seule).
  const nearMe = params.has("near") && !params.has("lieu") && !params.has("radius");
  const lieu = params.get("lieu");
  // Chip Boucle : seule la valeur exacte « true » est active (param verbatim API).
  const loopActive = params.get("loop") === "true";
  // Choisir un lieu vide le champ (setSearch("")) : sans ce drapeau, l'effet
  // débouncé re-synchroniserait q avec des params périmés (?q=…) et
  // écraserait la navigation near+lieu qui vient de partir.
  const skipQSync = useRef(false);

  // Recherche avec un léger débounce : navigation q + suggestions en
  // parallèle (lieux via géocodage, sentiers par nom).
  useEffect(() => {
    const handle = setTimeout(() => {
      if (skipQSync.current) {
        skipQSync.current = false;
        if (search === "") return;
      }
      if ((paramsRef.current.get("q") ?? "") !== search) {
        navigate({ q: search || null });
      }
      const trimmed = search.trim();
      if (trimmed.length < 2) {
        setSuggestions(null);
        setOpen(false);
        return;
      }
      void Promise.all([searchPlaces(trimmed), searchTrailsByName(trimmed)]).then(
        ([places, trails]) => {
          setSuggestions({ places, trails });
          setHighlighted(-1);
          setOpen(true);
        },
      );
    }, 350);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // Tout changement de filtre repart en page 1 : le paramètre page est
  // systématiquement purgé.
  function navigate(patch: Record<string, string | null>) {
    const next = new URLSearchParams(paramsRef.current.toString());
    next.delete("page");
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }

  function toggleEffort(level: number) {
    const set = new Set(selected);
    if (set.has(level)) set.delete(level);
    else set.add(level);
    navigate({ effort: [...set].sort().join(",") || null });
  }

  function toggleNearMe() {
    if (nearMe) {
      navigate({ near: null, radius: null });
      return;
    }
    navigator.geolocation?.getCurrentPosition(
      (pos) => {
        // Arrondi au centième de degré (~1,1 km) : ce `near` part dans l'URL,
        // donc dans l'historique du navigateur, les liens partagés et les
        // journaux. Il ne doit jamais désigner un domicile.
        const near = coarseLatLng({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        navigate({
          near: `${near.lat},${near.lng}`,
          lieu: null,
          // radius appartient à la carte : un near posé ici repart sans borne.
          radius: null,
        });
      },
      () => navigate({ near: null, lieu: null, radius: null }),
      { timeout: 8000 },
    );
  }

  function selectPlace(place: Place) {
    skipQSync.current = true;
    setSearch("");
    setSuggestions(null);
    setOpen(false);
    navigate({
      q: null,
      near: `${place.lat.toFixed(5)},${place.lng.toFixed(5)}`,
      lieu: place.label,
      // radius appartient à la carte : un lieu nommé repart sans borne.
      radius: null,
    });
  }

  function selectTrail(trail: TrailSuggestion) {
    setOpen(false);
    router.push(`/sentiers/${trail.slug}`);
  }

  // Liste aplatie (lieux puis sentiers) pour la navigation clavier.
  const flat: Array<{ kind: "place"; place: Place } | { kind: "trail"; trail: TrailSuggestion }> =
    suggestions
      ? [
          ...suggestions.places.map((place) => ({ kind: "place" as const, place })),
          ...suggestions.trails.map((trail) => ({ kind: "trail" as const, trail })),
        ]
      : [];

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || flat.length === 0) {
      if (e.key === "Escape") setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => (h + 1) % flat.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => (h <= 0 ? flat.length - 1 : h - 1));
    } else if (e.key === "Enter" && highlighted >= 0) {
      e.preventDefault();
      const item = flat[highlighted];
      if (item.kind === "place") selectPlace(item.place);
      else selectTrail(item.trail);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const showPanel = open && suggestions !== null;

  return (
    <div className="flex flex-col gap-3">
      <div
        className="relative"
        onBlur={(e) => {
          // Fermer quand le focus sort du bloc (les items gardent le focus
          // dans le bloc grâce au onMouseDown preventDefault).
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
        }}>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onFocus={() => {
            if (suggestions) setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder={t("trails.searchPlaceholder")}
          className="w-full rounded-xl border border-contour bg-paper-raised px-4 py-2.5 text-sm outline-none placeholder:text-ink-faint focus:border-blaze"
          aria-label={t("trails.searchPlaceholder")}
          role="combobox"
          aria-expanded={showPanel}
          aria-controls="search-suggestions"
          aria-activedescendant={
            highlighted >= 0 ? `suggestion-${highlighted}` : undefined
          }
          aria-autocomplete="list"
        />
        {showPanel && (
          <div
            id="search-suggestions"
            role="listbox"
            className="absolute top-full z-20 mt-1 max-h-80 w-full overflow-auto rounded-xl border border-contour bg-paper-raised shadow-lg">
            {flat.length === 0 ? (
              <p className="px-4 py-3 text-sm text-ink-faint">{t("search.noResults")}</p>
            ) : (
              <>
                {suggestions!.places.length > 0 && (
                  <p className="px-4 pt-2 pb-1 text-xs font-semibold uppercase tracking-wider text-ink-faint">
                    {t("search.sectionPlaces")}
                  </p>
                )}
                {flat.map((item, index) => {
                  const isPlace = item.kind === "place";
                  const showTrailHeader =
                    !isPlace &&
                    index === suggestions!.places.length &&
                    suggestions!.trails.length > 0;
                  return (
                    <div key={isPlace ? `p-${index}` : `t-${item.trail.id}`}>
                      {showTrailHeader && (
                        <p className="px-4 pt-2 pb-1 text-xs font-semibold uppercase tracking-wider text-ink-faint">
                          {t("search.sectionTrails")}
                        </p>
                      )}
                      <button
                        type="button"
                        id={`suggestion-${index}`}
                        role="option"
                        aria-selected={highlighted === index}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() =>
                          isPlace ? selectPlace(item.place) : selectTrail(item.trail)
                        }
                        onMouseEnter={() => setHighlighted(index)}
                        className={`block w-full px-4 py-2 text-left text-sm ${
                          highlighted === index ? "bg-contour/40" : ""
                        }`}>
                        {isPlace ? (
                          <>
                            <span className="inline-flex items-center gap-1.5">
                              <PinIcon size={14} />
                              {item.place.label}
                            </span>
                            {item.place.context && (
                              <span className="ml-2 text-xs text-ink-faint">
                                {item.place.context}
                              </span>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-1.5">
                              <TrailIcon size={14} />
                              {item.trail.name}
                            </span>
                            <span className="ml-2 text-xs text-ink-faint">
                              {(item.trail.lengthM / 1000).toFixed(1).replace(".", ",")}{" "}
                              {t("trails.km")}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
          {t("trails.filterEffort")}
        </span>
        {EFFORT_LEVELS.map((level, i) => {
          const active = selected.has(level);
          return (
            <button
              key={level}
              onClick={() => toggleEffort(level)}
              aria-pressed={active}
              className={chipClass(active)}>
              {level} · {t(`trails.effortLabelsShort.${i}`)}
            </button>
          );
        })}
        {lieu && (
          <button
            onClick={() => navigate({ near: null, lieu: null })}
            aria-label={t("search.clearPlace")}
            className="inline-flex items-center gap-1.5 rounded-full border border-ink bg-ink px-3 py-1 text-xs font-medium text-paper-raised">
            <PinIcon size={12} />
            {lieu}
            <CloseIcon size={11} />
          </button>
        )}
        <button
          onClick={toggleNearMe}
          aria-pressed={nearMe}
          className={`ml-auto rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
            nearMe
              ? "border-ink bg-ink text-paper-raised"
              : "border-contour bg-paper-raised text-ink-soft hover:border-ink-faint"
          }`}>
          {t("trails.aroundMe")}
        </button>
      </div>
      {/* Tranches numériques (single-select par dimension) + chip Boucle :
          l'URL porte les params API verbatim (?lmin=5000&lmax=10000…). */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <RangeChips
          label={t("trails.filterDistance")}
          ranges={LENGTH_RANGES}
          labelsKey="trails.lengthRanges"
          minParam="lmin"
          maxParam="lmax"
          currentMin={params.get("lmin")}
          currentMax={params.get("lmax")}
          onNavigate={navigate}
        />
        <RangeChips
          label={t("trails.filterDuration")}
          ranges={DURATION_RANGES}
          labelsKey="trails.durationRanges"
          minParam="dmin"
          maxParam="dmax"
          currentMin={params.get("dmin")}
          currentMax={params.get("dmax")}
          onNavigate={navigate}
        />
        <RangeChips
          label={t("trails.filterAscent")}
          ranges={ASCENT_RANGES}
          labelsKey="trails.ascentRanges"
          minParam="amin"
          maxParam="amax"
          currentMin={params.get("amin")}
          currentMax={params.get("amax")}
          onNavigate={navigate}
        />
        <button
          onClick={() => navigate({ loop: loopActive ? null : "true" })}
          aria-pressed={loopActive}
          className={chipClass(loopActive)}>
          {t("trails.filterLoop")}
        </button>
      </div>
    </div>
  );
}
