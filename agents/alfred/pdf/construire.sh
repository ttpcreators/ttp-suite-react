#!/bin/zsh
# Fabrique le moteur PDF d'Alfred (Pdf.swift) sur l'iMac, au premier usage puis seulement si le code change.
# Rien à télécharger : PDFKit et le compilateur sont ceux du Mac.
#   ./construire.sh <dossier où le poser>
set -e
SRC=${0:A:h}
mkdir -p "$1"
DEST=${1:A}
empreinte=$(shasum -a 256 < "$SRC/Pdf.swift" | cut -d' ' -f1)
[[ -x "$DEST/alfred-pdf" && "$(cat "$DEST/empreinte" 2>/dev/null)" == "$empreinte" ]] && exit 0
command -v swiftc >/dev/null || { echo "swiftc manque : xcode-select --install" >&2; exit 1; }
tmp=$(mktemp -d "$DEST/.fabrique-XXXXXX")
trap 'rm -rf "$tmp"' EXIT
swiftc -O -swift-version 5 "$SRC/Pdf.swift" -o "$tmp/alfred-pdf"
mv -f "$tmp/alfred-pdf" "$DEST/alfred-pdf"
print -r -- "$empreinte" > "$DEST/empreinte"
