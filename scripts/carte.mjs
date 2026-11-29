#!/usr/bin/env node
// Génère public/images/<slug>/carte.webp à partir des tuiles OpenStreetMap, centrée sur un point,
// assez large pour contenir le cercle de `zone.rayonKm`, puis écrit `zone.carte` dans le JSON
// du site (centre et largeur couverte en km) pour que le composant Carte trace le cercle.
//
// Usage : npm run carte -- <slug> <latitude> <longitude> [zoom]
// Exemple : npm run carte -- plombier-premium 48.7326 -3.4566
//
// Politique d'usage des tuiles OSM : quelques dizaines de tuiles, une requête à la fois,
// User-Agent identifiable, attribution conservée sur l'image.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { RACINE, FICHIER_CARTE } from '../src/lib/images.mjs';

const TUILE = 256;
const LARGEUR = 2025; // 3:2, comme FORMAT_CARTE
const HAUTEUR = 1350;
const RAYON_TERRE = 6378137;

const [slug, latTexte, lonTexte, zoomTexte] = process.argv.slice(2);
if (!slug || !latTexte || !lonTexte) {
  console.error('Usage : npm run carte -- <slug> <latitude> <longitude> [zoom]');
  process.exit(1);
}
const lat = Number(latTexte);
const lon = Number(lonTexte);

const fichierJson = join(RACINE, 'src/sites', `${slug}.json`);
const site = JSON.parse(readFileSync(fichierJson, 'utf8'));
const rayonKm = site.zone?.rayonKm;

// Mètres par pixel à cette latitude pour un zoom donné.
const mParPx = (z) => (2 * Math.PI * RAYON_TERRE * Math.cos((lat * Math.PI) / 180)) / (TUILE * 2 ** z);

// Zoom le plus fort où le cercle tient en hauteur avec une marge de 10 %.
let zoom = zoomTexte ? Number(zoomTexte) : 15;
if (!zoomTexte && rayonKm) {
  while (zoom > 8 && (rayonKm * 2000 * 1.1) / mParPx(zoom) > HAUTEUR) zoom--;
}

// Position du centre en pixels « monde » (projection Web Mercator).
const n = TUILE * 2 ** zoom;
const cx = ((lon + 180) / 360) * n;
const latRad = (lat * Math.PI) / 180;
const cy = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
const x0 = Math.round(cx - LARGEUR / 2);
const y0 = Math.round(cy - HAUTEUR / 2);

const tuiles = [];
for (let ty = Math.floor(y0 / TUILE); ty <= Math.floor((y0 + HAUTEUR - 1) / TUILE); ty++) {
  for (let tx = Math.floor(x0 / TUILE); tx <= Math.floor((x0 + LARGEUR - 1) / TUILE); tx++) {
    tuiles.push({ tx, ty });
  }
}
console.log(`Zoom ${zoom}, ${tuiles.length} tuiles à télécharger…`);

const calques = [];
for (const { tx, ty } of tuiles) {
  const url = `https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`;
  const reponse = await fetch(url, { headers: { 'User-Agent': 'modele-vitrine-carte/1.0 (generation ponctuelle)' } });
  if (!reponse.ok) throw new Error(`${url} : ${reponse.status}`);
  calques.push({ input: Buffer.from(await reponse.arrayBuffer()), left: tx * TUILE - x0, top: ty * TUILE - y0 });
  await new Promise((r) => setTimeout(r, 150));
}

// Les tuiles débordent du cadre : on assemble sur une toile plus grande, puis on recadre.
const marge = TUILE;
const toile = await sharp({
  create: { width: LARGEUR + 2 * marge, height: HAUTEUR + 2 * marge, channels: 3, background: '#f2efe9' },
})
  .composite(calques.map((c) => ({ ...c, left: c.left + marge, top: c.top + marge })))
  .png()
  .toBuffer();

const attribution = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGEUR}" height="${HAUTEUR}">
    <rect x="${LARGEUR - 400}" y="${HAUTEUR - 34}" width="400" height="34" fill="#ffffff" fill-opacity="0.8"/>
    <text x="${LARGEUR - 12}" y="${HAUTEUR - 11}" text-anchor="end" font-family="Helvetica, Arial, sans-serif"
      font-size="19" fill="#333">© les contributeurs d’OpenStreetMap</text>
  </svg>`,
);

const dossier = join(RACINE, 'public/images', slug);
mkdirSync(dossier, { recursive: true });
await sharp(toile)
  .extract({ left: marge, top: marge, width: LARGEUR, height: HAUTEUR })
  .composite([{ input: attribution }])
  .webp({ quality: 82 })
  .toFile(join(dossier, FICHIER_CARTE));

const kmLargeur = Math.round(((LARGEUR * mParPx(zoom)) / 1000) * 100) / 100;
site.zone.carte = { centreX: 0.5, centreY: 0.5, kmLargeur };
writeFileSync(fichierJson, JSON.stringify(site, null, 2) + '\n');
console.log(`public/images/${slug}/${FICHIER_CARTE} : ${kmLargeur} km de large. zone.carte écrit dans ${slug}.json.`);
