---
name: verify
description: Vérifier un changement du site web en conditions réelles — dev server Next.js + navigateur
---

# Vérifier le site web (Next.js dev + navigateur)

## Prérequis

- API Go : `curl http://localhost:8781/health` — sinon `make api` (la relancer
  après un changement backend : binaire compilé, pas de hot-reload)
- Base : `docker compose ps` — sinon `make db-up`
- Dev server : `pnpm --filter @epa/web dev` (port 3000)

## Vérifier

- Les server components (pagination, sous-titres, listes) se vérifient au
  `curl` : chercher les liens `href="/sentiers?page=…"`, textes, états vides.
- Les composants client (dropdown de recherche, chips) exigent un navigateur.

## Piège majeur — onglet Chrome en arrière-plan (automatisation)

React 19 révèle les Suspense boundaries streamées via `requestAnimationFrame`,
que Chrome **ne déclenche jamais dans un onglet/fenêtre masqué** (occlusion
macOS comprise). Symptômes dans un onglet d'automatisation caché : le contenu
du boundary reste dans `<div hidden id="S:0">` en fin de body (rect 0×0,
aucune clé `__react*` sur les nœuds), aucune interaction ne marche — **ce
n'est pas un bug de l'app**. Diagnostic : `document.visibilityState === 'hidden'`.
Contournement sans focaliser la fenêtre :

1. `window.$RV(window.$RB)` — flush manuel de la file de révélation ;
2. dispatcher un événement discret (pointerdown/mousedown/click bublés) sur
   l'îlot pour déclencher l'hydratation sélective ;
3. ensuite le setter natif + `dispatchEvent(new Event('input', {bubbles:true}))`
   atteint bien le onChange React.

## Données de test

Pour exercer la pagination (PAGE_SIZE 24), insérer des sentiers factices puis
les supprimer :

```sql
INSERT INTO trails (slug, name, description, geom, geom_simplified, length_m, ascent_m, duration_est_min, effort_level)
SELECT 'sentier-factice-'||i, 'Sentier factice '||lpad(i::text,2,'0'),
  'Sentier de test pagination (à supprimer).',
  ST_GeomFromText('MULTILINESTRING(('||(6.88+i*0.008)||' 45.92,'||(6.881+i*0.008)||' 45.921))',4326),
  ST_GeomFromText('MULTILINESTRING(('||(6.88+i*0.008)||' 45.92,'||(6.881+i*0.008)||' 45.921))',4326),
  2000+i*10, 100, 60, (i%5)+1
FROM generate_series(1,60) i;
-- puis : DELETE FROM trails WHERE slug LIKE 'sentier-factice-%';
```
