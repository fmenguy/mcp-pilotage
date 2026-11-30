/**
 * Outil en_attente : rassemble les ETAT.md de tous les projets.
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { inventorier, nomsDisponibles, resoudreDepot, type Depot } from "../core/depots.js";
import { compterCommitsApres, lireDateDernierCommit } from "../core/git.js";
import {
  aujourdhui,
  lireEtat,
  NOM_FICHIER_ETAT,
  type EtatProjet,
  type Jour,
  type Relance,
} from "../core/etat.js";
import { erreur, formaterAnciennete, lectureSeule, protege, texte } from "../utils/reponse.js";

interface Ligne {
  depot: Depot;
  etat: EtatProjet | null;
  /** Jours depuis le dernier commit, null si non versionné ou sans commit. */
  joursCommit: number | null;
  /** Commits faits après la date « Mis à jour », si on a pu les compter. */
  commitsDepuis: number | null;
  perime: boolean;
  absent: boolean;
}

function joursDepuis(iso: string | null, reference: Jour): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  const minuit = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((reference.ms - minuit) / 86_400_000);
}

function dateCourte(j: Jour): string {
  return j.texte.slice(0, 5);
}

function decrireRelance(r: Relance): string {
  if (!r.date || r.ecartJours === null) return "date illisible";
  if (r.statut === "echue") return `${dateCourte(r.date)}, en retard de ${r.ecartJours} j`;
  if (r.statut === "aujourd_hui") return `${dateCourte(r.date)}, aujourd'hui`;
  return `${dateCourte(r.date)}, dans ${-r.ecartJours} j`;
}

function rendreRelance(r: Relance, projet?: string): string {
  const qui = r.qui ? `${r.qui} : ` : "";
  const prefixe = projet ? `**${projet}**, ` : "";
  return `- ${prefixe}${decrireRelance(r)}. ${qui}${r.objet}`;
}

function rendreProjet(l: Ligne): string[] {
  const e = l.etat!;
  const age =
    e.misAJour && e.ageJours !== null
      ? `mis à jour le ${e.misAJour.texte} (${formaterAnciennete(e.ageJours)})`
      : "date de mise à jour illisible";
  const sortie: string[] = [`### ${l.depot.nom}, ${age}`];
  if (l.perime) {
    sortie.push(
      `- ⚠ À rafraîchir : ${l.commitsDepuis} commit(s) depuis la dernière mise à jour.`
    );
  }
  sortie.push(`- Chemin : ${l.depot.chemin}`);

  sortie.push(
    e.enCours.length === 0 ? "- En cours : rien" : "- En cours :",
    ...e.enCours.map((c) => `  - ${c}`)
  );

  sortie.push(e.enAttente.length === 0 ? "- En attente : rien" : "- En attente :");
  for (const a of e.enAttente) {
    const details = [
      a.de ? `de ${a.de}` : null,
      a.depuis ? `depuis le ${a.depuis.texte}${a.jours !== null ? `, ${a.jours} j` : ""}` : null,
    ].filter(Boolean);
    sortie.push(`  - ${a.quoi}${details.length > 0 ? ` (${details.join(", ")})` : ""}`);
  }

  sortie.push(e.relances.length === 0 ? "- Relances : aucune" : "- Relances :");
  for (const r of e.relances) sortie.push("  " + rendreRelance(r));

  sortie.push(
    e.prochaineEtape.length === 0
      ? "- Prochaine étape : non renseignée"
      : `- Prochaine étape : ${e.prochaineEtape.join(" ; ")}`
  );

  if (e.problemesFormat.length > 0) {
    sortie.push(`- Format à corriger : ${e.problemesFormat.join(" ; ")}`);
  }
  return sortie;
}

export function enregistrerOutilsEtat(server: McpServer): void {
  server.tool(
    "en_attente",
    [
      `Rassemble les fichiers ${NOM_FICHIER_ETAT} tenus à la racine de chaque projet : ce qui est en cours, ce qui est en attente (de quoi, de qui, depuis quand), les relances à faire avec leur date et la prochaine étape.`,
      "Git dit ce qui a bougé, cet outil dit ce qui attend. C'est la base du briefing « où on en est, ce qui attend, relances ».",
      "Il met en tête les relances échues ou du jour, puis détaille chaque projet, et signale les ETAT.md absents dans les dépôts actifs, ceux devenus trop vieux alors que le projet a continué d'avancer, et les écarts au format.",
      "Lecture seule : il ne crée ni ne modifie jamais un ETAT.md. C'est la session de chaque projet qui tient le sien à jour.",
    ].join(" "),
    {
      projet: z
        .string()
        .optional()
        .describe("Nom ou chemin d'un projet pour ne lire que son ETAT.md. Si absent, tous les projets."),
      seuil_absent_jours: z
        .number()
        .int()
        .min(1)
        .max(365)
        .default(14)
        .describe(
          "Un dépôt sans ETAT.md est signalé s'il a eu un commit dans ce nombre de jours. Les dépôts plus calmes sont ignorés."
        ),
      seuil_perime_jours: z
        .number()
        .int()
        .min(1)
        .max(365)
        .default(7)
        .describe(
          "Un ETAT.md est signalé à rafraîchir si sa date « Mis à jour » a plus de ce nombre de jours ET que le dépôt a eu des commits depuis."
        ),
    },
    lectureSeule("Ce qui attend dans chaque projet"),
    protege("en_attente", async ({ projet, seuil_absent_jours, seuil_perime_jours }) => {
      const reference = aujourdhui();
      const tous = await inventorier();

      let depots: Depot[] = tous;
      if (projet) {
        const depot = await resoudreDepot(projet, tous);
        if (!depot) {
          return erreur(
            `Aucun projet ne correspond à « ${projet} ».`,
            `Projets disponibles : ${nomsDisponibles(tous).join(", ")}.`
          );
        }
        depots = [depot];
      }

      const lignes: Ligne[] = await Promise.all(
        depots.map(async (depot): Promise<Ligne> => {
          const [etat, dateCommit] = await Promise.all([
            lireEtat(depot.chemin, reference),
            depot.versionne ? lireDateDernierCommit(depot.chemin) : Promise.resolve(null),
          ]);
          const joursCommit = joursDepuis(dateCommit, reference);

          let commitsDepuis: number | null = null;
          let perime = false;
          if (etat?.misAJour && etat.ageJours !== null && depot.versionne) {
            if (etat.ageJours > seuil_perime_jours) {
              commitsDepuis = await compterCommitsApres(depot.chemin, etat.misAJour.iso);
              perime = (commitsDepuis ?? 0) > 0;
            }
          }

          const absent =
            etat === null && joursCommit !== null && joursCommit <= seuil_absent_jours;
          return { depot, etat, joursCommit, commitsDepuis, perime, absent };
        })
      );

      const avecEtat = lignes.filter((l) => l.etat !== null);
      const absents = lignes
        .filter((l) => l.absent)
        .sort((a, b) => (a.joursCommit ?? 0) - (b.joursCommit ?? 0));
      const perimes = avecEtat.filter((l) => l.perime);
      const relances = avecEtat.flatMap((l) =>
        l.etat!.relances.map((r) => ({ projet: l.depot.nom, r }))
      );
      const parDate = (a: { r: Relance }, b: { r: Relance }) =>
        (a.r.date?.ms ?? 0) - (b.r.date?.ms ?? 0);
      const urgentes = relances
        .filter((x) => x.r.statut === "echue" || x.r.statut === "aujourd_hui")
        .sort(parDate);
      const aVenir = relances.filter((x) => x.r.statut === "a_venir").sort(parDate);
      const nbAttentes = avecEtat.reduce((n, l) => n + l.etat!.enAttente.length, 0);

      const s: string[] = [`# Ce qui attend, au ${reference.texte}`, ""];

      if (projet && avecEtat.length === 0) {
        const l = lignes[0];
        s.push(
          `Le projet ${l.depot.nom} n'a pas d'${NOM_FICHIER_ETAT} à sa racine (${l.depot.chemin}).`,
          l.joursCommit !== null
            ? `Dernier commit : ${formaterAnciennete(l.joursCommit)}.`
            : ""
        );
        return texte(s.join("\n").trimEnd());
      }

      s.push(
        `${avecEtat.length} ETAT.md lu(s). ${urgentes.length} relance(s) échue(s) ou du jour, ${aVenir.length} à venir, ${nbAttentes} attente(s) en cours. ${absents.length} dépôt(s) actif(s) sans ETAT.md, ${perimes.length} ETAT.md à rafraîchir.`,
        ""
      );

      s.push("## Relances échues ou du jour", "");
      if (urgentes.length === 0) s.push("Aucune.");
      else for (const x of urgentes) s.push(rendreRelance(x.r, x.projet));
      s.push("");

      if (aVenir.length > 0) {
        s.push("## Relances à venir", "");
        for (const x of aVenir) s.push(rendreRelance(x.r, x.projet));
        s.push("");
      }

      if (avecEtat.length > 0) {
        s.push("## Par projet", "");
        // Les projets avec une relance urgente d'abord, puis du plus récemment mis à jour au plus ancien.
        const urgentsParProjet = new Set(urgentes.map((x) => x.projet));
        const tries = [...avecEtat].sort((a, b) => {
          const ua = urgentsParProjet.has(a.depot.nom) ? 0 : 1;
          const ub = urgentsParProjet.has(b.depot.nom) ? 0 : 1;
          if (ua !== ub) return ua - ub;
          return (a.etat!.ageJours ?? 1e9) - (b.etat!.ageJours ?? 1e9);
        });
        for (const l of tries) s.push(...rendreProjet(l), "");
      }

      if (absents.length > 0) {
        s.push(`## Dépôts actifs sans ETAT.md (commit dans les ${seuil_absent_jours} derniers jours)`, "");
        for (const l of absents) {
          s.push(`- **${l.depot.nom}**, dernier commit ${formaterAnciennete(l.joursCommit)} (${l.depot.chemin})`);
        }
        s.push("");
      }

      if (perimes.length > 0) {
        s.push(`## ETAT.md à rafraîchir (plus de ${seuil_perime_jours} jours et des commits depuis)`, "");
        for (const l of perimes) {
          s.push(
            `- **${l.depot.nom}**, mis à jour le ${l.etat!.misAJour!.texte}, ${l.commitsDepuis} commit(s) depuis`
          );
        }
        s.push("");
      }

      return texte(s.join("\n").trimEnd());
    })
  );
}
