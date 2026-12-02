/**
 * Test du transport HTTP.
 *
 * Démarre le serveur compilé en mode --http sur un port libre avec un jeton
 * jetable, vérifie que les mauvaises URL renvoient 404, puis appelle
 * listTools et diagnostic_pilotage par le client MCP Streamable HTTP.
 *
 * Usage : node tests/http-test.mjs
 */

import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const racineProjet = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pointEntree = path.join(racineProjet, "dist", "index.js");
const port = 18787;
const jeton = randomBytes(32).toString("hex");
const base = `http://127.0.0.1:${port}`;

function verifier(condition, message) {
  if (!condition) throw new Error(`ÉCHEC : ${message}`);
  console.log(`ok   ${message}`);
}

const serveur = spawn(process.execPath, [pointEntree, "--http"], {
  env: { ...process.env, PILOTAGE_JETON: jeton, PILOTAGE_HTTP_PORT: String(port) },
  stdio: ["ignore", "ignore", "pipe"],
});

try {
  await new Promise((resolve, reject) => {
    const minuterie = setTimeout(() => reject(new Error("démarrage trop long")), 10_000);
    serveur.stderr.on("data", (d) => {
      if (String(d).includes("en HTTP")) {
        clearTimeout(minuterie);
        resolve();
      }
    });
    serveur.once("exit", (code) => reject(new Error(`serveur arrêté, code ${code}`)));
  });

  for (const chemin of ["/", "/mcp", "/mcp/mauvais-jeton", `/mcp/${jeton}/plus`]) {
    const r = await fetch(base + chemin, { method: "POST" });
    verifier(r.status === 404, `${chemin.replace(jeton, "<jeton>")} renvoie 404`);
  }

  const client = new Client({ name: "test-http", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp/${jeton}`)));

  const { tools } = await client.listTools();
  verifier(tools.length >= 12, `listTools renvoie ${tools.length} outils`);

  const diag = await client.callTool({ name: "diagnostic_pilotage", arguments: {} });
  const texte = diag.content.find((c) => c.type === "text")?.text ?? "";
  verifier(texte.includes("racines_scannees"), "diagnostic_pilotage répond");

  await client.close();

  // Sans jeton suffisant, le mode HTTP doit refuser de démarrer.
  const refus = spawn(process.execPath, [pointEntree, "--http"], {
    env: { ...process.env, PILOTAGE_JETON: "court", PILOTAGE_HTTP_PORT: String(port + 1) },
    stdio: "ignore",
  });
  const code = await new Promise((resolve) => refus.once("exit", resolve));
  verifier(code === 1, "jeton trop court : refus de démarrer");

  console.log("\nTous les tests HTTP passent.");
} finally {
  serveur.kill();
}
