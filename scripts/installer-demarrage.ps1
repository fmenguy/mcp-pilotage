# Enregistre (ou retire avec -Desinstaller) la tâche planifiée Windows qui
# lance demarrer-http.ps1 à chaque ouverture de session de l'utilisateur
# courant, sans fenêtre visible.
#
#   powershell -ExecutionPolicy Bypass -File scripts/installer-demarrage.ps1
#   powershell -ExecutionPolicy Bypass -File scripts/installer-demarrage.ps1 -Desinstaller
#
# Tâche de l'utilisateur, niveau limité : aucun droit administrateur requis.
# Pas de limite de durée, trois redémarrages à une minute d'intervalle en cas
# d'échec, jamais de seconde instance si une tourne déjà.
#
# Après l'enregistrement, la tâche est démarrée tout de suite seulement si le
# port est libre. Sinon (un serveur lancé à la main tourne peut-être), rien
# n'est arrêté : la tâche prendra le relais à la prochaine ouverture de session.

param(
    [switch]$Desinstaller
)

$ErrorActionPreference = 'Stop'

$nomTache = 'Pilotage serveur HTTP'
$utilisateur = "$env:USERDOMAIN\$env:USERNAME"

if ($Desinstaller) {
    if (Get-ScheduledTask -TaskName $nomTache -ErrorAction SilentlyContinue) {
        Unregister-ScheduledTask -TaskName $nomTache -Confirm:$false
        Write-Host "Tâche « $nomTache » supprimée. Un serveur déjà lancé continue de tourner."
    } else {
        Write-Host "Aucune tâche « $nomTache » à supprimer."
    }
    exit 0
}

$racine = Split-Path $PSScriptRoot -Parent
$lanceur = Join-Path $PSScriptRoot 'demarrer-http.ps1'
if (-not (Test-Path (Join-Path $racine 'dist\index.js'))) {
    Write-Host "dist\index.js introuvable : lancer d'abord npm run build."
    exit 1
}

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$lanceur`"" `
    -WorkingDirectory $racine
$declencheur = New-ScheduledTaskTrigger -AtLogOn -User $utilisateur
$principal = New-ScheduledTaskPrincipal -UserId $utilisateur -LogonType Interactive -RunLevel Limited
$reglages = New-ScheduledTaskSettingsSet `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $nomTache -Action $action -Trigger $declencheur `
    -Principal $principal -Settings $reglages -Force `
    -Description 'Serveur MCP Pilotage en mode HTTP pour le connecteur claude.ai (scripts/demarrer-http.ps1).' |
    Out-Null
Write-Host "Tâche « $nomTache » enregistrée (ouverture de session de $utilisateur)."

$port = if ($env:PILOTAGE_HTTP_PORT) { [int]$env:PILOTAGE_HTTP_PORT } else { 8795 }
$occupe = Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue
if ($occupe) {
    Write-Host "Port $port déjà occupé : la tâche n'est pas démarrée maintenant, elle prendra le relais à la prochaine ouverture de session."
} else {
    Start-ScheduledTask -TaskName $nomTache
    Write-Host "Port $port libre : tâche démarrée."
}
