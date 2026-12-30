/**
 * Une photo pour l'app ou un media kit (demande de Marc, 27 décembre 2026 : « que si je lui demande
 * de mettre une photo sur un media kit il le fasse correctement »). Avant l'envoi, ici sur l'iMac :
 * - l'emplacement est compris en français (« couverture », « contact ») ; un mot inconnu est refusé ;
 * - une photo d'iPhone (HEIC) devient un JPEG, sinon elle reste invisible dans Chrome ;
 * - elle est remise droite, réduite à 2 400 px, et ses données cachées (lieu, appareil) sont retirées :
 *   la page est publique ;
 * - un aperçu du cadrage est préparé, tel que la page le montrera.
 * `sips` est fourni avec macOS. Les règles sont pures et testées (tests/photo.test.ts).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const net = (s) => String(s ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Les emplacements d'un media kit, et les mots de Marc pour les dire. */
const PLACES = [
  ["hero", "la couverture", /^(hero|couverture|cover|principale?|photo principale|grande photo|la grande|portrait principal|haut|en haut)$/],
  ["contact", "la photo du bas (contact)", /^(contact|secondaire|photo secondaire|portrait secondaire|bas|en bas|fin|deuxieme|seconde)$/],
  ["instagram", "la capture du profil Instagram", /^(instagram|insta|ig|profil instagram|profil insta)$/],
  ["tiktok", "la capture du profil TikTok", /^(tiktok|tik tok|tt|profil tiktok)$/],
  ["youtube", "la capture du profil YouTube", /^(youtube|yt|profil youtube)$/],
];
export const EMPLACEMENTS = "couverture, contact, instagram, tiktok, youtube, capture-1 à capture-6";
export function placePhoto(mot) {
  const m = net(mot);
  const c = /^capture ?([1-6])$/.exec(m);
  if (c) return { cle: `capture-${c[1]}`, nom: `la capture de stats n° ${c[1]}` };
  const p = PLACES.find(([, , re]) => re.test(m));
  return p ? { cle: p[0], nom: p[1] } : null;
}

/** « mediakit:Léa:couverture » → « mediakit:Léa:hero » ; { erreur } si l'emplacement n'existe pas. */
export function ciblePhoto(brut) {
  const c = String(brut ?? "").trim();
  if (!c) return { cible: "", cle: null, nom: "" };
  const [genre, qui, ...reste] = c.split(":").map((x) => x.trim());
  if (genre === "createur" && qui && !reste.length) return { cible: c, cle: "profil", nom: "la photo de profil" };
  if (genre !== "mediakit" || !qui) return { erreur: "Cible illisible : createur:<prénom ou id> ou mediakit:<prénom ou id>:<emplacement>." };
  const p = placePhoto(reste.join(" "));
  return p ? { cible: `mediakit:${qui}:${p.cle}`, ...p } : { erreur: `Emplacement « ${reste.join(":")} » inconnu : ${EMPLACEMENTS}. Demande à Marc en une ligne où il la veut.` };
}

/** Ce qui rendrait la photo laide à cet endroit, en une phrase ; null : elle convient. */
export function avisPhoto({ largeur, hauteur }, cle) {
  if (cle === "hero" || cle === "contact") {
    if (largeur > hauteur) return `photo en largeur (${largeur} × ${hauteur}) : cet emplacement est vertical, les côtés seront coupés`;
    if (largeur < 800) return `photo petite (${largeur} × ${hauteur}) : elle sera floue en grand, il faut au moins 800 px de large (demande l'original, envoyé « en fichier » sur Telegram)`;
  }
  if (cle === "profil" && Math.min(largeur, hauteur) < 300) return `photo très petite (${largeur} × ${hauteur}) : elle sera floue`;
  if (/^capture-|^(instagram|tiktok|youtube)$/.test(cle ?? "") && largeur < 500) return `capture petite (${largeur} × ${hauteur}) : les chiffres seront illisibles`;
  return null;
}

/** Les morceaux d'un JPEG avant l'image : [marqueur, début, fin]. */
function* segments(b) {
  let i = 2;
  while (i + 4 <= b.length && b[i] === 0xff && b[i + 1] !== 0xda) {
    const fin = i + 2 + b.readUInt16BE(i + 2);
    yield [b[i + 1], i, fin];
    i = fin;
  }
}
/** Le sens de la photo noté par l'appareil (1 à 8 ; 1 : droite). */
export function orientationExif(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  for (const [m, d, f] of segments(b)) {
    if (m !== 0xe1 || b.toString("latin1", d + 4, d + 8) !== "Exif") continue;
    const t = b.subarray(d + 10, f);
    if (t.length < 14) return 1;
    const le = t.toString("latin1", 0, 2) === "II";
    const u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
    const ifd = le ? t.readUInt32LE(4) : t.readUInt32BE(4);
    if (ifd + 2 > t.length) return 1;
    for (let k = 0, o = ifd + 2; k < u16(ifd) && o + 12 <= t.length; k++, o += 12) if (u16(o) === 0x0112) return u16(o + 8) || 1;
  }
  return 1;
}
/** Le même JPEG sans ses données cachées (lieu, appareil, date) ; les couleurs (ICC) restent. */
export function sansExif(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return b;
  const garde = [b.subarray(0, 2)];
  let fin = 2;
  for (const [m, d, f] of segments(b)) {
    if (m !== 0xe1 && m !== 0xed) garde.push(b.subarray(d, f));
    fin = f;
  }
  return Buffer.concat([...garde, b.subarray(fin)]);
}

const sips = (...a) => execFileSync("/usr/bin/sips", a, { encoding: "utf8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] });
export function dimensions(fichier) {
  const t = sips("-g", "pixelWidth", "-g", "pixelHeight", fichier);
  return { largeur: Number(/pixelWidth: (\d+)/.exec(t)?.[1]), hauteur: Number(/pixelHeight: (\d+)/.exec(t)?.[1]) };
}

/** « etat/previews/a.png@0-62 » → { fichier, haut, bas } : la bande gardée, en % de la hauteur. */
export function lireCoupe(mot) {
  const m = /^(.+)@(\d{1,3})-(\d{1,3})$/.exec(String(mot ?? ""));
  if (!m) return { fichier: String(mot ?? ""), haut: 0, bas: 100 };
  const [haut, bas] = [Number(m[2]), Number(m[3])];
  return bas <= 100 && bas - haut >= 20 ? { fichier: m[1], haut, bas } : { erreur: `Coupe illisible « ${mot} » : <fichier>@<haut>-<bas>, en % de la hauteur, 20 au moins (« a.png@0-62 » garde le haut).` };
}

/**
 * La bande à garder, en pixels. `sips` a deux pièges (vus le 27 décembre 2026) : un départ à 0 coupe au
 * CENTRE, et une bande qui touche le bas n'est pas coupée du tout. D'où un pixel de marge de chaque côté.
 */
export function bandeSips(hauteur, haut, bas) {
  const y = Math.max(1, Math.round((hauteur * haut) / 100));
  return { y, h: Math.min(hauteur - 1, Math.round((hauteur * bas) / 100)) - y };
}

/** Le réseau d'une capture déjà en ligne, écrit dans son nom ; null : posée à la main, on ne sait pas. */
export const RESEAUX_CAPTURE = ["instagram", "tiktok", "youtube", "snapchat", "x"];
export const reseauDe = (url) => new RegExp(`-stats-(${RESEAUX_CAPTURE.join("|")})-[^/]*$`).exec(String(url ?? ""))?.[1] ?? null;

/**
 * Les captures de la page après l'envoi : celles du même réseau laissent leur place aux nouvelles, les
 * autres réseaux restent. `retire` : les numéros (1 à 6) qu'Alfred a regardés et veut enlever ; null :
 * il n'a pas encore regardé, et une capture sans réseau connu demande qu'il le fasse.
 */
export function rangerCaptures(actuelles, nouvelles, reseau, retire = null) {
  const inconnues = actuelles.map((u, i) => (reseauDe(u) ? 0 : i + 1)).filter(Boolean);
  if (inconnues.length && !retire) return { aRegarder: inconnues };
  const part = (u, i) => reseauDe(u) === reseau || (retire ?? []).includes(i + 1);
  const place = actuelles.findIndex(part);
  const garde = actuelles.map((u, i) => (part(u, i) ? null : u));
  const n = place < 0 ? actuelles.length : place;
  const liste = [...garde.slice(0, n), ...nouvelles, ...garde.slice(n)].filter(Boolean);
  if (liste.length > 6) return { erreur: `${liste.length} captures, la page en montre 6 au plus : envoie en moins, ou retire en une avec --retire.` };
  return { liste, retirees: actuelles.filter(part).length };
}

/** La photo prête à publier : { fichier, largeur, hauteur, apercu } (aperçu du cadrage 4:5, ou null). */
export function preparerPhoto(src, dossier, cle, { haut = 0, bas = 100, nom = "photo" } = {}) {
  mkdirSync(dossier, { recursive: true });
  const base = `${nom}-${Date.now()}`;
  const fichier = join(dossier, `${base}.jpg`);
  const { largeur: l0, hauteur: h0 } = dimensions(src);
  if (!l0 || !h0) throw new Error("image illisible");
  // Jamais agrandie ; une capture garde plus de finesse, pour que les chiffres restent nets.
  const captures = !["hero", "contact", "profil"].includes(cle);
  sips("-s", "format", "jpeg", "-s", "formatOptions", captures ? "94" : "88", ...(Math.max(l0, h0) > 2400 ? ["-Z", "2400"] : []), src, "--out", fichier);
  const tour = { 3: 180, 6: 90, 8: 270 }[orientationExif(readFileSync(fichier))];
  writeFileSync(fichier, sansExif(readFileSync(fichier)));
  if (tour) sips("-r", String(tour), fichier);
  if (haut > 0 || bas < 100) {
    const { largeur, hauteur } = dimensions(fichier);
    const b = bandeSips(hauteur, haut, bas);
    sips("-c", String(b.h), String(largeur), "--cropOffset", String(b.y), "0", fichier);
    // Une coupe cache souvent un revenu : pas faite exactement, rien ne part.
    const apres = dimensions(fichier);
    if (apres.hauteur !== b.h || apres.largeur !== largeur) throw new Error("coupe ratée");
  }
  const d = dimensions(fichier);
  let apercu = null;
  if (cle === "hero" || cle === "contact") {
    // Le cadre de la page : 4 sur 5, calé à 35 % du haut (kit-editorial.css du site).
    const w = Math.min(d.largeur, Math.floor(d.hauteur * 0.8));
    const h = Math.min(d.hauteur, Math.floor(d.largeur * 1.25));
    apercu = join(dossier, `${base}-cadrage.jpg`);
    sips("-c", String(h), String(w), "--cropOffset", String(Math.round((d.hauteur - h) * 0.35)), String(Math.round((d.largeur - w) / 2)), fichier, "--out", apercu);
  }
  return { fichier, ...d, apercu };
}
