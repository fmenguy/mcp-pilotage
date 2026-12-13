# Lance Pilotage en mode HTTP pour un connecteur distant (claude.ai).
#
# Le jeton secret est créé au premier lancement dans
# $env:USERPROFILE\.pilotage\jeton.txt, hors du dépôt. Le journal est écrit
# dans $env:USERPROFILE\.pilotage\http.log (remis à zéro à chaque lancement).
# Pour le lancer à chaque ouverture de session : scripts/installer-demarrage.ps1.
#
# Port par défaut 8795, pas 8787 : 8787 est celui de `wrangler dev`, et si une
# autre appli l'occupait, Funnel l'exposerait sur Internet à la place de Pilotage.
# Si le port est déjà pris, le script note le processus fautif dans
# http-relances.log et sort avec le code 2 au lieu de lancer node. Sinon il
# lance node et le relance chaque fois qu'il s'arrête (voir plus bas).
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
$journalRelances = Join-Path $dossier 'http-relances.log'
$pointEntree = Join-Path (Split-Path $PSScriptRoot -Parent) 'dist\index.js'

function Noter([string]$texte) {
    Add-Content -Path $journalRelances -Value "$(Get-Date -Format s) $texte" -Encoding UTF8
}

function Get-Occupants {
    $ids = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique)
    $ids | ForEach-Object {
        $proc = Get-Process -Id $_ -ErrorAction SilentlyContinue
        if ($proc) { "$($proc.ProcessName) (PID $_)" } else { "PID $_" }
    }
}

# Un node Pilotage resté seul (son script de relance a été arrêté) est repris
# sous surveillance : on attend sa fin, puis la boucle normale le relance.
$orphelins = @(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue |
    Select-Object -ExpandProperty OwningProcess -Unique | Where-Object {
        $ligne = (Get-CimInstance Win32_Process -Filter "ProcessId=$_" -ErrorAction SilentlyContinue).CommandLine
        $ligne -and $ligne.Contains($pointEntree) -and $ligne.Contains('--http')
    })
if ($orphelins.Count -gt 0) {
    Noter "node Pilotage déjà lancé (PID $($orphelins -join ', ')) : repris sous surveillance."
    foreach ($id in $orphelins) { Wait-Process -Id $id -ErrorAction SilentlyContinue }
    Noter "node repris arrêté, relance dans 5 s."
    Start-Sleep -Seconds 5
}

$occupants = @(Get-Occupants)
if ($occupants.Count -gt 0) {
    $message = "port $port déjà occupé par $($occupants -join ', ') : Pilotage ne démarre pas."
    Noter $message
    Write-Host $message
    exit 2
}

# Relance automatique : si node s'arrête, quel que soit son code de sortie, il
# est relancé. Le délai double à chaque arrêt rapproché (moins de 5 minutes de
# marche), de 5 secondes à 5 minutes, et revient à 5 secondes après une longue
# marche. Le journal d'erreurs du lancement précédent est gardé dans http.log.1.
#
# node a sa propre console cachée (-WindowStyle Hidden, pas -NoNewWindow) : un
# signal d'arrêt reçu par la console de ce script ne l'emporte pas avec lui. Si
# ce script meurt quand même, le déclencheur de surveillance de la tâche
# planifiée (installer-demarrage.ps1) le relance quelques minutes plus tard.
$delai = 5
while ($true) {
    if (Test-Path $journal) { Copy-Item $journal "$journal.1" -Force }
    $debut = Get-Date
    # Start-Process plutôt que `& node ... 2>>` : sous PowerShell 5.1, la moindre
    # ligne sur stderr deviendrait une erreur fatale avec ErrorActionPreference Stop.
    $p = Start-Process -FilePath 'node' -ArgumentList "`"$pointEntree`"", '--http' `
        -RedirectStandardError $journal -WindowStyle Hidden -PassThru
    $null = $p.Handle  # sans cette lecture, ExitCode reste vide sous PowerShell 5.1
    Noter "node démarré (PID $($p.Id))."
    $p.WaitForExit()
    $duree = [int]((Get-Date) - $debut).TotalSeconds
    $code = $p.ExitCode
    $hex = if ($null -ne $code) { '0x{0:X8}' -f $code } else { 'inconnu' }

    $delai = if ($duree -ge 300) { 5 } else { [math]::Min($delai * 2, 300) }
    Noter "node arrêté après $duree s (code $hex), relance dans $delai s."
    Start-Sleep -Seconds $delai

    # Si une autre appli a pris le port pendant l'arrêt, on attend qu'il se libère
    # plutôt que de lancer un node qui échouerait.
    while (@(Get-Occupants).Count -gt 0) {
        Noter "port $port occupé par $((Get-Occupants) -join ', '), nouvel essai dans 60 s."
        Start-Sleep -Seconds 60
    }
}
