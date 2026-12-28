#!/bin/zsh
# Installe une voix clonée pour les audios d'Alfred, sur l'iMac (choix de Marc, 28 décembre 2026).
# Lancé une fois par Marc, avec le dossier qui contient sa voix : voix.wav (l'extrait) et voix.txt
# (ses mots exacts). L'extrait ne va jamais sur GitHub.
#
#   ./installer-voix.sh <dossier de l'extrait> [nom]   (nom : marc par défaut)
#
# Fait : le moteur OmniVoice (environ 2 Go) et son modèle (environ 3 Go) dans ~/Library/Application
# Support/Alfred voix, la ligne ALFRED_VOIX=<nom> dans config.env, puis un audio d'essai sur Telegram.
# Relançable. Pour revenir à la voix du Mac : ALFRED_VOIX=Thomas dans config.env.
# Licence : le code d'OmniVoice est libre (Apache 2.0), son modèle est réservé à un usage non commercial
# (CC-BY-NC). Voix gardée pour les audios que Marc écoute, jamais pour un contenu publié ou vendu.
set -e
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$HOME/.local/bin"
ICI=${0:A:h}
DEST="${ALFRED_DEST:-$HOME/Code/TTPAlfred}"
VOIX="${ALFRED_VOIX_DOSSIER:-$HOME/Library/Application Support/Alfred voix}"
SRC="$1"
NOM="${2:-marc}"
MODELE="k2-fsa/OmniVoice"
VERSION="c5fdb5ccb189668d56333f77ba2629f4cd7535f4"
stop() { echo "Arrêt : $1" >&2; exit 1; }

[[ "$NOM" =~ '^[a-z][a-z0-9-]*$' ]] || stop "le nom de la voix s'écrit en minuscules, sans espace."
[[ -s "$SRC/voix.wav" && -s "$SRC/voix.txt" ]] || stop "il manque voix.wav ou voix.txt dans le dossier donné."
[[ -f "$DEST/config.env" ]] || stop "Alfred n'est pas installé sur ce Mac."
grep -q 'voix-test' "$DEST/telegram.mjs" || stop "Alfred n'est pas à jour. Envoie-lui /maj sur Telegram, puis relance."
[[ "$(uname -m)" == arm64 ]] || stop "il faut un Mac avec une puce Apple (M1 ou plus). Celui-ci garde la voix du Mac."
(( $(sysctl -n hw.memsize) >= 8000000000 )) || stop "il faut au moins 8 Go de mémoire."
mkdir -p "$VOIX"
if [[ ! -s "$VOIX/modele/model.safetensors" ]]; then
  (( $(df -k "$VOIX" | tail -1 | awk '{print $4}') > 9000000 )) || stop "il faut au moins 9 Go libres sur le disque."
fi
for outil in ffmpeg whisper-cli node; do command -v $outil >/dev/null || stop "$outil manque sur ce Mac."; done

py=""
for c in python3.12 python3.11 python3.13 python3.10; do
  command -v $c >/dev/null && { py=$(command -v $c); break; }
done
if [[ -z "$py" ]]; then
  command -v brew >/dev/null || stop "il faut Python 3.12 (brew install python@3.12)."
  echo "1/4 Python 3.12…"
  brew install python@3.12
  py="$(brew --prefix python@3.12)/bin/python3.12"
fi
echo "2/4 Le moteur (quelques minutes)…"
[[ -x "$VOIX/moteur/bin/python" ]] || "$py" -m venv "$VOIX/moteur"
"$VOIX/moteur/bin/python" -m pip install -q --disable-pip-version-check "omnivoice==0.2.1" "torch==2.8.0" "torchaudio==2.8.0" "transformers==5.15.1"
echo "3/4 Le modèle (3 Go)…"
HF_HUB_DISABLE_TELEMETRY=1 "$VOIX/moteur/bin/python" - "$MODELE" "$VERSION" "$VOIX/modele" <<'PY'
import sys
from huggingface_hub import snapshot_download
snapshot_download(sys.argv[1], revision=sys.argv[2], local_dir=sys.argv[3])
PY
cp "$SRC/voix.wav" "$VOIX/$NOM.wav"
cp "$SRC/voix.txt" "$VOIX/$NOM.txt"
chmod 700 "$VOIX"

echo "4/4 L'essai (une minute environ)…"
cd "$DEST"
ALFRED_VOIX="$NOM" node telegram.mjs voix-test || stop "l'essai a raté, je n'ai pas changé la voix d'Alfred. Le détail est juste au-dessus."
# Le réglage, une fois l'essai réussi : une seule ligne ALFRED_VOIX, le reste du fichier intact.
/usr/bin/python3 - "$DEST/config.env" "$NOM" <<'PY'
import os, sys
p, nom = sys.argv[1:3]
lignes = [l for l in open(p, encoding="utf-8").read().splitlines() if not l.replace(" ", "").startswith("ALFRED_VOIX=")]
tmp = p + ".neuf"
fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
with os.fdopen(fd, "w", encoding="utf-8") as f:
    f.write("\n".join(lignes + [f"ALFRED_VOIX={nom}"]) + "\n")
os.replace(tmp, p)
PY
echo "C'est bon : Alfred parle avec la voix « $NOM ». L'audio d'essai est sur Telegram."
