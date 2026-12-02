/**
 * Fabrique du serveur MCP Pilotage, partagée par les deux transports
 * (stdio dans index.ts, HTTP dans http.ts).
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { enregistrerOutilsInventaire } from "./outils/inventaire.js";
import { enregistrerOutilsCerveau } from "./outils/cerveau.js";
import { enregistrerOutilsGit } from "./outils/git.js";
import { enregistrerOutilsRecherche } from "./outils/recherche.js";
import { enregistrerOutilsUsage } from "./outils/usage.js";
import { enregistrerOutilsAgents } from "./outils/agents.js";
import { enregistrerOutilsEtat } from "./outils/etat.js";

export const VERSION = "1.1.0";

const INSTRUCTIONS = [
  "Ce serveur cartographie tous les projets de l'utilisateur présents sur sa machine.",
  "Il est conçu pour être branché dans n'importe lequel de ses dépôts : il te permet de découvrir seul l'écosystème complet, sans que l'utilisateur ait à te le décrire.",
  "Ordre d'usage conseillé quand tu démarres sans contexte : apercu_ecosysteme pour la vue d'ensemble, puis decrire_projet et lire_cerveau sur le projet qui t'intéresse, etat_git pour savoir ce qui bouge, chercher_partout et trouver_fichiers pour localiser un sujet à travers les dépôts.",
  "usage_ia_claude donne les tokens consommés et les factures de l'API Claude de l'utilisateur, utile par exemple pour sourcer un article de blog avec des chiffres réels. tokens_agents donne les tokens réellement consommés par Claude Code, Codex et Mistral Vibe, lus dans leurs journaux locaux, par agent, projet, modèle et jour.",
  "L'inventaire vient d'un scan du disque à chaque appel, il n'y a aucun fichier de configuration à maintenir, donc l'information n'est jamais périmée.",
  "suivi_agents dit où en est chaque agent de code actif (Codex, Claude Code, Mistral Vibe) et signale les suites de tests orphelines ou en doublon.",
  "en_attente rassemble les fichiers ETAT.md tenus à la racine des projets : ce qui est en cours, ce qui attend (de quoi, de qui), les relances datées et la prochaine étape. Il met en tête les relances échues et signale les ETAT.md absents ou trop vieux. Git dit ce qui a bougé, en_attente dit ce qui attend.",
  "Tous les outils sont strictement en lecture seule : ils n'écrivent, ne commitent et ne poussent jamais rien.",
].join(" ");

/** Crée un serveur MCP avec tous les outils enregistrés. */
export function creerServeur(): McpServer {
  const server = new McpServer(
    { name: "pilotage", version: VERSION },
    { instructions: INSTRUCTIONS }
  );

  enregistrerOutilsInventaire(server);
  enregistrerOutilsCerveau(server);
  enregistrerOutilsGit(server);
  enregistrerOutilsRecherche(server);
  enregistrerOutilsUsage(server);
  enregistrerOutilsAgents(server);
  enregistrerOutilsEtat(server);

  return server;
}
