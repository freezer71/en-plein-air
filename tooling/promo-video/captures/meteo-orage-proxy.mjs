#!/usr/bin/env node
// Repli météo pour orage.mp4 (V12 T4) : la météo réelle du jour du tournage
// ne montrait ni « Défavorable » ni « Orage » dans la fenêtre des 7 jours
// (Lac Cornu mi-août : pluie/couvert, scores tous « Idéal »/« Correct »).
// Ce petit proxy sert TOUT le trafic app.koumalabs.enpleinair vers la PROD
// (lecture seule) sauf `/v1/weather`, où il répond avec une prévision
// orageuse fabriquée — même forme condensée que renvoie l'API EPA
// (services/api/internal/weather/weather.go: Forecast{fetchedAt,
// current{temperatureC,windSpeedKmh,weatherCode}, hourly[], daily[]}).
// Alternative plus légère que la suggestion « make db-up && make api
// + EPA_WEATHER_URL » du cahier des charges : celle-ci exige un catalogue de
// sentiers importé en local (make import-trails), une opération lourde et
// hors sujet pour ne changer qu'un seul écran météo. Voir captures/README.md.
//
// Usage : node meteo-orage-proxy.mjs [port]
// Puis : EXPO_PUBLIC_API_URL=http://localhost:<port>/v1 (relancer Metro).
import http from 'node:http';

const PORT = Number(process.argv[2] ?? 8790);
const UPSTREAM = 'https://api.enpleinair.koumalabs.org';

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function buildMockForecast() {
  const now = new Date();
  const startHour = new Date(now);
  startHour.setMinutes(0, 0, 0);

  // 24 points horaires : orage qui monte puis se maintient l'après-midi,
  // pluie forte, vent soutenu — cohérent avec weatherCode >= 95 (orage).
  const hourly = Array.from({ length: 24 }, (_, i) => {
    const t = new Date(startHour.getTime() + i * 3600_000);
    const stormy = i >= 1 && i <= 10;
    return {
      time: `${iso(t)}T${pad(t.getHours())}:00`,
      temperatureC: stormy ? 11 + Math.sin(i) * 1.5 : 15 + Math.sin(i) * 2,
      precipitationMm: stormy ? 3.2 : 0.1,
      precipitationProbability: stormy ? 90 : 20,
      windSpeedKmh: stormy ? 46 : 14,
      weatherCode: stormy ? 97 : 2,
    };
  });

  // 7 jours : seul aujourd'hui est orageux/défavorable, le reste varie
  // (idéal/correct) pour que la rangée de pastilles contraste visuellement.
  const dayPlan = [
    { code: 97, tMin: 9, tMax: 14, mm: 34, prob: 92, wind: 58 },
    { code: 1, tMin: 8, tMax: 20, mm: 0, prob: 5, wind: 12 },
    { code: 2, tMin: 9, tMax: 19, mm: 0.4, prob: 15, wind: 14 },
    { code: 3, tMin: 10, tMax: 17, mm: 1.2, prob: 30, wind: 18 },
    { code: 61, tMin: 9, tMax: 16, mm: 4.5, prob: 55, wind: 20 },
    { code: 1, tMin: 8, tMax: 18, mm: 0, prob: 10, wind: 10 },
    { code: 2, tMin: 9, tMax: 19, mm: 0.2, prob: 10, wind: 12 },
  ];
  // Lever/coucher réels (Lac Cornu, mi-août) — seule la couche météo est
  // mockée, le reste garde des valeurs plausibles.
  const sunrise = ['06:31', '06:32', '06:33', '06:34', '06:36', '06:37', '06:38'];
  const sunset = ['20:43', '20:41', '20:40', '20:38', '20:36', '20:35', '20:33'];

  const daily = dayPlan.map((d, i) => {
    const date = new Date(now);
    date.setDate(date.getDate() + i);
    const ds = iso(date);
    return {
      date: ds,
      weatherCode: d.code,
      temperatureMinC: d.tMin,
      temperatureMaxC: d.tMax,
      precipitationMm: d.mm,
      precipitationProbability: d.prob,
      windSpeedMaxKmh: d.wind,
      sunrise: `${ds}T${sunrise[i]}`,
      sunset: `${ds}T${sunset[i]}`,
    };
  });

  return {
    fetchedAt: now.toISOString(),
    current: { temperatureC: 12.5, windSpeedKmh: 44, weatherCode: 97 },
    hourly,
    daily,
  };
}

const MOCK = JSON.stringify(buildMockForecast());

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  if (url.pathname === '/v1/weather') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(MOCK);
    console.log(`[meteo-orage-proxy] mock servi pour ${req.url}`);
    return;
  }
  try {
    const upstream = await fetch(UPSTREAM + req.url, {
      method: req.method,
      headers: { accept: 'application/json' },
    });
    const body = Buffer.from(await upstream.arrayBuffer());
    res.writeHead(upstream.status, {
      'content-type': upstream.headers.get('content-type') ?? 'application/json',
    });
    res.end(body);
  } catch (err) {
    console.error('[meteo-orage-proxy] erreur amont', err);
    res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ code: 'bad_gateway', message: 'proxy amont indisponible' }));
  }
});

server.listen(PORT, () => {
  console.log(`[meteo-orage-proxy] écoute sur http://localhost:${PORT} (relai ${UPSTREAM}, /v1/weather mocké orage)`);
});
