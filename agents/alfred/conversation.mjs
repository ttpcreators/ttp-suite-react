#!/usr/bin/env node
// Ce qui touche à un appel dans la conversation (2 janvier 2027). Ce qui se dit dans un appel se lit dans la page
// Appels, par Marc et Gianni seulement, et un appel supprimé ne reste nulle part. Or etat/conversation.md est relue
// à chaque réponse, demandes écrites dans l'app comprises (d'autres en lisent la réponse), et elle est sauvegardée.
// Un message qui raconte un appel y porte donc « (appel) » : Marc et Alfred gardent le fil, et il ne sort pas de ce Mac.
//   node conversation.mjs fin                       ses 60 dernières lignes, sans ce qui touche à un appel
//   node conversation.mjs marquer <sortie> <recu>   (alfred.sh) la marque sur les messages où Marc raconte un appel
import { existsSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TETE = /^\s*### [^\n]*· (?:Marc|Alfred)/, TETE_APPEL = /^\s*### [^\n]*· (?:Marc|Alfred) \(appel\)(?=[ \t]*(?:\n|$))/;
const blocs = (fil) => String(fil ?? "").split(/\n(?=### [^\n]*· (?:Marc|Alfred))/);

/**
 * La conversation sans ce qui touche à un appel. Le tout début, quand son en-tête est parti à l'archive avec les
 * premières lignes, saute aussi : il peut être la fin d'un de ces messages.
 */
export const sansAppels = (fil) => blocs(fil).map((b, i) => {
  const appel = TETE_APPEL.exec(b);
  return appel ? `${appel[0]}\n(à propos d'un appel : page Appels de l'app)\n` : i === 0 && !TETE.test(b) ? "" : b;
}).join("\n");

/** Les messages de Marc de ce passage (etat/recu.txt), marqués : il y raconte un appel. Un simple « ok », non. */
export function marquerMarc(fil, recu) {
  const textes = String(recu ?? "").split(/\n(?=\[[^\]\n]{6,40}\] )/).map((l) => l.replace(/^\[[^\]\n]*\] (?:\(message n° \d+\) )?/, "").trim()).filter((t) => t.length >= 15);
  const tous = blocs(fil);
  return tous.map((b, i) => {
    const m = i >= tous.length - 40 && /^(\s*### [^\n]*· Marc)\n([\s\S]*)$/.exec(b);
    return m && textes.some((t) => m[2].trim().startsWith(t)) ? `${m[1]} (appel)\n${m[2]}` : b;
  }).join("\n");
}

const LIT = /^mcp__[\w-]+__(?:lire_appels|lire_texte_appel|personne_appel)$/;
const RANGE = /^mcp__[\w-]+__(?:noter_visio|deposer_appel)$/;
/**
 * Ce passage a-t-il lu un appel (`lu`), ou rangé ce que Marc en raconte (`raconte`) ? D'après la sortie de Claude
 * (stream-json), écrite au fil du passage. Une recherche qui n'a rien trouvé ne compte pas.
 */
export function appelsDuPassage(sortie) {
  const cherches = new Set();
  const r = { lu: false, raconte: false };
  for (const ligne of String(sortie ?? "").split("\n")) {
    if (!/"tool_(?:use|result)"/.test(ligne)) continue;
    let o;
    try {
      o = JSON.parse(ligne);
    } catch {
      continue; // la ligne s'écrit encore
    }
    for (const c of Array.isArray(o?.message?.content) ? o.message.content : []) {
      const nom = String(c?.name ?? ""), commande = nom === "Bash" ? String(c.input?.command ?? "") : "", fichier = nom === "Read" ? String(c.input?.file_path ?? "") : "";
      if (c?.type === "tool_use") {
        if (RANGE.test(nom) || /duo\.mjs debrief/.test(commande)) r.raconte = true;
        if (LIT.test(nom) || /duo\.mjs (?:lire|avec)/.test(commande) || /etat\/appels?\/|\/appel\.txt$/.test(fichier)) cherches.add(c.id);
      } else if (c?.type === "tool_result" && cherches.has(c.tool_use_id) && !c.is_error) {
        const t = typeof c.content === "string" ? c.content : (Array.isArray(c.content) ? c.content : []).map((x) => x?.text ?? "").join("");
        if (t.trim() && !/^Aucun appel/.test(t.trim())) r.lu = true;
      }
    }
  }
  return r;
}

/** Une demande écrite dans l'app, ou dictée à Siri : même règle que `appels_fermes` dans alfred.sh. */
export const demandeDeLApp = (recu) => /^\[[^\]\n]*\] (?:\(message n° \d+\) )?\(demande (?:écrite dans l'app|dictée à Siri)/m.test(String(recu ?? ""));
/** Ce qu'Alfred dit à Marc dans ce passage raconte-t-il un appel ? Jamais pour une demande de l'app : ils y sont fermés, et sa réponse y revient. */
export function surUnAppel(sortie, recu) {
  if (demandeDeLApp(recu)) return false;
  const { lu, raconte } = appelsDuPassage(sortie);
  return lu || raconte;
}

/** L'écoute écrit dans la conversation au même moment : si elle a grandi entre temps, on recommence. */
function changer(chemin, f) {
  for (let i = 0; i < 5 && existsSync(chemin); i++) {
    const avant = readFileSync(chemin), apres = f(avant.toString("utf8"));
    if (apres === avant.toString("utf8")) return;
    writeFileSync(`${chemin}.tmp`, apres);
    if (statSync(chemin).size === avant.length) return renameSync(`${chemin}.tmp`, chemin);
  }
}

/** Marc a supprimé un appel : ce qui en restait dans la conversation et ses archives s'efface (les autres appels avec). */
export function oublierAppels(here) {
  changer(join(here, "etat/conversation.md"), sansAppels);
  const archives = join(here, "archives");
  for (const n of existsSync(archives) ? readdirSync(archives) : []) if (/^conversation-\d{4}-\d{2}\.md$/.test(n)) changer(join(archives, n), sansAppels);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ici = dirname(fileURLToPath(import.meta.url)), fil = join(ici, "etat/conversation.md");
  const lire = (f) => (f && existsSync(join(ici, f)) ? readFileSync(join(ici, f), "utf8") : "");
  const [mode, sortie, recu] = process.argv.slice(2);
  if (mode === "fin") process.stdout.write(sansAppels(lire("etat/conversation.md")).split("\n").slice(-60).join("\n"));
  else if (mode === "marquer") {
    const { lu, raconte } = appelsDuPassage(lire(sortie));
    if (raconte) changer(fil, (t) => marquerMarc(t, lire(recu)));
    // alfred.sh efface alors la sortie du passage : elle contient leurs mots.
    if (lu || raconte) console.log("appel");
  } else console.log("Usage : node conversation.mjs fin | marquer <sortie> <recu>");
}
