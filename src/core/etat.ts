/**
 * Lecture des fichiers ETAT.md tenus à la racine de chaque projet.
 *
 * Un ETAT.md dit ce que git ne dit pas : ce qui est en cours, ce qui attend
 * (de quoi, de qui), les relances à faire avec leur date et la prochaine
 * étape. Le format est fixe, ce qui permet de le lire sans aucune IA :
 *
 *   # État : <projet>
 *
 *   Mis à jour : JJ/MM/AAAA
 *
 *   ## En cours
 *   - <chantier>
 *
 *   ## En attente
 *   - <quoi> | de : <qui ou quoi> | depuis : JJ/MM/AAAA
 *
 *   ## Relances
 *   - JJ/MM/AAAA | <qui> | <objet>
 *
 *   ## Prochaine étape
 *   - <une action>
 *
 * Une section vide contient « - rien ». Ce module ne fait que lire.
 */

import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { sansAccents } from "../utils/reponse.js";

export const NOM_FICHIER_ETAT = "ETAT.md";

/** Date calendaire locale, sans heure. */
export interface Jour {
  /** Format d'affichage JJ/MM/AAAA. */
  texte: string;
  /** Format AAAA-MM-JJ, utilisé pour git et pour trier. */
  iso: string;
  /** Minuit local, en millisecondes. */
  ms: number;
}

export interface Attente {
  quoi: string;
  de: string | null;
  depuis: Jour | null;
  /** Jours écoulés depuis le début de l'attente. */
  jours: number | null;
}

export type StatutRelance = "echue" | "aujourd_hui" | "a_venir";

export interface Relance {
  date: Jour | null;
  qui: string | null;
  objet: string;
  statut: StatutRelance | null;
  /** Positif : jours de retard. Négatif : jours restants. */
  ecartJours: number | null;
}

export interface EtatProjet {
  titre: string | null;
  misAJour: Jour | null;
  /** Jours écoulés depuis la date « Mis à jour ». */
  ageJours: number | null;
  enCours: string[];
  enAttente: Attente[];
  relances: Relance[];
  prochaineEtape: string[];
  /** Écarts au format, lisibles tels quels. */
  problemesFormat: string[];
  /** Date de dernière modification du fichier sur le disque. */
  modifieLe: Date;
}

const SECTIONS = {
  "en cours": "enCours",
  "en attente": "enAttente",
  relances: "relances",
  "prochaine etape": "prochaineEtape",
} as const;

type CleSection = (typeof SECTIONS)[keyof typeof SECTIONS];

/** Titres exacts attendus, pour les messages. */
const LIBELLES: Record<CleSection, string> = {
  enCours: "## En cours",
  enAttente: "## En attente",
  relances: "## Relances",
  prochaineEtape: "## Prochaine étape",
};

const JOUR_MS = 86_400_000;

/** Minuit local du jour courant. */
export function aujourdhui(): Jour {
  const d = new Date();
  return construireJour(d.getFullYear(), d.getMonth() + 1, d.getDate())!;
}

function construireJour(a: number, m: number, j: number): Jour | null {
  const d = new Date(a, m - 1, j);
  if (d.getFullYear() !== a || d.getMonth() !== m - 1 || d.getDate() !== j) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return { texte: `${p(j)}/${p(m)}/${a}`, iso: `${a}-${p(m)}-${p(j)}`, ms: d.getTime() };
}

/** Lit une date JJ/MM/AAAA (ou AAAA-MM-JJ, toléré) au début d'un texte. */
export function lireJour(brut: string): Jour | null {
  const t = brut.trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(t);
  if (m) return construireJour(Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{4})-(\d{2})-(\d{2})\b/.exec(t);
  if (m) return construireJour(Number(m[1]), Number(m[2]), Number(m[3]));
  return null;
}

/** Nombre de jours entiers entre deux dates locales (b moins a). */
export function ecartJours(a: Jour, b: Jour): number {
  // Arrondi : un passage à l'heure d'été ou d'hiver décale d'une heure.
  return Math.round((b.ms - a.ms) / JOUR_MS);
}

/** Découpe « a | b | c » et retire les espaces. */
function morceaux(ligne: string): string[] {
  return ligne.split("|").map((p) => p.trim());
}

/** Valeur d'un champ « étiquette : valeur » parmi des morceaux, comparaison sans accent. */
function champ(parts: string[], etiquette: string): string | null {
  for (const p of parts) {
    const m = /^([^:]+):(.*)$/.exec(p);
    if (m && sansAccents(m[1].trim()) === etiquette) return m[2].trim();
  }
  return null;
}

function estVide(item: string): boolean {
  return /^(rien|aucune?|neant)\.?$/.test(sansAccents(item.trim()));
}

/** Analyse le texte d'un ETAT.md. `reference` est la date du jour. */
export function analyserEtat(contenu: string, reference: Jour, modifieLe: Date): EtatProjet {
  const lignes = contenu.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").split("\n");
  const problemes: string[] = [];
  const items: Record<CleSection, string[]> = {
    enCours: [],
    enAttente: [],
    relances: [],
    prochaineEtape: [],
  };
  const vues = new Set<CleSection>();
  let titre: string | null = null;
  let misAJourBrut: string | null = null;
  let courante: CleSection | null = null;

  for (const brute of lignes) {
    const ligne = brute.trim();
    if (ligne === "") continue;

    const h1 = /^#\s+(.+)$/.exec(ligne);
    if (h1) {
      const t = h1[1].trim();
      titre = t.replace(/^[ÉéEe]tat\s*:\s*/u, "").trim() || t;
      courante = null;
      continue;
    }

    const h2 = /^##\s+(.+)$/.exec(ligne);
    if (h2) {
      const cle = SECTIONS[sansAccents(h2[1].trim().replace(/\s*:$/, "")) as keyof typeof SECTIONS];
      if (cle) {
        courante = cle;
        vues.add(cle);
      } else {
        courante = null;
        problemes.push(`section inconnue ignorée : « ${h2[1].trim()} »`);
      }
      continue;
    }

    const maj = /^mis\s+a\s+jour\s*:\s*(.+)$/.exec(sansAccents(ligne));
    if (maj && courante === null) {
      // On relit la valeur sur la ligne d'origine pour garder sa forme exacte.
      misAJourBrut = ligne.slice(ligne.indexOf(":") + 1).trim();
      continue;
    }

    const puce = /^[-*]\s+(.+)$/.exec(ligne);
    if (puce && courante) {
      if (!estVide(puce[1])) items[courante].push(puce[1].trim());
      continue;
    }

    if (courante) {
      // Ligne de suite d'une puce : on la rattache à la puce précédente.
      const liste = items[courante];
      if (liste.length > 0) liste[liste.length - 1] += " " + ligne;
    }
  }

  for (const [cle, libelle] of Object.entries(LIBELLES) as [CleSection, string][]) {
    if (!vues.has(cle)) problemes.push(`section absente : « ${libelle} »`);
  }

  let misAJour: Jour | null = null;
  if (misAJourBrut === null) {
    problemes.push("ligne « Mis à jour : JJ/MM/AAAA » absente");
  } else {
    misAJour = lireJour(misAJourBrut);
    if (!misAJour) problemes.push(`date de mise à jour illisible : « ${misAJourBrut} »`);
  }

  const enAttente: Attente[] = items.enAttente.map((item) => {
    const parts = morceaux(item);
    const de = champ(parts, "de");
    const depuisBrut = champ(parts, "depuis");
    const depuis = depuisBrut ? lireJour(depuisBrut) : null;
    if (depuisBrut && !depuis) problemes.push(`date « depuis » illisible : « ${item} »`);
    return {
      quoi: parts[0],
      de,
      depuis,
      jours: depuis ? ecartJours(depuis, reference) : null,
    };
  });

  const relances: Relance[] = items.relances.map((item) => {
    const parts = morceaux(item);
    const date = lireJour(parts[0] ?? "");
    if (!date) {
      problemes.push(`relance sans date lisible en tête : « ${item} »`);
      return { date: null, qui: null, objet: item, statut: null, ecartJours: null };
    }
    const ecart = ecartJours(date, reference);
    return {
      date,
      qui: parts[1] ?? null,
      objet: parts.slice(2).join(" | ") || (parts[1] ?? ""),
      statut: ecart > 0 ? "echue" : ecart === 0 ? "aujourd_hui" : "a_venir",
      ecartJours: ecart,
    };
  });

  return {
    titre,
    misAJour,
    ageJours: misAJour ? ecartJours(misAJour, reference) : null,
    enCours: items.enCours,
    enAttente,
    relances,
    prochaineEtape: items.prochaineEtape,
    problemesFormat: problemes,
    modifieLe,
  };
}

/** Lit l'ETAT.md à la racine d'un dossier. Null s'il n'existe pas. */
export async function lireEtat(dossier: string, reference: Jour): Promise<EtatProjet | null> {
  const fichier = path.join(dossier, NOM_FICHIER_ETAT);
  try {
    const [contenu, infos] = await Promise.all([readFile(fichier, "utf8"), stat(fichier)]);
    return analyserEtat(contenu, reference, infos.mtime);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}
