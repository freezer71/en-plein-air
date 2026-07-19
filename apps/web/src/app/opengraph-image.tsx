import { ImageResponse } from "next/og";

import { t } from "@/lib/i18n";

/**
 * Image Open Graph du site : identité « carte topo » (couleurs light figées).
 * Palette fixe volontairement : image statique générée au build, toujours
 * rendue en clair — elle ne suit pas le thème du visiteur.
 */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = `${t("app.name")} — ${t("app.tagline")}`;

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 90,
          backgroundColor: "#f6f3ea",
          color: "#1e3a2b",
          position: "relative",
        }}>
        <svg
          width="1200"
          height="630"
          viewBox="0 0 1200 630"
          style={{ position: "absolute", top: 0, left: 0 }}>
          <g fill="none" stroke="#8a9a90" strokeOpacity="0.25" strokeWidth="2">
            <path d="M -40 520 C 200 470 340 560 560 520 S 940 430 1240 470" />
            <path d="M -40 430 C 220 380 360 470 580 430 S 960 340 1240 380" />
            <path d="M -40 340 C 240 292 380 380 600 340 S 980 252 1240 290" />
            <path d="M -40 250 C 260 205 400 290 620 250 S 1000 165 1240 200" />
          </g>
          <path
            d="M 760 620 C 900 560 850 480 950 430 S 1080 340 1060 260 S 1080 140 1160 70"
            fill="none"
            stroke="#c0331b"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <circle cx="760" cy="620" r="14" fill="#1e3a2b" />
          <circle
            cx="1160"
            cy="70"
            r="12"
            fill="#f6f3ea"
            stroke="#c0331b"
            strokeWidth="6"
          />
        </svg>
        <div style={{ display: "flex", flexDirection: "column", width: 34 }}>
          <div style={{ height: 14, backgroundColor: "#fffdf6" }} />
          <div style={{ height: 14, backgroundColor: "#c0331b" }} />
        </div>
        <div
          style={{
            marginTop: 36,
            fontSize: 104,
            fontWeight: 700,
            letterSpacing: -3,
          }}>
          {t("app.name")}
        </div>
        <div style={{ marginTop: 18, fontSize: 42, color: "#4c6357", maxWidth: 900 }}>
          {t("app.tagline")}
        </div>
        <div
          style={{
            marginTop: 40,
            display: "flex",
            alignItems: "center",
            gap: 14,
            fontSize: 28,
            color: "#c0331b",
            fontWeight: 600,
          }}>
          <div
            style={{
              width: 14,
              height: 14,
              borderRadius: 999,
              backgroundColor: "#c0331b",
            }}
          />
          {t("landing.hero.appBadge")}
        </div>
      </div>
    ),
    { ...size },
  );
}
