# Lance Pilotage en mode HTTP pour un connecteur distant (claude.ai).
#
# Le jeton secret est créé au premier lancement dans
# $env:USERPROFILE\.pilotage\jeton.txt, hors du dépôt. Le journal est écrit
# dans $env:USERPROFILE\.pilotage\http.log (remis à zéro à chaque lancement).
# Pour le lancer à chaque ouverture de session : scripts/installer-demarrage.ps1.
#
# Port par défaut 8795, pas 8787 : 8787 est celui de `wrangler dev`, et si une
# autre appli l'occupait, Funnel l'exposerait sur Internet à la place de Pilotage.
# Si le port est déjà pris, le script note le processus fautif dans le journal
# et sort avec le code 2 au lieu de lancer node.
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
if (-not $env:PILOTAGE_HTTP_PORT) { $env:PILOTAGE_HTTP_PORT = '8795' }
if (-not $env:PILOTAGE_RACINES) { $env:PILOTAGE_RACINES = "D:/git;$env:USERPROFILE/Documents/BLOG/Histoires" }
if (-not $env:PILOTAGE_DOSSIER_USAGE) { $env:PILOTAGE_DOSSIER_USAGE = 'D:/git/Pilotage/usage' }

$port = [int]$env:PILOTAGE_HTTP_PORT
$occupants = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique)
if ($occupants.Count -gt 0) {
    $details = $occupants | ForEach-Object {
        $proc = Get-Process -Id $_ -ErrorAction SilentlyContinue
        if ($proc) { "$($proc.ProcessName) (PID $_)" } else { "PID $_" }
    }
    $message = "$(Get-Date -Format s) port $port déjà occupé par $($details -join ', ') : Pilotage ne démarre pas."
    Set-Content -Path $journal -Value $message -Encoding UTF8
    Write-Host $message
    exit 2
}

$pointEntree = Join-Path (Split-Path $PSScriptRoot -Parent) 'dist\index.js'

# Start-Process plutôt que `& node ... 2>>` : sous PowerShell 5.1, la moindre
# ligne sur stderr deviendrait une erreur fatale avec ErrorActionPreference Stop.
$p = Start-Process -FilePath 'node' -ArgumentList "`"$pointEntree`"", '--http' `
    -RedirectStandardError $journal -NoNewWindow -PassThru -Wait
exit $p.ExitCode
