#!/bin/zsh
# Fabrique « Alfred appel.app », l'oreille du copilote d'appel (appel.mjs). Refaite seulement quand le
# code change : macOS rattache les autorisations (micro, son du Mac) à cette version précise de l'app,
# une nouvelle fabrication les redemande.
#   ./construire.sh <dossier où la poser>
set -e
SRC=${0:A:h}
DEST=${1:A}
APP="$DEST/Alfred appel.app"
empreinte=$(cat "$SRC/Ecoute.swift" "$SRC/Info.plist" | shasum -a 256 | cut -d' ' -f1)
[[ -x "$APP/Contents/MacOS/alfred-appel" && "$(cat "$DEST/empreinte" 2>/dev/null)" == "$empreinte" ]] && exit 0
command -v swiftc >/dev/null || { echo "swiftc manque : xcode-select --install" >&2; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/a.app/Contents/MacOS" "$DEST"
cp "$SRC/Info.plist" "$tmp/a.app/Contents/Info.plist"
swiftc -O -swift-version 5 -target "$(uname -m)-apple-macos14.4" "$SRC/Ecoute.swift" -o "$tmp/a.app/Contents/MacOS/alfred-appel"
codesign --force --sign - "$tmp/a.app" 2>/dev/null
rm -rf "$APP"
mv "$tmp/a.app" "$APP"
print -r -- "$empreinte" > "$DEST/empreinte"
