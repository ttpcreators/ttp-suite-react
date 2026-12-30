#!/bin/bash
# Range la clé d'envoi des notifications iPhone (fichier .p8 d'Apple) dans les secrets Supabase.
# À lancer par Marc : bash scripts/cle-notifs-iphone.sh [fichier.p8] [identifiant de l'app]
# La clé n'est jamais affichée, ni copiée dans le dépôt. Voir docs/app-iphone.md.
set -euo pipefail
PROJET=zizvggziggswhrbuyhuo
CLE="${1:-$(ls -t "$HOME"/Downloads/AuthKey_*.p8 2>/dev/null | head -1 || true)}"
SUJET="${2:-pro.ttpcreators.suite.test}"
[ -f "$CLE" ] || { echo "Clé introuvable : télécharge d'abord le fichier AuthKey_….p8 chez Apple."; exit 1; }
ID="$(basename "$CLE" .p8 | sed 's/^AuthKey_//; s/ .*//')"
[[ "$ID" =~ ^[A-Z0-9]{10}$ ]] || { echo "Nom de fichier inattendu : garde celui donné par Apple (AuthKey_XXXXXXXXXX.p8)."; exit 1; }
openssl pkey -in "$CLE" -noout 2>/dev/null || { echo "Ce fichier n'est pas une clé Apple valide."; exit 1; }
EQUIPE="${APPLE_TEAM_ID:-$(defaults read com.apple.dt.Xcode | sed -nE 's/.*teamID = "?([A-Z0-9]{10})"?;.*/\1/p' | sort -u)}"
[[ "$EQUIPE" =~ ^[A-Z0-9]{10}$ ]] || { echo "Équipe Apple introuvable ou multiple : précise APPLE_TEAM_ID=…"; exit 1; }
umask 077
TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT
{
  echo "APNS_KEY_ID=$ID"
  echo "APNS_TEAM_ID=$EQUIPE"
  echo "APNS_TOPIC=$SUJET"
  echo "APNS_PRIVATE_KEY=\"$(awk '{printf "%s\\n", $0}' "$CLE")\""
} > "$TMP"
supabase secrets set --env-file "$TMP" --project-ref "$PROJET" > /dev/null
echo "Clé rangée dans Supabase pour $SUJET. Garde le fichier .p8 dans un endroit sûr (Apple ne le redonne pas)."
