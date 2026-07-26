import { EFFORT_LEVELS, EffortBadge } from "@/components/effort-badge";
import {
  DocumentIcon,
  FinishIcon,
  SunsetIcon,
  TentIcon,
  WaterIcon,
} from "@/components/icons";
import { t } from "@/lib/i18n";

/**
 * Visuels des sections features : des mini-interfaces de l'app (cartes,
 * chips, listes) plutôt que des dessins abstraits. Composants serveur,
 * couleurs par tokens → dark mode automatique.
 */

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-contour bg-paper-raised px-6 py-8 shadow-sm sm:px-8 sm:py-10">
      <svg
        viewBox="0 0 440 320"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden>
        <g fill="none" stroke="var(--ink-faint)" strokeOpacity="0.16" strokeWidth="1">
          <path d="M -20 268 C 90 248 160 283 260 268 S 400 233 460 248" />
          <path d="M -20 210 C 100 190 170 225 270 210 S 410 175 460 190" />
          <path d="M -20 152 C 110 134 180 167 280 152 S 420 120 460 134" />
          <path d="M -20 96 C 110 78 190 111 290 96 S 420 64 460 78" />
        </g>
      </svg>
      <div className="relative">{children}</div>
    </div>
  );
}

/** Barres de signal barrées : le réseau n'est plus là. */
function NoSignalIcon({ className = "size-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <g fill="var(--ink-faint)">
        <rect x="3" y="14" width="3" height="6" rx="1" />
        <rect x="8" y="11" width="3" height="9" rx="1" />
        <rect x="13" y="8" width="3" height="12" rx="1" opacity="0.55" />
        <rect x="18" y="5" width="3" height="15" rx="1" opacity="0.3" />
      </g>
      <path
        d="M 4 20 L 20 4"
        stroke="var(--blaze)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-hidden>
      <circle cx="12" cy="12" r="4" fill="none" stroke="var(--blaze)" strokeWidth="2" />
      <g stroke="var(--blaze)" strokeWidth="2" strokeLinecap="round">
        <path d="M 12 3 V 5" />
        <path d="M 12 19 V 21" />
        <path d="M 3 12 H 5" />
        <path d="M 19 12 H 21" />
        <path d="M 5.6 5.6 L 7 7" />
        <path d="M 17 17 L 18.4 18.4" />
        <path d="M 5.6 18.4 L 7 17" />
        <path d="M 17 7 L 18.4 5.6" />
      </g>
    </svg>
  );
}

function SunCloudIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-hidden>
      <circle cx="8" cy="8" r="3" fill="none" stroke="var(--blaze)" strokeWidth="1.8" />
      <g stroke="var(--blaze)" strokeWidth="1.8" strokeLinecap="round">
        <path d="M 8 2.5 V 4" />
        <path d="M 2.5 8 H 4" />
        <path d="M 4.2 4.2 L 5.2 5.2" />
      </g>
      <path
        d="M 9.5 19.5 a 3.6 3.6 0 0 1 -0.4 -7.18 a 5 5 0 0 1 9.6 1.28 a 3 3 0 0 1 -0.9 5.9 Z"
        fill="var(--ink-faint)"
        fillOpacity="0.6"
      />
    </svg>
  );
}

function StormIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-hidden>
      <path
        d="M 7 15.5 a 3.8 3.8 0 0 1 -0.3 -7.55 a 5.2 5.2 0 0 1 10 1.3 a 3.1 3.1 0 0 1 -0.8 6.15 Z"
        fill="var(--ink-faint)"
        fillOpacity="0.6"
      />
      <path
        d="M 12.5 13 L 10.3 17.4 H 13 L 11 21.5"
        fill="none"
        stroke="var(--blaze)"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Pente d'un terrain avec son angle. */
function SlopeIcon() {
  return (
    <svg viewBox="0 0 20 20" className="size-4 shrink-0" aria-hidden>
      <path
        d="M 2 16 L 18 16 L 18 7 Z"
        fill="none"
        stroke="var(--ink-soft)"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M 8 16 A 6 6 0 0 0 7.2 13" fill="none" stroke="var(--ink-soft)" strokeWidth="1.4" />
    </svg>
  );
}

function DropIcon() {
  return (
    <svg viewBox="0 0 20 20" className="size-4 shrink-0" aria-hidden>
      <path
        d="M 10 2.5 C 10 2.5 4.5 9 4.5 12.5 A 5.5 5.5 0 0 0 15.5 12.5 C 15.5 9 10 2.5 10 2.5 Z"
        fill="var(--ink-soft)"
        fillOpacity="0.75"
      />
    </svg>
  );
}

/** Profil altimétrique compact (sparkline pleine largeur). */
function ProfileSparkline({ className = "h-12 w-full" }: { className?: string }) {
  const line =
    "M 0 38 C 30 32 52 18 80 22 C 104 25 122 10 150 14 C 176 18 196 6 220 12";
  return (
    <svg viewBox="0 0 220 48" preserveAspectRatio="none" className={className} aria-hidden>
      <path d={`${line} L 220 48 L 0 48 Z`} fill="var(--ink-faint)" fillOpacity="0.18" />
      <path d={line} fill="none" stroke="var(--ink-soft)" strokeWidth="1.6" />
    </svg>
  );
}

export function OfflineIllustration() {
  return (
    <Panel>
      <div className="relative mx-auto max-w-xs">
        <div className="flex flex-col gap-3 rounded-2xl border border-contour bg-paper p-5 shadow-md">
          <div className="flex items-start justify-between gap-3">
            <span className="font-display text-lg font-semibold leading-snug">
              {t("landing.hero.phone.trailName")}
            </span>
            <span className="shrink-0 rounded bg-paper-sunken px-1.5 py-0.5 text-[11px] font-semibold tracking-wide text-ink-soft">
              {t("landing.offline.visual.ref")}
            </span>
          </div>
          <div className="flex items-center gap-2.5 rounded-lg bg-blaze-soft/60 px-3 py-2 text-xs font-medium leading-snug">
            <NoSignalIcon className="size-4 shrink-0" />
            {t("landing.offline.visual.banner")}
          </div>
          <p className="text-sm text-ink-soft">{t("landing.offline.visual.stats")}</p>
          <ProfileSparkline />
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-ink-soft">
            <WaterIcon size={13} />
            {t("landing.offline.visual.poisWater")}
            <span aria-hidden>·</span>
            <TentIcon size={13} />
            {t("landing.offline.visual.poisCamp")}
          </p>
        </div>
        {/* Pastille réseau : la seule chose qui manque, c'est le réseau. */}
        <div className="absolute -right-4 -top-4 grid size-12 place-items-center rounded-full border border-contour bg-paper-raised shadow-md">
          <NoSignalIcon className="size-6" />
        </div>
      </div>
    </Panel>
  );
}

export function WeatherIllustration() {
  const rows = [
    { key: "landing.weather.windowMid", icon: <SunCloudIcon />, dot: 3, best: false },
    { key: "landing.weather.windowGood", icon: <SunIcon />, dot: 1, best: true },
    { key: "landing.weather.windowBad", icon: <StormIcon />, dot: 5, best: false },
  ];
  return (
    <Panel>
      <div className="mx-auto flex max-w-sm flex-col gap-2.5">
        <div className="flex items-baseline justify-between gap-2 px-1">
          <span className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-faint">
            {t("trail.whenToGo")}
          </span>
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-soft">
            <SunsetIcon size={13} />
            {t("trail.sunsetAt", { time: "21 h 12" })}
          </span>
        </div>
        {rows.map(({ key, icon, dot, best }) => (
          <div
            key={key}
            className={`flex items-center gap-3 rounded-xl border bg-paper px-3.5 py-2.5 ${
              best
                ? "border-blaze/60 font-semibold shadow-md"
                : "border-contour text-ink-soft shadow-sm"
            }`}>
            {icon}
            <span className="flex-1 text-sm">{t(key)}</span>
            <span
              className="size-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: EFFORT_LEVELS[dot]!.bg }}
              aria-hidden
            />
          </div>
        ))}
        <div className="mt-1 rounded-lg border border-dashed border-ink-faint/60 px-3 py-2 text-center text-xs text-ink-soft">
          {t("landing.weather.deadline")}
        </div>
      </div>
    </Panel>
  );
}

export function BivouacIllustration() {
  return (
    <Panel>
      <div className="relative mx-auto h-64 max-w-md">
        <svg
          viewBox="0 0 400 256"
          preserveAspectRatio="xMidYMid meet"
          className="absolute inset-0 h-full w-full"
          aria-hidden>
          <path
            d="M 16 216 C 90 182 140 202 200 160 S 320 96 388 62"
            fill="none"
            stroke="var(--trace)"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <circle cx="16" cy="216" r="5.5" fill="var(--ink)" />
          <circle
            cx="388"
            cy="62"
            r="5.5"
            fill="var(--paper)"
            stroke="var(--trace)"
            strokeWidth="2.5"
          />
        </svg>
        {/* Spots suggérés le long du tracé. */}
        {(
          [
            { left: "23%", top: "76%" },
            { left: "80%", top: "37%" },
          ] as const
        ).map((pos) => (
          <span
            key={pos.left}
            className="absolute grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-contour bg-paper-raised shadow-sm"
            style={pos}>
            <TentIcon size={16} />
          </span>
        ))}
        {/* Le spot sélectionné et sa fiche. */}
        <span className="absolute left-1/2 top-[62%] grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-blaze bg-paper-raised text-blaze shadow-md">
          <TentIcon size={18} />
        </span>
        <div className="absolute right-0 top-[64%] w-44 rounded-xl border border-contour bg-paper p-3 shadow-lg sm:right-[4%]">
          <p className="text-xs font-semibold">{t("checkpoints.spotPopup")}</p>
          <div className="mt-2 flex flex-col gap-1.5 text-xs text-ink-soft">
            <span className="flex items-center gap-1.5">
              <SlopeIcon />
              {t("landing.bivouac.visual.slope")}
            </span>
            <span className="flex items-center gap-1.5">
              <DropIcon />
              {t("landing.bivouac.visual.water")}
            </span>
          </div>
        </div>
      </div>
    </Panel>
  );
}

export function PlanIllustration() {
  return (
    <Panel>
      <div className="mx-auto flex max-w-sm flex-col gap-4">
        <svg viewBox="0 0 320 72" className="h-16 w-full" aria-hidden>
          <path
            d="M 0 60 C 40 46 70 28 105 32 C 132 35 152 18 182 22 C 216 27 242 10 268 16 C 292 21 306 38 320 34 L 320 72 L 0 72 Z"
            fill="var(--ink-faint)"
            fillOpacity="0.18"
          />
          <path
            d="M 0 60 C 40 46 70 28 105 32 C 132 35 152 18 182 22 C 216 27 242 10 268 16 C 292 21 306 38 320 34"
            fill="none"
            stroke="var(--ink-soft)"
            strokeWidth="1.8"
          />
          {/* Les deux nuits, calées sur des spots de bivouac. */}
          {(
            [
              [105, 32],
              [218, 26],
            ] as const
          ).map(([x, y]) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <circle r="9" fill="var(--paper-raised)" stroke="var(--contour)" strokeWidth="1.5" />
              <path
                d="M -4.5 3 L 0 -4 L 4.5 3 Z"
                fill="var(--blaze-soft)"
                stroke="var(--blaze)"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
            </g>
          ))}
        </svg>
        <ol className="flex flex-col gap-2">
          {[0, 1, 2].map((i) => (
            <li
              key={i}
              className="flex items-center gap-3 rounded-xl border border-contour bg-paper px-3.5 py-2 shadow-sm">
              <span className="shrink-0 rounded-md bg-ink px-2 py-0.5 text-[11px] font-semibold text-paper">
                {t("trips.stage", { n: i + 1 })}
              </span>
              <span className="flex-1 text-xs text-ink-soft">
                {t(`landing.plan.visual.stages.${i}`)}
              </span>
              <span className="shrink-0 text-ink-soft">
                {i < 2 ? <TentIcon size={15} /> : <FinishIcon size={15} />}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </Panel>
  );
}

export function GpxIllustration() {
  return (
    <Panel>
      <div className="mx-auto flex max-w-sm flex-col items-center gap-3">
        <span className="flex items-center gap-2 rounded-full border border-contour bg-paper px-4 py-2 text-sm font-medium shadow-sm">
          <DocumentIcon size={15} />
          {t("landing.gpx.visual.file")}
        </span>
        <svg viewBox="0 0 24 30" className="h-7 w-6 text-ink-faint" aria-hidden>
          <path
            d="M 12 1 V 19"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="1 5"
          />
          <path
            d="M 5.5 20 L 12 27 L 18.5 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <div className="flex w-full flex-col gap-2.5 rounded-2xl border border-contour bg-paper p-4 shadow-md">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-base font-semibold">
              {t("landing.gpx.visual.name")}
            </span>
            <span className="shrink-0 rounded-full bg-paper-sunken px-2 py-0.5 text-[11px] font-medium text-ink-soft">
              {t("userTrails.visibilityPrivate")}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <EffortBadge level={3} />
            <span className="text-sm text-ink-soft">{t("landing.gpx.visual.stats")}</span>
          </div>
          <ProfileSparkline className="h-10 w-full" />
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-ink-soft">
            <TentIcon size={13} />
            {t("landing.gpx.visual.detectedSpots")}
            <span aria-hidden>·</span>
            <WaterIcon size={13} />
            {t("landing.gpx.visual.detectedWater")}
          </p>
        </div>
      </div>
    </Panel>
  );
}
