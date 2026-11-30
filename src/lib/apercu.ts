// Mode aperçu : construit des aperçus personnalisés (un JSON par prospect) au lieu des modèles.
// Activé seulement par la variable d'environnement APERCUS_DIR (dossier de fichiers .json),
// utilisée par l'outil de prospection. Sans elle, rien ne change.
// En mode aperçu : pages sous /<slug>/, bandeau « Aperçu préparé par Haute Lice… », noindex,
// pas de JSON-LD ni de lien canonique (la page ne doit jamais passer pour le site du commerce),
// images de la maquette (apercu.modele), pas de menu « Modèles ».
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const DOSSIER_APERCUS = process.env.APERCUS_DIR ? resolve(process.env.APERCUS_DIR) : '';
export const MODE_APERCU = DOSSIER_APERCUS !== '';

export function lireApercus(): { fichier: string; brut: unknown }[] {
  return readdirSync(DOSSIER_APERCUS)
    .filter((f) => f.endsWith('.json') && !f.startsWith('_'))
    .sort()
    .map((f) => {
      const fichier = join(DOSSIER_APERCUS, f);
      try {
        return { fichier, brut: JSON.parse(readFileSync(fichier, 'utf8')) };
      } catch (e) {
        throw new Error(`\n\nAperçu illisible : ${fichier}\n  - ${(e as Error).message}\n`);
      }
    });
}
