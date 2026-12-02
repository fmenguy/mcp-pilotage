#!/usr/bin/env node

/**
 * Pilotage, serveur MCP de cartographie des projets de François.
 *
 * Point d'entrée du serveur. Il expose, en lecture seule, tout ce qu'un agent
 * doit savoir pour comprendre l'écosystème : l'inventaire des dépôts scanné en
 * direct sur le disque, le contenu de leurs fichiers de contexte, leur état
 * git et une recherche transverse.
 *
 * Usage :
 *   node dist/index.js          transport stdio (Claude Code, Codex...)
 *   node dist/index.js --http   transport HTTP pour un connecteur distant,
 *                               voir src/http.ts (PILOTAGE_JETON requis)
 *
 * Configuration facultative par variables d'environnement, voir src/config.ts.
 *
 * @author François
 * @license MIT
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { config } from "./config.js";
import { creerServeur, VERSION } from "./serveur.js";
import { demarrerHttp } from "./http.js";

async function demarrerStdio(): Promise<void> {
  const server = creerServeur();
  const transport = new StdioServerTransport();
  await server.connect(transport);

  // Les logs passent par stderr : stdout est réservé au protocole MCP.
  console.error(
    `[pilotage] serveur MCP v${VERSION} démarré, racines scannées : ${config.racines.join(" ; ")}`
  );
}

const modeHttp = process.argv.includes("--http");

(modeHttp ? demarrerHttp() : demarrerStdio()).catch((err) => {
  console.error("[pilotage] erreur fatale :", err);
  process.exit(1);
});

// Un rejet non géré ne doit jamais tuer le serveur en pleine session.
process.on("unhandledRejection", (raison) => {
  console.error("[pilotage] promesse rejetée non gérée :", raison);
});
