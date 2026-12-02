/**
 * Transport HTTP (Streamable HTTP, sans état) pour brancher Pilotage comme
 * connecteur distant, par exemple dans claude.ai derrière Tailscale Funnel.
 *
 * Sécurité :
 * - le serveur n'écoute que sur 127.0.0.1, c'est le tunnel qui l'expose ;
 * - seule l'URL `/mcp/<jeton>` répond, tout le reste renvoie 404 ;
 * - le jeton (PILOTAGE_JETON) doit faire au moins 32 caractères, sinon le
 *   serveur refuse de démarrer ; la comparaison est faite à temps constant.
 */

import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

import { creerServeur, VERSION } from "./serveur.js";
import { config } from "./config.js";

const LONGUEUR_MIN_JETON = 32;

function jetonValide(recu: string, attendu: Buffer): boolean {
  const b = Buffer.from(recu, "utf8");
  return b.length === attendu.length && timingSafeEqual(b, attendu);
}

function repondre(res: http.ServerResponse, statut: number, message: string): void {
  if (res.headersSent) return;
  res.writeHead(statut, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(message);
}

export async function demarrerHttp(): Promise<void> {
  const jeton = (process.env.PILOTAGE_JETON ?? "").trim();
  if (jeton.length < LONGUEUR_MIN_JETON) {
    throw new Error(
      `PILOTAGE_JETON absent ou trop court (${LONGUEUR_MIN_JETON} caractères minimum) : refus de démarrer en HTTP.`
    );
  }
  const attendu = Buffer.from(jeton, "utf8");
  const port = Number.parseInt(process.env.PILOTAGE_HTTP_PORT ?? "", 10) || 8787;

  const serveurHttp = http.createServer(async (req, res) => {
    const chemin = new URL(req.url ?? "/", "http://localhost").pathname;
    const morceaux = chemin.split("/").filter(Boolean);

    if (morceaux.length !== 2 || morceaux[0] !== "mcp" || !jetonValide(morceaux[1], attendu)) {
      repondre(res, 404, "Introuvable");
      return;
    }

    // Mode sans état : un serveur et un transport neufs par requête.
    const serveur = creerServeur();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => {
      void transport.close();
      void serveur.close();
    });

    try {
      await serveur.connect(transport);
      await transport.handleRequest(req, res);
    } catch (err) {
      console.error("[pilotage] erreur HTTP :", err);
      repondre(res, 500, "Erreur interne");
    }
  });

  await new Promise<void>((resolve, reject) => {
    serveurHttp.once("error", reject);
    serveurHttp.listen(port, "127.0.0.1", resolve);
  });

  console.error(
    `[pilotage] serveur MCP v${VERSION} en HTTP sur http://127.0.0.1:${port}/mcp/<jeton>, racines : ${config.racines.join(" ; ")}`
  );
}
