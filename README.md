# mcp-pilotage

🇫🇷 Français · 🇬🇧 [English](#english)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18+-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![MCP](https://img.shields.io/badge/MCP-Model%20Context%20Protocol-8B5CF6)](https://modelcontextprotocol.io)

Serveur MCP en lecture seule qui cartographie **tous les dépôts git présents sur la machine**. Un agent IA branché dans n'importe lequel d'entre eux découvre seul l'écosystème complet : inventaire, pile technique, état git en direct, fichiers de contexte et recherche transverse, sans explication préalable.

Node / TypeScript, SDK MCP officiel, transport stdio (et HTTP pour un connecteur distant), **strictement en lecture seule**. Les descriptions des outils et les réponses sont rédigées en français.

## Ce qu'il résout

Quand une quinzaine de dépôts vivent côte à côte, un agent qui démarre dans l'un d'eux ne sait rien des autres. Ce serveur lui donne, en un appel, la liste des projets, leur rôle, leur pile technique, leur état git en direct, et de quoi fouiller tous les projets d'un coup.

L'inventaire vient d'un **scan du disque à chaque appel** (avec un cache court), pas d'un fichier de configuration. Il ne peut donc pas devenir faux quand un projet est créé, renommé ou supprimé.

## Les outils exposés

| Outil | À quoi il sert |
|---|---|
| `apercu_ecosysteme` | Briefing de démarrage à froid. Synthèse markdown de tout l'écosystème, avec rôle, pile, branche et fraîcheur git de chaque projet, groupée par étiquette des favoris VS Code (voir plus bas) ou, à défaut, par famille. C'est l'appel à faire en premier. |
| `lister_projets` | Inventaire brut et filtrable : nom, chemin absolu, versionné ou non, pile, rôle résumé, documents de contexte disponibles, favori. Filtres par terme libre, par famille et par étiquette de favori. |
| `decrire_projet` | Fiche complète d'un seul projet : dépôt distant, dépendances marquantes, état git détaillé, derniers commits, branches, documents de contexte, arborescence de surface. |
| `lire_cerveau` | Contenu des fichiers de contexte d'un projet : `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md`, `.claude/AGENTS.md`, `README.md`, `ARCHITECTURE.md`, `CONTEXTE.md`, `ETAT-DES-LIEUX.md`, ou n'importe quel markdown de ses dossiers `docs`, `doc`, `notes`, `références`, `references`, `.claude`. Troncature réglable, mode liste sans contenu. |
| `etat_git` | État git lu au moment de l'appel : branche, dernier commit, fichiers non commités, avance et retard sur la branche distante suivie, niveau d'activité. Sans argument, tableau de bord de tous les dépôts trié du plus récemment touché au plus ancien ; chaque dépôt porte un champ `distant` (`aucun` pour un dépôt purement local, `sans suivi` si la branche courante n'a pas d'upstream, sinon l'URL de origin) et le résumé compte les dépôts sans distant (`depots_sans_distant`, `liste_sans_distant`). Avec un projet, détail et historique. |
| `chercher_partout` | Recherche de texte ou d'expression régulière dans le contenu de tous les dépôts à la fois, résultats groupés par projet avec fichier et numéro de ligne. |
| `trouver_fichiers` | Recherche de fichiers par nom ou par motif glob à travers tous les dépôts. Complémentaire du précédent : localiser plutôt que fouiller. |
| `diagnostic_pilotage` | Configuration effective du serveur : racines scannées, exclusions, moteur de recherche détecté, durée du scan complet. À appeler quand un résultat surprend. |
| `usage_ia_claude` | Tokens consommés, coûts en dollars et factures de l'API Claude, lus depuis un dossier local (voir plus bas). Totaux, détail mois par mois, classement par projet et par modèle. Utile pour sourcer un article avec des chiffres réels. |
| `tokens_agents` | Tokens réellement consommés par Claude Code, Codex et Mistral Vibe, lus dans leurs journaux de session locaux sur une fenêtre de N jours (30 par défaut). Répartition par agent, projet, modèle et jour, avec la part relue depuis le cache. Filtres `agent` et `projet`. Premier appel en quelques secondes, les suivants sont servis par un cache par fichier. |
| `suivi_agents` | Où en est chaque agent de code actif (Codex, Claude Code, Mistral Vibe) : modèle, dossier, branche, dernière activité, dernières commandes résumées, fichiers modifiés, sous-agents. Section Processus : charge du processeur, suites de tests orphelines ou en doublon par clone. Paramètres `fenetre_minutes`, `session`, `detail`. |
| `en_attente` | Ce qui attend dans chaque projet, lu dans les fichiers `ETAT.md` tenus à leur racine (voir plus bas) : en cours, en attente (de quoi, de qui, depuis quand), relances datées, prochaine étape. Relances échues ou du jour en tête, puis un bloc par projet. Signale les dépôts actifs sans `ETAT.md` (commit dans les 14 derniers jours) et les `ETAT.md` à rafraîchir (plus de 7 jours et des commits depuis). Paramètres `projet`, `seuil_absent_jours`, `seuil_perime_jours`. |

## Garanties de sécurité

Le serveur est **en lecture seule par construction** :

- aucun outil n'écrit, ne crée, ne supprime ni ne renomme de fichier ;
- aucune commande git modifiante n'est utilisée, ni `add`, ni `commit`, ni `push`, ni `checkout`, ni `fetch`, ni `reset`. Seuls `rev-parse`, `log`, `status`, `branch`, `rev-list` et `remote -v` sont appelés ;
- aucun accès réseau sortant ; en mode HTTP, écoute sur `127.0.0.1` seulement (voir « Connecteur distant ») ;
- `suivi_agents` ne lit que la fin des journaux de session (jamais le fichier entier, jamais un message complet restitué) et interroge la liste des processus par `Get-CimInstance Win32_Process` ; la charge du processeur est mesurée par Node (deux relevés de `os.cpus()` espacés d'une seconde, avant le lancement de PowerShell) : il ne tue aucun processus, ne change aucune priorité, n'écrit rien ;
- les lectures restent confinées aux racines configurées, et un garde-fou refuse tout chemin qui sortirait du projet ciblé. Seule exception, le fichier de favoris de Project Manager (`projects.json`), lu sans jamais être modifié ;
- les fichiers de secrets (`.env`, `.env.*`, `*.env`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa*`, `id_ed25519*`) ne sont jamais fouillés par `chercher_partout`, y compris dans les dossiers hors git et sans ripgrep. Avec ripgrep, les `.gitignore` sont en plus respectés.

Chaque outil le déclare aussi au client par les annotations MCP : `readOnlyHint` vrai, `destructiveHint` faux, `idempotentHint` vrai et `openWorldHint` faux, avec un titre lisible en français. Un client comme l'appli Claude peut ainsi les autoriser une fois pour toutes.

## Prérequis

- Node.js 18 ou plus
- git dans le `PATH`
- [ripgrep](https://github.com/BurntSushi/ripgrep) facultatif : détecté dans le `PATH`, puis dans l'installation de VS Code. Sans lui, la recherche bascule sur un repli en Node, plus lent.
- Windows pour la section Processus de `suivi_agents` (elle passe par PowerShell). Sur les autres systèmes, cette section renvoie un message d'indisponibilité, le reste fonctionne.

## Installation

```powershell
git clone https://github.com/fmenguy/mcp-pilotage.git
cd mcp-pilotage
npm install
npm run build
```

Le point d'entrée compilé est `dist/index.js`. Le plus simple est de cloner ce dépôt **à côté des autres** (par exemple dans `C:\projets`) : sans réglage, le serveur scanne le dossier qui le contient.

## Brancher le serveur

Dans Claude Code, pour l'avoir dans tous les projets d'un coup :

```powershell
claude mcp add pilotage --scope user -- node C:/projets/mcp-pilotage/dist/index.js
```

Ou dépôt par dépôt, avec `--scope project`, ce qui revient à créer un `.mcp.json` à la racine du dépôt :

```json
{
  "mcpServers": {
    "pilotage": {
      "command": "node",
      "args": ["C:/projets/mcp-pilotage/dist/index.js"]
    }
  }
}
```

Adapter le chemin à l'endroit où le dépôt a été cloné. N'importe quel client MCP en stdio fonctionne de la même façon.

### Connecteur distant (claude.ai, appli mobile)

Pour interroger Pilotage depuis une conversation claude.ai, y compris en vocal sur l'appli mobile, le serveur a aussi un mode HTTP (Streamable HTTP, sans état). Les connecteurs claude.ai sont appelés depuis les serveurs d'Anthropic : il faut donc une URL publique, ici fournie par [Tailscale Funnel](https://tailscale.com/kb/1223/funnel).

```powershell
powershell -ExecutionPolicy Bypass -File scripts/demarrer-http.ps1
```

Le script crée au premier lancement un jeton aléatoire de 64 caractères dans `%USERPROFILE%\.pilotage\jeton.txt` (hors du dépôt), puis démarre `node dist/index.js --http` et écrit le journal dans `%USERPROFILE%\.pilotage\http.log`. Si le port est déjà occupé, il n'essaie pas de lancer node : il écrit dans le journal quel processus tient le port et sort avec le code 2.

Le port par défaut est 8795 et non 8787 : 8787 est aussi le port de `wrangler dev` (Cloudflare), et si une autre appli l'occupe, Pilotage ne démarre pas tandis que Funnel expose cette autre appli sur Internet à sa place.

Démarrage automatique à chaque ouverture de session, sans fenêtre visible et sans droit administrateur :

```powershell
powershell -ExecutionPolicy Bypass -File scripts/installer-demarrage.ps1
```

Le script enregistre pour l'utilisateur courant une tâche planifiée « Pilotage serveur HTTP » (niveau limité, sans limite de durée, trois redémarrages à une minute d'intervalle en cas d'échec, jamais deux instances à la fois). Il la démarre tout de suite si le port est libre ; sinon il ne touche à rien et la tâche prendra le relais à la prochaine ouverture de session. Pour la retirer : `scripts/installer-demarrage.ps1 -Desinstaller`.

Relance automatique, pour que Funnel ne se retrouve pas devant un port vide (erreur 502 ou « impossible de joindre » dans claude.ai) :

- `demarrer-http.ps1` relance node chaque fois qu'il s'arrête, quel que soit son code de sortie. Le délai double à chaque arrêt rapproché (de 5 secondes à 5 minutes) et revient à 5 secondes après cinq minutes de marche. Chaque arrêt et chaque relance sont notés dans `%USERPROFILE%\.pilotage\http-relances.log`, et le journal d'erreurs du lancement précédent est gardé dans `http.log.1`.
- node tourne dans sa propre console cachée : si le script de relance est arrêté (signal d'interruption, fin de la tâche), node continue de répondre.
- la tâche a un second déclencheur toutes les 5 minutes. Si elle ne tourne plus, il la relance, et le script reprend sous surveillance le node resté seul au lieu d'en lancer un second.

Après `npm run build`, il faut arrêter le node en cours pour charger le nouveau `dist/index.js` : la boucle le relance aussitôt. Arrêter la tâche planifiée ne suffit pas, puisque node lui survit.

Exposition une fois pour toutes (la configuration Funnel survit aux redémarrages ; la première fois, Tailscale demande d'activer Funnel sur le tailnet depuis sa console) :

```powershell
tailscale funnel --bg 8795
```

Si Funnel avait été configuré sur 8787 avec une version précédente, le reconfigurer avec cette commande.

URL à déclarer dans claude.ai (Paramètres, Connecteurs, Ajouter un connecteur personnalisé) : `https://<machine>.<tailnet>.ts.net/mcp/<jeton>`.

Sécurité du mode HTTP :

- écoute sur `127.0.0.1` seulement, c'est Funnel qui expose ;
- seule l'URL `/mcp/<jeton>` répond, tout le reste renvoie 404, et le jeton est comparé à temps constant ;
- refus de démarrer si `PILOTAGE_JETON` est absent ou fait moins de 32 caractères ;
- quiconque connaît l'URL lit tout ce que lisent les outils (code, `ETAT.md`, coûts API). En cas de fuite, supprimer `jeton.txt`, relancer le script et redéclarer l'URL. Pour tout couper : `tailscale funnel --https=443 off`.

| Variable | Défaut | Rôle |
|---|---|---|
| `PILOTAGE_JETON` | aucun | Jeton secret du mode HTTP (32 caractères minimum). Fourni par le script. |
| `PILOTAGE_HTTP_PORT` | `8795` | Port local du mode HTTP. |

## Configuration facultative

Tout est pilotable par variables d'environnement, dans le bloc `env` du `.mcp.json` ou avec `-e` sur `claude mcp add`. Aucune n'est obligatoire.

| Variable | Défaut | Rôle |
|---|---|---|
| `PILOTAGE_RACINES` | le dossier qui contient ce dépôt | Dossiers parents à scanner, séparés par des points-virgules. |
| `PILOTAGE_PROFONDEUR` | `2` | Profondeur de descente pour trouver un `.git`. La descente s'arrête dès qu'un dépôt est trouvé. |
| `PILOTAGE_EXCLUSIONS` | (vide) | Noms de dossiers à ignorer en plus de la liste par défaut, séparés par des points-virgules. |
| `PILOTAGE_CACHE_MS` | `60000` | Durée de vie du cache de scan. Le paramètre `rafraichir` des outils le contourne. |
| `PILOTAGE_RIPGREP` | (auto) | Chemin forcé vers `rg`. Sinon détecté dans le `PATH`, puis dans l'installation de VS Code. |
| `PILOTAGE_TIMEOUT_GIT_MS` | `15000` | Délai maximal d'une commande git. |
| `PILOTAGE_TAILLE_MAX_FICHIER` | `1048576` | Taille maximale d'un fichier lu ou fouillé, en octets. |
| `PILOTAGE_DOSSIER_USAGE` | `usage/` dans ce dépôt | Dossier lu par `usage_ia_claude` (voir ci-dessous). |
| `PILOTAGE_DOSSIER_CODEX` | `~/.codex/sessions` | Journaux de session Codex lus par `suivi_agents` et `tokens_agents` (ce dernier lit aussi `archived_sessions` à côté). |
| `PILOTAGE_DOSSIER_CLAUDE` | `~/.claude/projects` | Journaux de session Claude Code lus par `suivi_agents` et `tokens_agents`. |
| `PILOTAGE_DOSSIER_VIBE` | `~/.vibe/logs/session/unified` | Sessions Mistral Vibe lues par `suivi_agents` et `tokens_agents`. |
| `PILOTAGE_DOSSIER_PILOTE` | `strates-fmenguy/.claude` dans la première racine | Dossier où `suivi_agents` regarde `agent.lock` et `recaps/`. Sans ce dossier, `agent.lock` est simplement signalé absent. |
| `PILOTAGE_FAVORIS` | `projects.json` de Project Manager pour VS Code | Fichier de favoris lu pour les étiquettes (voir ci-dessous). `aucun` désactive la lecture. |

Exemple avec plusieurs racines :

```powershell
claude mcp add pilotage --scope user -e "PILOTAGE_RACINES=C:/projets;E:/autres-projets" -- node C:/projets/mcp-pilotage/dist/index.js
```

## Le dossier d'usage de l'API Claude

`usage_ia_claude` lit six sortes de fichiers, déposés à la main, et ne les modifie jamais. Aucun n'est obligatoire, l'outil rend ce qu'il trouve :

- un export CSV des tokens par mois, nommé `claude_api_tokens_AAAA_MM.csv` (export de la console Claude) ;
- un export CSV des coûts par mois, nommé `claude_api_cost_AAAA_MM.csv` (page Coût de la console, flèche de téléchargement). Il donne des dollars par projet, modèle et type de coût (jetons, recherche web, exécution de code, session d'agent), mais pas de nombre de tokens ;
- un fichier `factures.csv` (colonnes `date,echeance,total_eur,statut`), tenu à la main, pour les factures de claude.ai : elles mélangent abonnement et usage mesuré et ne se déduisent pas des tokens ;
- un fichier `factures_api_claude.csv` (colonnes `date,numero,description,ht_usd,tva_usd,total_usd,statut`), tenu à la main, pour les recharges de crédit de la console, en dollars ;
- un fichier `abonnements.csv` (colonnes `nom,prix_eur,jour,depuis,credit_api_usd,jour_credit,credit_associe,usage,fin`), tenu à la main, pour les forfaits IA. La colonne `fin`, facultative, marque un abonnement résilié : il sort du total mensuel, puis de la liste une fois la date passée ;
- un fichier `factures_openai.csv`, aux mêmes colonnes que `factures.csv`, pour les factures OpenAI.

Le dossier `usage/` de ce dépôt est ignoré par git : on peut y déposer ses fichiers sans risque de les publier, ou pointer ailleurs avec `PILOTAGE_DOSSIER_USAGE`. Sans fichier, l'outil répond qu'il n'a trouvé aucun export et indique le dossier attendu.

## Les favoris VS Code

Le scan du disque devine une famille à partir de la pile technique, mais pas le classement que l'on a en tête. Si l'extension [Project Manager](https://marketplace.visualstudio.com/items?itemName=alefragnani.project-manager) est installée, le serveur lit son fichier de favoris (`projects.json`, dans le `globalStorage` de VS Code) et rattache à chaque projet scanné :

- ses **étiquettes** (`tags`), qui deviennent le regroupement de `apercu_ecosysteme` et le filtre `etiquette` de `lister_projets`. Un projet portant plusieurs étiquettes apparaît dans chacune, les projets absents des favoris sont rangés dans une section « Hors favoris » ;
- le **nom du favori**, quand il diffère du nom du dossier. `decrire_projet` et les autres outils acceptent ce nom pour désigner le projet.

Les favoris désactivés sont ignorés, et ceux dont le dossier n'existe plus ou sort des racines scannées sont signalés par `apercu_ecosysteme`, `lister_projets` et `diagnostic_pilotage`. Sans l'extension, ou avec `PILOTAGE_FAVORIS=aucun`, tout se comporte comme avant : regroupement par famille. `apercu_ecosysteme` garde d'ailleurs ce mode à portée avec `regroupement: "familles"`.

## Le fichier ETAT.md

Git dit ce qui a bougé, pas ce qui attend. Chaque projet suivi tient donc à sa racine un `ETAT.md` court, toujours au même format, que `en_attente` lit sans aucune interprétation :

```markdown
# État : nom-du-projet

Mis à jour : 30/11/2026

## En cours
- chantier actif, une ligne par chantier

## En attente
- quoi | de : qui ou quoi | depuis : 25/11/2026

## Relances
- 05/12/2026 | qui | objet de la relance

## Prochaine étape
- une seule action concrète
```

Les cinq blocs sont toujours présents, dans cet ordre. Une section vide contient `- rien`. Les dates sont au format `JJ/MM/AAAA` (`AAAA-MM-JJ` est toléré). Une relance est échue dès que sa date est passée. Ce qui est terminé est supprimé, le fichier décrit le présent. Les écarts au format (section manquante, date illisible) sont signalés sans rien bloquer.

C'est la session de travail de chaque projet qui tient son `ETAT.md` à jour, le serveur ne fait que le lire. Comme il peut contenir des noms de personnes ou des démarches en cours, il vaut mieux l'ajouter à son gitignore global plutôt que de le versionner.

## Conventions d'écriture

Deux registres cohabitent volontairement dans le code et dans les réponses :

- **Les identifiants restent en ASCII** : noms d'outils (`apercu_ecosysteme`), noms de paramètres (`rafraichir`, `seulement_modifies`), clés JSON des résultats (`depots_git`, `resultat_tronque`). C'est une convention de sérialisation stable, sur laquelle un appelant peut s'appuyer sans se soucier des accents.
- **Tout ce qui se lit est écrit en français correct**, entièrement accentué : descriptions des outils, descriptions des paramètres, titres et en-têtes du markdown généré, messages d'état et d'erreur, valeurs de repli.

Les filtres textuels (`filtre`, `famille`, `etiquette`) comparent sans tenir compte des accents ni de la casse : `Ecriture et romans` et `Écriture et romans` donnent le même résultat, mais la valeur renvoyée reste toujours la forme correcte.

Le contenu extrait des fichiers des projets (rôles déduits d'un `CLAUDE.md` ou d'un `README`) est restitué **tel quel**, sans retouche.

## Performances observées

Mesures relevées sur une machine Windows avec 20 projets (17 dépôts git et 3 dossiers hors git) :

| Appel | Durée |
|---|---|
| Scan complet du disque, cache vide | 100 à 260 ms |
| `lister_projets` avec cache chaud | 1 ms |
| `apercu_ecosysteme` avec état git de tous les dépôts | 1,4 s |
| `etat_git` sur tous les dépôts | 1,4 s |
| `decrire_projet` sur un projet | 150 ms |
| `chercher_partout` avec ripgrep | 50 à 150 ms |
| `chercher_partout` sans ripgrep (repli Node) | 1,1 s |
| `trouver_fichiers` sur tous les dépôts | 160 ms |
| `en_attente` sur tous les dépôts | 330 ms |

Les dossiers `node_modules`, `.git`, `dist`, `build`, `.astro`, `venv`, `__pycache__` et une vingtaine d'autres ne sont jamais parcourus.

## Développement

```powershell
npm run dev                     # exécution directe des sources via tsx
npm run build                   # compilation TypeScript vers dist/
npm test                        # client MCP stdio qui appelle chaque outil et chronomètre (nécessite npm run build)
node tests/http-test.mjs        # mode HTTP : 404 hors jeton, listTools et un appel réel, refus sans jeton
node tests/suivi-agents.mjs [minutes] [filtre] [detail]   # appelle seulement suivi_agents sur les vrais journaux
node tests/verif-accents.mjs    # contrôle de l'accentuation et de l'encodage UTF-8
```

`tests/client-test.mjs` démarre le serveur compilé, liste les outils et exerce chaque outil avec des paramètres réels sur ce dépôt lui-même, y compris un cas d'erreur (projet inexistant). C'est le moyen le plus rapide de vérifier une modification.

`tests/verif-accents.mjs` affiche les descriptions complètes telles qu'un modèle les reçoit, compte les caractères accentués, contrôle les points de code du markdown généré et vérifie que les fichiers source sont en UTF-8 sans BOM.

## Organisation du code

```
src/
  index.ts            point d'entrée, choix du transport (stdio ou --http)
  serveur.ts          création du serveur MCP et enregistrement des outils
  http.ts             transport HTTP protégé par jeton, pour un connecteur distant
  config.ts           configuration, variables d'environnement, motifs de secrets
  core/
    fichiers.ts       parcours et lectures tolérantes aux erreurs, glob maison
    depots.ts         scan des racines, cache, résolution d'un projet par nom
    favoris.ts        lecture des favoris et étiquettes de Project Manager
    stack.ts          détection de la pile technique et de la famille
    cerveau.ts        repérage et lecture des documents de contexte
    git.ts            état git en lecture seule
    recherche.ts      recherche transverse, ripgrep avec repli Node
    usage.ts          lecture et agrégation des exports de tokens, de coûts et des factures
    agents.ts         journaux Codex, Claude Code et Vibe (fin de fichier seulement), processus vivants
    etat.ts           lecture et analyse des fichiers ETAT.md
  outils/             définition des outils MCP exposés
  utils/reponse.ts    formatage des réponses et garde-fou anti-plantage
tests/                client de test MCP, essai de suivi_agents, contrôle des accents
```

## Licence

MIT, voir [LICENSE](LICENSE).

Auteur : François Menguy, [fmenguy.fr](https://fmenguy.fr).

---

<a id="english"></a>

# mcp-pilotage (English)

🇬🇧 English · 🇫🇷 [Français](#mcp-pilotage)

A read-only MCP server that maps **every git repository on your machine**. An AI agent opened in any one of them can discover the whole ecosystem on its own: inventory, tech stack, live git status, context files and cross-repository search, with no briefing needed.

Node / TypeScript, official MCP SDK, stdio transport (and HTTP for a remote connector), **strictly read only**. Tool descriptions and answers are written in French; tool and parameter names are ASCII identifiers.

## The problem it solves

With fifteen or so repositories side by side, an agent that starts in one of them knows nothing about the others. This server gives it, in a single call, the list of projects, their purpose, their tech stack, their live git status, and a way to search all of them at once.

The inventory comes from **a disk scan on every call** (with a short cache), not from a configuration file. It cannot go stale when a project is created, renamed or deleted.

## Tools

| Tool | What it does |
|---|---|
| `apercu_ecosysteme` | Cold-start briefing. A markdown summary of the whole ecosystem, with each project's purpose, stack, branch and git freshness, grouped by VS Code favorite tag (see below) or, failing that, by family. This is the first call to make. |
| `lister_projets` | Raw, filterable inventory: name, absolute path, versioned or not, stack, short purpose, available context documents, favorite. Filters by free text, by family and by favorite tag. |
| `decrire_projet` | Full profile of one project: remote, notable dependencies, detailed git status, recent commits, branches, context documents, top-level tree. |
| `lire_cerveau` | Contents of a project's context files: `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md`, `.claude/AGENTS.md`, `README.md`, `ARCHITECTURE.md`, `CONTEXTE.md`, `ETAT-DES-LIEUX.md`, or any markdown file in its `docs`, `doc`, `notes`, `références`, `references` or `.claude` folders. Adjustable truncation, list-only mode. |
| `etat_git` | Git status read at call time: branch, last commit, uncommitted files, ahead/behind counts against the tracked remote branch, activity level. With no argument, a dashboard of every repository sorted from most to least recently touched; each repository carries a `distant` field (`aucun` for a purely local repository, `sans suivi` when the current branch has no upstream, otherwise the origin URL) and the summary counts repositories without a remote (`depots_sans_distant`, `liste_sans_distant`). With a project, details and history. |
| `chercher_partout` | Text or regular expression search across the contents of every repository at once, results grouped by project with file and line number. |
| `trouver_fichiers` | File search by name or glob pattern across every repository. The counterpart of the previous tool: locate rather than grep. |
| `diagnostic_pilotage` | The server's effective configuration: scanned roots, exclusions, detected search engine, full scan duration. Call it when a result looks wrong. |
| `usage_ia_claude` | Tokens consumed, costs in dollars and invoices for the Claude API, read from a local folder (see below). Totals, month-by-month breakdown, ranking by project and by model. Handy for backing a blog post with real figures. |
| `tokens_agents` | Tokens actually consumed by Claude Code, Codex and Mistral Vibe, read from their local session logs over an N day window (30 by default). Breakdown by agent, project, model and day, with the share read from cache. `agent` and `projet` filters. The first call takes a few seconds, later ones are served from a per file cache. |
| `suivi_agents` | Status of each active coding agent (Codex, Claude Code, Mistral Vibe): model, folder, branch, last activity, summarized recent commands, modified files, subagents. A Processes section adds CPU load and flags orphaned or duplicate test runs per clone. Parameters `fenetre_minutes`, `session`, `detail`. |
| `en_attente` | What is waiting in each project, read from the `ETAT.md` files kept at their root (see below): in progress, waiting (on what, on whom, since when), dated follow-ups, next step. Overdue or due-today follow-ups come first, then one block per project. Flags active repositories with no `ETAT.md` (a commit in the last 14 days) and stale `ETAT.md` files (older than 7 days with commits since). Parameters `projet`, `seuil_absent_jours`, `seuil_perime_jours`. |

## Safety guarantees

The server is **read only by design**:

- no tool writes, creates, deletes or renames a file;
- no git command that changes anything is used: no `add`, `commit`, `push`, `checkout`, `fetch` or `reset`. Only `rev-parse`, `log`, `status`, `branch`, `rev-list` and `remote -v` are called;
- no outgoing network access; in HTTP mode, listens on `127.0.0.1` only (see "Remote connector");
- `suivi_agents` only reads the tail of session logs (never the whole file, never a full message returned) and queries the process list through `Get-CimInstance Win32_Process`; CPU load is measured by Node (two `os.cpus()` samples one second apart, taken before PowerShell starts): it kills no process, changes no priority, writes nothing;
- reads stay inside the configured roots, and a guard rejects any path that would escape the target project. The one exception is Project Manager's favorites file (`projects.json`), which is read and never modified;
- secret files (`.env`, `.env.*`, `*.env`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa*`, `id_ed25519*`) are never searched by `chercher_partout`, including in non-git folders and without ripgrep. With ripgrep, `.gitignore` files are honored as well.

Every tool also declares this to the client through MCP annotations: `readOnlyHint` true, `destructiveHint` false, `idempotentHint` true and `openWorldHint` false, with a readable French title. A client such as the Claude app can therefore allow them once and for all.

## Prerequisites

- Node.js 18 or later
- git on the `PATH`
- [ripgrep](https://github.com/BurntSushi/ripgrep), optional: looked up on the `PATH`, then in the VS Code installation. Without it, search falls back to a slower Node implementation.
- Windows for the Processes section of `suivi_agents` (it goes through PowerShell). On other systems that section reports it is unavailable; everything else works.

## Installation

```powershell
git clone https://github.com/fmenguy/mcp-pilotage.git
cd mcp-pilotage
npm install
npm run build
```

The compiled entry point is `dist/index.js`. The simplest setup is to clone this repository **next to your other ones** (for example in `C:\projets`): with no configuration, the server scans the folder that contains it.

## Hooking it up

In Claude Code, to get it in every project at once:

```powershell
claude mcp add pilotage --scope user -- node C:/projets/mcp-pilotage/dist/index.js
```

Or per repository with `--scope project`, which amounts to a `.mcp.json` at the repository root:

```json
{
  "mcpServers": {
    "pilotage": {
      "command": "node",
      "args": ["C:/projets/mcp-pilotage/dist/index.js"]
    }
  }
}
```

Adjust the path to wherever you cloned the repository. Any stdio MCP client works the same way.

### Remote connector (claude.ai, mobile app)

To query Pilotage from a claude.ai conversation, voice mode on the mobile app included, the server also has an HTTP mode (stateless Streamable HTTP). claude.ai connectors are called from Anthropic's servers, so a public URL is needed, provided here by [Tailscale Funnel](https://tailscale.com/kb/1223/funnel).

```powershell
powershell -ExecutionPolicy Bypass -File scripts/demarrer-http.ps1
```

On first run the script creates a random 64 character token in `%USERPROFILE%\.pilotage\jeton.txt` (outside the repository), then starts `node dist/index.js --http` and logs to `%USERPROFILE%\.pilotage\http.log`. If the port is already taken it does not try to launch node: it logs which process holds the port and exits with code 2.

The default port is 8795, not 8787: 8787 is also the port of `wrangler dev` (Cloudflare), and if another app holds it, Pilotage fails to start while Funnel exposes that other app to the Internet in its place.

Automatic start at every logon, with no visible window and no administrator rights:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/installer-demarrage.ps1
```

The script registers a "Pilotage serveur HTTP" scheduled task for the current user (limited level, no time limit, three restarts one minute apart on failure, never two instances at once). It starts the task right away if the port is free; otherwise it leaves everything alone and the task takes over at the next logon. To remove it: `scripts/installer-demarrage.ps1 -Desinstaller`. After an update, rerunning `npm run build` is enough, the task points at `dist/index.js`.

Expose it once (the Funnel configuration survives reboots; the first time, Tailscale asks you to enable Funnel on the tailnet from its console):

```powershell
tailscale funnel --bg 8795
```

If Funnel was set up on 8787 with an earlier version, reconfigure it with this command.

URL to declare in claude.ai (Settings, Connectors, Add custom connector): `https://<machine>.<tailnet>.ts.net/mcp/<token>`.

HTTP mode safety:

- listens on `127.0.0.1` only, Funnel does the exposing;
- only `/mcp/<token>` answers, everything else returns 404, and the token is compared in constant time;
- refuses to start if `PILOTAGE_JETON` is missing or shorter than 32 characters;
- anyone holding the URL reads whatever the tools read (code, `ETAT.md`, API costs). If it leaks, delete `jeton.txt`, rerun the script and declare the new URL. To shut everything off: `tailscale funnel --https=443 off`.

| Variable | Default | Purpose |
|---|---|---|
| `PILOTAGE_JETON` | none | Secret token for HTTP mode (32 characters minimum). Supplied by the script. |
| `PILOTAGE_HTTP_PORT` | `8795` | Local port for HTTP mode. |

## Optional configuration

Everything is driven by environment variables, in the `env` block of `.mcp.json` or with `-e` on `claude mcp add`. None is required.

| Variable | Default | Purpose |
|---|---|---|
| `PILOTAGE_RACINES` | the folder that contains this repository | Parent folders to scan, separated by semicolons. |
| `PILOTAGE_PROFONDEUR` | `2` | How deep to look for a `.git` folder. Descent stops as soon as a repository is found. |
| `PILOTAGE_EXCLUSIONS` | (empty) | Extra folder names to skip on top of the default list, separated by semicolons. |
| `PILOTAGE_CACHE_MS` | `60000` | Scan cache lifetime. The tools' `rafraichir` parameter bypasses it. |
| `PILOTAGE_RIPGREP` | (auto) | Forced path to `rg`. Otherwise looked up on the `PATH`, then in the VS Code installation. |
| `PILOTAGE_TIMEOUT_GIT_MS` | `15000` | Maximum duration of a git command. |
| `PILOTAGE_TAILLE_MAX_FICHIER` | `1048576` | Maximum size of a file read or searched, in bytes. |
| `PILOTAGE_DOSSIER_USAGE` | `usage/` in this repository | Folder read by `usage_ia_claude` (see below). |
| `PILOTAGE_DOSSIER_CODEX` | `~/.codex/sessions` | Codex session logs read by `suivi_agents` and `tokens_agents` (the latter also reads `archived_sessions` next to it). |
| `PILOTAGE_DOSSIER_CLAUDE` | `~/.claude/projects` | Claude Code session logs read by `suivi_agents` and `tokens_agents`. |
| `PILOTAGE_DOSSIER_VIBE` | `~/.vibe/logs/session/unified` | Mistral Vibe sessions read by `suivi_agents` and `tokens_agents`. |
| `PILOTAGE_DOSSIER_PILOTE` | `strates-fmenguy/.claude` under the first root | Folder where `suivi_agents` looks for `agent.lock` and `recaps/`. If it does not exist, `agent.lock` is simply reported as absent. |
| `PILOTAGE_FAVORIS` | Project Manager's `projects.json` for VS Code | Favorites file read for tags (see below). `aucun` turns it off. |

Example with several roots:

```powershell
claude mcp add pilotage --scope user -e "PILOTAGE_RACINES=C:/projets;E:/other-projects" -- node C:/projets/mcp-pilotage/dist/index.js
```

## The Claude API usage folder

`usage_ia_claude` reads six kinds of files, dropped in by hand, and never modifies them. None is required, the tool returns whatever it finds:

- a monthly CSV export of tokens, named `claude_api_tokens_YYYY_MM.csv` (exported from the Claude console);
- a monthly CSV export of costs, named `claude_api_cost_YYYY_MM.csv` (Cost page of the console, download arrow). It gives dollars per project, model and cost type (tokens, web search, code execution, agent session), but no token counts;
- a `factures.csv` file (columns `date,echeance,total_eur,statut`), kept by hand, for claude.ai invoices: they mix subscription and metered usage and cannot be derived from token counts;
- a `factures_api_claude.csv` file (columns `date,numero,description,ht_usd,tva_usd,total_usd,statut`), kept by hand, for console credit top-ups, in dollars;
- an `abonnements.csv` file (columns `nom,prix_eur,jour,depuis,credit_api_usd,jour_credit,credit_associe,usage,fin`), kept by hand, for AI plans. The optional `fin` column marks a cancelled plan: it leaves the monthly total, then the list once the date has passed;
- a `factures_openai.csv` file, with the same columns as `factures.csv`, for OpenAI invoices.

This repository's `usage/` folder is ignored by git, so you can drop your files there without any risk of publishing them, or point elsewhere with `PILOTAGE_DOSSIER_USAGE`. With no files, the tool replies that it found no export and gives the expected folder.

## VS Code favorites

The disk scan guesses a family from the tech stack, but not the grouping you have in mind. If the [Project Manager](https://marketplace.visualstudio.com/items?itemName=alefragnani.project-manager) extension is installed, the server reads its favorites file (`projects.json`, in VS Code's `globalStorage`) and attaches to each scanned project:

- its **tags**, which become the grouping of `apercu_ecosysteme` and the `etiquette` filter of `lister_projets`. A project with several tags shows up under each, and projects that are not favorites go to a "Hors favoris" section;
- the **favorite's name**, when it differs from the folder name. `decrire_projet` and the other tools accept that name to refer to the project.

Disabled favorites are skipped, and favorites whose folder no longer exists or lies outside the scanned roots are reported by `apercu_ecosysteme`, `lister_projets` and `diagnostic_pilotage`. Without the extension, or with `PILOTAGE_FAVORIS=aucun`, everything behaves as before: grouping by family. `apercu_ecosysteme` also keeps that mode at hand with `regroupement: "familles"`.

## The ETAT.md file

Git tells what moved, not what is waiting. Each tracked project therefore keeps a short `ETAT.md` at its root, always in the same format, which `en_attente` reads without any interpretation. The headings stay in French because they are what the parser looks for:

```markdown
# État : project-name

Mis à jour : 30/11/2026

## En cours
- active work, one line each

## En attente
- what | de : who or what | depuis : 25/11/2026

## Relances
- 05/12/2026 | who | what to follow up on

## Prochaine étape
- one concrete action
```

All five blocks are always there, in that order. An empty section holds `- rien`. Dates use `DD/MM/YYYY` (`YYYY-MM-DD` is accepted). A follow-up is overdue as soon as its date has passed. Finished items are removed: the file describes the present. Format deviations (missing section, unreadable date) are reported without blocking anything.

Each project's working session keeps its own `ETAT.md` up to date; the server only reads it. Since it may hold people's names or ongoing dealings, it is better added to your global gitignore than committed.

## Writing conventions

Two registers coexist on purpose in the code and in the answers:

- **Identifiers stay ASCII**: tool names (`apercu_ecosysteme`), parameter names (`rafraichir`, `seulement_modifies`), JSON result keys (`depots_git`, `resultat_tronque`). It is a stable serialization convention callers can rely on without worrying about accents.
- **Everything meant to be read is proper, fully accented French**: tool descriptions, parameter descriptions, titles and headers of the generated markdown, status and error messages, fallback values.

Text filters (`filtre`, `famille`, `etiquette`) ignore accents and case: `Ecriture et romans` and `Écriture et romans` give the same result, but the returned value always keeps the correct spelling.

Content extracted from project files (purposes taken from a `CLAUDE.md` or a `README`) is returned **as is**, untouched.

## Observed performance

Measured on a Windows machine with 20 projects (17 git repositories and 3 non-git folders):

| Call | Duration |
|---|---|
| Full disk scan, cold cache | 100 to 260 ms |
| `lister_projets` with warm cache | 1 ms |
| `apercu_ecosysteme` with git status of every repository | 1.4 s |
| `etat_git` on every repository | 1.4 s |
| `decrire_projet` on one project | 150 ms |
| `chercher_partout` with ripgrep | 50 to 150 ms |
| `chercher_partout` without ripgrep (Node fallback) | 1.1 s |
| `trouver_fichiers` across every repository | 160 ms |
| `en_attente` across every repository | 330 ms |

`node_modules`, `.git`, `dist`, `build`, `.astro`, `venv`, `__pycache__` and about twenty other folders are never walked.

## Development

```powershell
npm run dev                     # runs the sources directly via tsx
npm run build                   # compiles TypeScript to dist/
npm test                        # stdio MCP client that calls every tool and times it (needs npm run build first)
node tests/http-test.mjs        # HTTP mode: 404 without token, listTools and a real call, refusal without token
node tests/suivi-agents.mjs [minutes] [filter] [detail]   # calls only suivi_agents on the real logs
node tests/verif-accents.mjs    # checks accents and UTF-8 encoding
```

`tests/client-test.mjs` starts the compiled server, lists the tools and exercises each one with real parameters against this repository itself, including an error case (unknown project). It is the quickest way to check a change.

`tests/verif-accents.mjs` prints the full descriptions as a model receives them, counts accented characters, checks the code points of the generated markdown and verifies that source files are UTF-8 without BOM.

## Code layout

```
src/
  index.ts            entry point, transport choice (stdio or --http)
  serveur.ts          MCP server creation and tool registration
  http.ts             token-protected HTTP transport for a remote connector
  config.ts           configuration, environment variables, secret file patterns
  core/
    fichiers.ts       error-tolerant traversal and reads, home-made glob
    depots.ts         root scanning, cache, project lookup by name
    favoris.ts        reading Project Manager favorites and tags
    stack.ts          tech stack and family detection
    cerveau.ts        locating and reading context documents
    git.ts            read-only git status
    recherche.ts      cross-repository search, ripgrep with Node fallback
    usage.ts          reading and aggregating token exports, cost exports and invoices
    agents.ts         Codex, Claude Code and Vibe logs (tail only), live processes
    etat.ts           reading and parsing ETAT.md files
  outils/             MCP tool definitions
  utils/reponse.ts    response formatting and crash guard
tests/                MCP test client, suivi_agents probe, accent check
```

## License

MIT, see [LICENSE](LICENSE).

Author: François Menguy, [fmenguy.fr](https://fmenguy.fr).
