// Le grand tri et le score d'Alfred (demande de Marc, 17 décembre 2026) : ce que Marc fait vraiment
// des messages d'Alfred, pour couper le bruit, et une ligne le vendredi pour savoir s'il progresse.
//   node tri.mjs bilan [jours]        par sorte de message : envoyés, suivis d'un geste, corrigés (défaut 14)
//   node tri.mjs score --valides 12 --corriges 3 --ecartes 2 --argent 1800 [--noter]
// Le journal (etat/tri.log) est écrit par telegram.mjs : la sorte du message et le geste, jamais le texte.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const JOUR = 86_400_000;
const GARDE = 90 * JOUR;
const propre = (t, n) => String(t ?? "").replace(/[\t\n]+/g, " ").trim().slice(0, n);

/** La sorte d'un fichier d'envoi : « 03-relance-nova.txt » → « relance ». Le premier mot seulement. */
export function sorteDe(nom) {
  const base = String(nom ?? "").replace(/^\d+[a-z]?-?/i, "").replace(/\..*$/, "");
  const speciale = /(whatsapp|epingle|carte|graphique|audio)$/.exec(base)?.[1];
  const extension = /\.(contrat|rapport|document)\.json$/.exec(String(nom ?? ""))?.[1];
  return extension ?? speciale ?? (base.split("-")[0].toLowerCase() || "message");
}

const ecrire = (here, champs) => {
  try {
    appendFileSync(join(here, "etat/tri.log"), `${champs.join("\t")}\n`);
  } catch {
    // mesurer ne doit jamais empêcher un message de partir
  }
};
export function noterEnvoi(here, { mode, nom, id, boutons = false, mots = 0, quand = new Date() }) {
  ecrire(here, ["envoi", quand.toISOString(), propre(mode, 60) || "autre", sorteDe(nom), Number(id) || 0, boutons ? 1 : 0, Number(mots) || 0]);
}

/** Le geste de Marc : ce qu'il a touché, ou une réponse à un message. */
export function gesteDe(m) {
  if (m?.toucher) {
    const d = String(m.toucher.data ?? "");
    // « Annuler » et « Retour » défont un toucher de trop : ni un oui, ni un non.
    if (d === "deja-envoye" || d.startsWith("non:")) return null;
    const libelle = (m.toucher.clavier ?? []).flat().find((b) => b.callback_data === d)?.text ?? "";
    if (/modifier/i.test(`${d} ${libelle}`)) return "corrige";
    if (/ne pas répondre|écarte|refuse|^non /i.test(`${d} ${libelle}`)) return "ecarte";
    return "utilise";
  }
  return m?.replyToId ? "repondu" : null;
}
export function noterGeste(here, m, quand = new Date()) {
  const geste = gesteDe(m);
  const id = m?.toucher ? m.toucher.message : m?.replyToId;
  if (geste && id) ecrire(here, ["geste", quand.toISOString(), geste, Number(id)]);
}

export function lireTri(texte) {
  const envois = new Map();
  for (const l of String(texte ?? "").split("\n")) {
    const c = l.split("\t");
    const t = Date.parse(c[1]);
    if (!t) continue;
    if (c[0] === "envoi") envois.set(Number(c[4]) || `x${envois.size}`, { t, mode: c[2], sorte: c[3], boutons: c[5] === "1", mots: Number(c[6]) || 0, gestes: new Set() });
    else if (c[0] === "geste") envois.get(Number(c[3]))?.gestes.add(c[2]);
  }
  return [...envois.values()];
}

/** Par sorte : le nombre, la part suivie d'un geste, les corrections. Un message du jour même n'a pas encore eu sa chance. */
export function bilanTri(texte, { jours = 14, maintenant = Date.now() } = {}) {
  const tous = lireTri(texte);
  if (!tous.length) return "Aucun message mesuré pour l'instant.";
  const recul = Math.floor((maintenant - Math.min(...tous.map((e) => e.t))) / JOUR);
  const vus = tous.filter((e) => e.t >= maintenant - jours * JOUR && e.t < maintenant - JOUR);
  const par = new Map();
  for (const e of vus) {
    const k = `${e.mode} · ${e.sorte}`;
    const g = par.get(k) ?? { n: 0, boutons: 0, suivis: 0, corriges: 0, ecartes: 0, mots: 0 };
    g.n++;
    g.mots += e.mots;
    if (e.boutons) g.boutons++;
    if (e.gestes.size) g.suivis++;
    if (e.gestes.has("corrige")) g.corriges++;
    if (e.gestes.has("ecarte")) g.ecartes++;
    par.set(k, g);
  }
  const lignes = [...par.entries()].sort((a, b) => b[1].n - a[1].n).map(([k, g]) => {
    const part = g.suivis / g.n;
    const avis =
      g.n < 5 ? "trop peu pour juger"
      : g.boutons >= g.n / 2 ? (part < 0.2 ? "BOUTONS IGNORÉS" : (g.corriges + g.ecartes) / g.n >= 0.4 ? "SOUVENT CORRIGÉ OU ÉCARTÉ" : "utile")
      : part < 0.1 ? "SANS GESTE : à demander à Marc" : "utile";
    return `- ${k} : ${g.n} envoyé(s), ${Math.round(g.mots / g.n)} mots en moyenne, ${Math.round(part * 100)} % suivis d'un geste, ${g.corriges} corrigé(s), ${g.ecartes} écarté(s) → ${avis}`;
  });
  return [
    `# Le tri, ${jours} derniers jours (${vus.length} messages, hors dernières 24 h)`,
    recul < jours ? `Attention : mesuré depuis ${recul} jour(s) seulement. Pas de conclusion avant ${jours} jours.` : "",
    ...lignes,
    "Telegram ne dit pas si un message a été lu : « sans geste » ne veut pas dire « inutile ». Rien ne se coupe sans le oui de Marc.",
  ].filter(Boolean).join("\n");
}

const lundiDe = (d) => {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};
const euros = (n) => `${Math.round(n).toLocaleString("fr-FR").replace(/[  ]/g, " ")} €`;

/** La ligne du vendredi, comparée à la dernière semaine notée. Un texte corrigé puis validé compte dans `valides` et dans `corriges`. */
export function score({ valides, corriges, ecartes, argent }, historique = "", quand = new Date()) {
  for (const [k, v] of Object.entries({ valides, corriges, ecartes, argent })) if (!Number.isFinite(v) || v < 0) throw new Error(`Chiffre manquant : --${k}`);
  const semaine = lundiDe(quand);
  const bons = Math.max(0, valides - corriges);
  const total = bons + corriges + ecartes;
  const part = total ? Math.round((bons / total) * 100) : null;
  const avant = String(historique).split("\n").map((l) => l.split("\t")).filter((c) => c[0] && c[0] < semaine && c[5] !== "" && Number.isFinite(Number(c[5]))).at(-1);
  const suite = part === null || !avant ? "" : part === Number(avant[5]) ? ", comme la dernière fois" : `, ${Number(avant[5])} % la dernière fois`;
  const texte =
    part === null
      ? `Mon score : rien à valider cette semaine. ${euros(argent)} encaissés après mes relances.`
      : `Mon score : ${part} % de mes textes bons du premier coup${suite} (${bons} sans retouche, ${corriges} corrigé${corriges > 1 ? "s" : ""}, ${ecartes} écarté${ecartes > 1 ? "s" : ""}). ${euros(argent)} encaissés après mes relances.`;
  return { texte: total && total < 5 ? `${texte} Petite semaine : ce pourcentage ne dit pas grand-chose.` : texte, ligne: [semaine, valides, corriges, ecartes, argent, part ?? ""].join("\t"), semaine };
}

function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const [cmd, ...args] = process.argv.slice(2);
  const lire = (f) => (existsSync(join(here, f)) ? readFileSync(join(here, f), "utf8") : "");
  if (cmd === "bilan") {
    const log = lire("etat/tri.log");
    console.log(bilanTri(log, { jours: Math.min(90, Math.max(1, Number(args[0]) || 14)) }));
    // Le journal reste léger : 90 jours.
    const garde = log.split("\n").filter((l) => Date.parse(l.split("\t")[1]) >= Date.now() - GARDE);
    if (log && garde.length < log.trim().split("\n").length) writeFileSync(join(here, "etat/tri.log"), `${garde.join("\n")}\n`);
    return;
  }
  if (cmd === "score") {
    const v = (nom) => {
      const i = args.indexOf(`--${nom}`);
      return i < 0 || args[i + 1] === undefined ? NaN : Number(args[i + 1]);
    };
    const histo = lire("etat/scores.log");
    const s = score({ valides: v("valides"), corriges: v("corriges"), ecartes: v("ecartes"), argent: v("argent") }, histo);
    // Une seule ligne par semaine : la dernière remplace.
    if (args.includes("--noter")) writeFileSync(join(here, "etat/scores.log"), `${[...histo.split("\n").filter((l) => l && !l.startsWith(`${s.semaine}\t`)), s.ligne].join("\n")}\n`);
    return console.log(s.texte);
  }
  throw new Error("Usage : node tri.mjs bilan [jours] | score --valides N --corriges N --ecartes N --argent N [--noter]");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
