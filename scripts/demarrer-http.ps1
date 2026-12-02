# Lance Pilotage en mode HTTP pour un connecteur distant (claude.ai).
#
# Le jeton secret est créé au premier lancement dans
# $env:USERPROFILE\.pilotage\jeton.txt, hors du dépôt. Le journal est écrit
# dans $env:USERPROFILE\.pilotage\http.log (remis à zéro à chaque lancement).
# Rien ne le lance au démarrage de Windows : c'est voulu, on le lance à la main.
#
# Les variables PILOTAGE_* déjà définies dans l'environnement sont respectées.
# Sinon, les valeurs ci-dessous s'appliquent.

$ErrorActionPreference = 'Stop'

$dossier = Join-Path $env:USERPROFILE '.pilotage'
$fichierJeton = Join-Path $dossier 'jeton.txt'
$journal = Join-Path $dossier 'http.log'
New-Item -ItemType Directory -Force $dossier | Out-Null

if (-not (Test-Path $fichierJeton)) {
    $octets = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($octets)
    $jeton = -join ($octets | ForEach-Object { $_.ToString('x2') })
    Set-Content -Path $fichierJeton -Value $jeton -Encoding ascii -NoNewline
}

$env:PILOTAGE_JETON = (Get-Content $fichierJeton -Raw).Trim()
if (-not $env:PILOTAGE_HTTP_PORT) { $env:PILOTAGE_HTTP_PORT = '8787' }
if (-not $env:PILOTAGE_RACINES) { $env:PILOTAGE_RACINES = "D:/git;$env:USERPROFILE/Documents/BLOG/Histoires" }
if (-not $env:PILOTAGE_DOSSIER_USAGE) { $env:PILOTAGE_DOSSIER_USAGE = 'D:/git/Pilotage/usage' }

$pointEntree = Join-Path (Split-Path $PSScriptRoot -Parent) 'dist\index.js'

# Start-Process plutôt que `& node ... 2>>` : sous PowerShell 5.1, la moindre
# ligne sur stderr deviendrait une erreur fatale avec ErrorActionPreference Stop.
$p = Start-Process -FilePath 'node' -ArgumentList "`"$pointEntree`"", '--http' `
    -RedirectStandardError $journal -NoNewWindow -PassThru -Wait
exit $p.ExitCode
