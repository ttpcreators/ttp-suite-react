#!/usr/bin/env node
// Les fiches mémoire d'Alfred (demande de Marc, 1er janvier 2027 : « crée bien des fiches mémoire, comme ça on
// est sûr de rien perdre », « pour pas qu'il soit lourd et bête »). Le carnet (etat/memoire.md) garde le
// général ; chaque sujet qui dure a sa fiche : une marque (etat/marques/), une personne (etat/whatsapp/,
// etat/createurs/), tout le reste (etat/cartes/). Quand Marc parle d'un sujet, le programme donne sa fiche à
// Alfred avec le message (alfred.sh) : il ne cherche pas, et ne lit pas les autres. Lecture seule : Alfred
// écrit ses fiches avec Write et Edit, et sauvegarde.mjs les garde.
//   node cartes.mjs                  toutes, une ligne chacune, la plus récente en haut
//   node cartes.mjs "<nom>"          une fiche entière
//   node cartes.mjs cherche <mots>   où ces mots sont écrits, dans toute la mémoire
//   node cartes.mjs pour <fichier>   les fiches des sujets cités dans un message de Marc
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { sansAppels } from "./conversation.mjs";

export const DOSSIERS = ["cartes", "marques", "createurs", "whatsapp"];
const PERSONNES = ["createurs", "whatsapp"];
const MAX = 4, PAR_FICHE = 3500, EN_TOUT = 9000;

export const simple = (t) => String(t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Toutes les fiches : { nom (etat/marques/nova.md), dossier, contenu, modifie }, la plus récente en haut. */
export function lireCartes(ici) {
  return DOSSIERS.flatMap((d) => {
    const dossier = join(ici, "etat", d);
    return existsSync(dossier) ? readdirSync(dossier).filter((f) => f.endsWith(".md") && !f.startsWith(".")).map((f) => ({ nom: `etat/${d}/${f}`, dossier: d, contenu: readFileSync(join(dossier, f), "utf8"), modifie: statSync(join(dossier, f)).mtimeMs })) : [];
  }).filter((c) => c.contenu.trim()).sort((a, b) => b.modifie - a.modifie);
}

/** Les mots qui désignent une fiche : son nom de fichier, son titre, sa ligne « Aussi : … », et le prénom d'une personne. */
export function nomsDe(carte) {
  const base = simple(carte.nom.split("/").at(-1).replace(/\.md$/, ""));
  const tete = carte.contenu.slice(0, 600);
  const aussi = (/^\s*aussi\s*:\s*(.+)$/im.exec(tete)?.[1] ?? "").split(",").map(simple);
  return [...new Set([base, simple(/^#\s+(.+)$/m.exec(tete)?.[1]), ...aussi, ...(PERSONNES.includes(carte.dossier) ? [base.split(" ")[0]] : [])])].filter((n) => n.length >= 3);
}

/** Les fiches des sujets cités dans un texte, le plus cité d'abord. Un nom se lit en entier : « nova » n'est pas dans « innovation ». */
export function cartesPour(texte, cartes, max = MAX) {
  const t = ` ${simple(texte)} `;
  return cartes
    .map((c) => ({ c, n: Math.max(0, ...nomsDe(c).map((nom) => (t.split(` ${nom} `).length - 1) * (1 + nom.length / 100))) }))
    .filter((x) => x.n > 0).sort((a, b) => b.n - a.n || b.c.modifie - a.c.modifie).slice(0, max).map((x) => x.c);
}

const jour = (ms) => new Date(ms).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "short" });
/** Le bloc donné à Alfred : chaque fiche, coupée si elle est longue, avec où lire la suite. */
export function bloc(cartes) {
  let reste = EN_TOUT;
  const sortie = [];
  for (const c of cartes) {
    const place = Math.min(PAR_FICHE, reste);
    if (place < 300) break;
    const texte = c.contenu.trim();
    sortie.push(`--- ${c.nom}, du ${jour(c.modifie)} ---\n${texte.length > place ? `${texte.slice(0, place)}\n(la suite : Read ${c.nom})` : texte}`);
    reste -= Math.min(texte.length, place);
  }
  return sortie.join("\n\n");
}
/** La première ligne qui dit quelque chose, pour la liste. */
const resume = (c) => c.contenu.split("\n").map((l) => l.replace(/^[#\-•\s]+/, "").trim()).filter((l) => l && !/^aussi\s*:/i.test(l)).at(c.contenu.trimStart().startsWith("#") ? 1 : 0)?.slice(0, 110) ?? "";

function main() {
  const ici = dirname(fileURLToPath(import.meta.url));
  const [mode, ...reste] = process.argv.slice(2);
  const cartes = lireCartes(ici);
  if (!mode) return console.log(cartes.length ? cartes.map((c) => `- ${c.nom} (${jour(c.modifie)}) : ${resume(c)}`).join("\n") : "Aucune fiche pour l'instant.");
  if (mode === "pour") {
    const lire = (f) => (existsSync(join(ici, f)) ? readFileSync(join(ici, f), "utf8") : "");
    // Un message court qui suit (« et lui, il a répondu ? ») : le sujet est dans les derniers échanges.
    const trouvees = cartesPour(lire(reste[0] ?? ""), cartes);
    return process.stdout.write(bloc(trouvees.length ? trouvees : cartesPour(lire("etat/conversation.md").split("\n").slice(-14).join("\n"), cartes, 2)));
  }
  if (mode === "cherche") {
    const mots = simple(reste.join(" ")).split(" ").filter(Boolean);
    if (!mots.length) return console.log("Donne un ou plusieurs mots.");
    const textes = [...cartes, ...["etat/memoire.md", "etat/suivi.md", "etat/conversation.md"].filter((f) => existsSync(join(ici, f))).map((nom) => ({ nom, contenu: readFileSync(join(ici, nom), "utf8") }))]
      .map((c) => (c.nom === "etat/conversation.md" ? { ...c, contenu: sansAppels(c.contenu) } : c)); // un appel se cherche avec lire_appels
    const lignes = textes.flatMap((c) => c.contenu.split("\n").filter((l) => l.trim() && mots.every((m) => simple(`${c.nom} ${l}`).includes(m))).map((l) => `- ${c.nom} : ${l.trim().slice(0, 300)}`));
    return console.log(lignes.length ? [...lignes.slice(0, 40), ...(lignes.length > 40 ? [`(${lignes.length - 40} autres lignes, ajoute un mot)`] : [])].join("\n") : "Rien dans ta mémoire d'ici. Plus vieux que deux mois : lire_sauvegarde, avec cherche.");
  }
  const nom = simple([mode, ...reste].join(" "));
  const c = cartes.find((x) => nomsDe(x).includes(nom)) ?? cartesPour(nom, cartes, 1)[0] ?? cartes.find((x) => simple(x.nom).includes(nom));
  console.log(c ? `${c.nom}, du ${jour(c.modifie)}\n\n${c.contenu.trim()}` : `Pas de fiche « ${[mode, ...reste].join(" ")} ». node cartes.mjs donne la liste ; node cartes.mjs cherche <mot> cherche partout.`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
