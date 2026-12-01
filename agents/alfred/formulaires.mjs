// ============================================================================
// formulaires.mjs : lire les formulaires et documents qu'une marque demande de remplir, et
// préparer un Google Form pré-rempli (demande de Marc, 1er décembre 2026 : « qu'il soit capable
// de cliquer sur des liens Drive, Excel, Word si une marque me demande de remplir des trucs »).
//
// Alfred LIT et PRÉPARE ; Marc VÉRIFIE et ENVOIE. Ce script ne soumet jamais rien : un formulaire
// pré-rempli s'ouvre chez Marc, qui appuie lui même sur « Envoyer ». Seulement des adresses
// Google publiques (docs.google.com, drive.google.com, forms.gle) et des fichiers de etat/.
//
//   node formulaires.mjs lire <lien Google Forms, Docs, Sheets ou Drive | etat/…docx | etat/…xlsx>
//   node formulaires.mjs preremplir <lien Google Forms> <etat/…json>
//        le JSON : { "<n° de question ou entry.123>": "réponse", … } (une liste pour des cases à cocher)
// ============================================================================

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const UA = { "user-agent": "Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/124 Safari/537.36" };

// ── Logique pure (testée) ───────────────────────────────────────────────────

/** Le genre d'un lien Google, et son identifiant ; null pour tout autre site. */
export function lienGoogle(brut) {
  let u;
  try {
    u = new URL(String(brut ?? "").trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  if (u.hostname === "forms.gle") return { kind: "court", url: u.href };
  if (!/^(docs|drive)\.google\.com$/.test(u.hostname)) return null;
  let m = /^\/forms\/d\/e\/([\w-]+)/.exec(u.pathname);
  if (m) return { kind: "form", id: m[1], url: `https://docs.google.com/forms/d/e/${m[1]}/viewform` };
  m = /^\/forms\/d\/([\w-]+)/.exec(u.pathname);
  if (m) return { kind: "form-edit", id: m[1], url: u.href };
  m = /^\/document\/d\/([\w-]+)/.exec(u.pathname);
  if (m) return { kind: "doc", id: m[1], url: `https://docs.google.com/document/d/${m[1]}/export?format=txt` };
  m = /^\/spreadsheets\/d\/([\w-]+)/.exec(u.pathname);
  if (m) {
    const gid = u.hash.match(/gid=(\d+)/)?.[1] ?? u.searchParams.get("gid");
    return { kind: "sheet", id: m[1], url: `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv${gid ? `&gid=${gid}` : ""}` };
  }
  m = /^\/file\/d\/([\w-]+)/.exec(u.pathname) ?? (u.searchParams.get("id") ? [null, u.searchParams.get("id")] : null);
  if (m) return { kind: "fichier", id: m[1], url: `https://drive.usercontent.google.com/download?id=${m[1]}&export=download&confirm=t` };
  return null;
}

const TYPES = { 0: "texte court", 1: "paragraphe", 2: "choix unique", 3: "liste déroulante", 4: "cases à cocher", 5: "échelle", 7: "grille", 9: "date", 10: "heure" };

/** Les questions d'un Google Form, lues dans FB_PUBLIC_LOAD_DATA_ de sa page. */
export function questionsForm(html) {
  const m = /FB_PUBLIC_LOAD_DATA_\s*=\s*(\[[\s\S]*?\]);\s*<\/script>/.exec(String(html ?? ""));
  if (!m) return null;
  let data;
  try {
    data = JSON.parse(m[1]);
  } catch {
    return null;
  }
  const titre = String(data?.[1]?.[8] ?? data?.[3] ?? "").trim();
  const items = Array.isArray(data?.[1]?.[1]) ? data[1][1] : [];
  const questions = [];
  for (const it of items) {
    const type = Number(it?.[3]);
    if (!(type in TYPES) || !Array.isArray(it?.[4])) continue;
    for (const champ of it[4]) {
      const entry = champ?.[0];
      if (!entry) continue;
      questions.push({
        n: questions.length + 1,
        entry: `entry.${entry}`,
        titre: String(it?.[1] ?? "").trim() + (type === 7 && champ?.[3]?.[0] ? ` · ${champ[3][0]}` : ""),
        aide: String(it?.[2] ?? "").trim(),
        type: TYPES[type],
        choix: Array.isArray(champ?.[1]) ? champ[1].map((o) => String(o?.[0] ?? "")).filter(Boolean) : [],
        obligatoire: champ?.[2] === 1,
      });
    }
  }
  return { titre, questions };
}

export function texteQuestions(f) {
  if (!f.questions.length) return `# ${f.titre || "Formulaire"}\nAucune question lisible.`;
  return [
    `# ${f.titre || "Formulaire"} (${f.questions.length} question(s))`,
    ...f.questions.map((q) => `${q.n}. ${q.titre}${q.obligatoire ? " *" : ""} · ${q.type}${q.choix.length ? ` · choix : ${q.choix.join(" | ")}` : ""}${q.aide ? `\n   (${q.aide.slice(0, 200)})` : ""}`),
    "\n* obligatoire. Réponses : un JSON { \"1\": \"…\", \"2\": [\"…\"] } puis node formulaires.mjs preremplir.",
  ].join("\n");
}

// Ce qui ne va jamais dans un formulaire pré-rempli par Alfred : Marc le tape lui même.
const SENSIBLE = /\b(iban|bic|swift|rib|num[ée]ro de compte|carte bancaire|cvv|mot de passe|password|s[ée]curit[ée] sociale|passeport|carte d'identit[ée])\b/i;

/** Le lien pré-rempli, les questions laissées vides (sensibles ou sans réponse), et les choix refusés. */
export function lienPrerempli(form, reponses, url) {
  const p = new URLSearchParams({ usp: "pp_url" });
  const vides = [];
  const refus = [];
  for (const q of form.questions) {
    const brut = reponses[String(q.n)] ?? reponses[q.entry];
    if (SENSIBLE.test(q.titre)) {
      vides.push(`${q.n}. ${q.titre} (à remplir par Marc)`);
      continue;
    }
    const valeurs = (Array.isArray(brut) ? brut : brut === undefined || brut === null || brut === "" ? [] : [brut]).map((v) => String(v).trim()).filter(Boolean);
    if (!valeurs.length) {
      if (q.obligatoire) vides.push(`${q.n}. ${q.titre}`);
      continue;
    }
    for (const v of valeurs) {
      if (q.choix.length && !q.choix.includes(v) && q.type !== "grille") {
        refus.push(`${q.n}. « ${v} » n'est pas un choix proposé (${q.choix.join(" | ")})`);
        continue;
      }
      p.append(q.entry, v);
    }
  }
  return { url: `${url}?${p.toString()}`, vides, refus };
}

/** Le texte d'un document Word (word/document.xml) : un paragraphe par ligne, cellules séparées par « | ». */
export function texteDocx(xml) {
  return String(xml ?? "")
    .replace(/<\/w:p>/g, "\n")
    .replace(/<\/w:tc>/g, " | ")
    .replace(/<w:tab\/>/g, "\t")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .split("\n").map((l) => l.replace(/\s*\|\s*$/, "").trim()).filter(Boolean).join("\n");
}

/** Les cellules d'une feuille Excel, ligne par ligne : « A1 = Nom · B1 = (vide) ». */
export function texteFeuille(sheetXml, partages) {
  const dec = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  const textes = [...String(partages ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => dec([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")));
  const lignes = [];
  for (const row of String(sheetXml ?? "").matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = [];
    for (const c of row[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[3] ?? "")?.[1] ?? /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[3] ?? "")?.[1] ?? "";
      const val = /t="s"/.test(c[2]) ? textes[Number(v)] ?? "" : dec(v);
      cells.push(`${c[1]} = ${val.trim() || "(vide)"}`);
    }
    if (cells.some((x) => !x.endsWith("(vide)"))) lignes.push(cells.join(" · "));
  }
  return lignes.join("\n");
}

// ── Accès (réseau, fichiers) ─────────────────────────────────────────────────

const fichierEtat = (p) => {
  const f = resolve(here, String(p ?? ""));
  return f.startsWith(join(here, "etat") + sep) && existsSync(f) ? f : null;
};
const unzip = (f, membre) => {
  try {
    return execFileSync("unzip", ["-p", f, membre], { maxBuffer: 50 * 1024 * 1024 }).toString("utf8");
  } catch {
    return "";
  }
};

async function telecharger(url) {
  const res = await fetch(url, { headers: UA, redirect: "follow", signal: AbortSignal.timeout(30_000) });
  const fin = new URL(res.url);
  // Google sert les exports depuis *.googleusercontent.com : seul autre domaine accepté.
  if (!/^(docs|drive)\.google\.com$|(^|\.)googleusercontent\.com$/.test(fin.hostname)) throw new Error(`Le lien mène hors de Google (${fin.hostname}) : je ne l'ouvre pas.`);
  if (/accounts\.google\.com/.test(res.url) || res.status === 401 || res.status === 403) throw new Error("Ce document n'est pas public : il demande une connexion Google. Marc l'ouvre, ou demande à la marque un lien « Tous les utilisateurs disposant du lien ».");
  if (!res.ok) throw new Error(`Google répond ${res.status} : lien mort ou privé.`);
  return res;
}

async function lireLien(brut) {
  let g = lienGoogle(brut);
  if (!g) return "Lien non reconnu : seulement Google Forms, Docs, Sheets ou Drive (pour un fichier reçu par mail : node spark.mjs attachment, puis lire etat/…).";
  if (g.kind === "court") {
    const res = await fetch(g.url, { headers: UA, redirect: "follow", signal: AbortSignal.timeout(20_000) });
    g = lienGoogle(res.url);
    if (!g) return `Le lien court mène hors de Google (${new URL(res.url).hostname}) : je ne l'ouvre pas.`;
  }
  if (g.kind === "form-edit") return "C'est le lien de MODIFICATION du formulaire (réservé à la marque) : demande le lien « Envoyer » (…/viewform).";
  const res = await telecharger(g.url);
  if (g.kind === "form") {
    const f = questionsForm(await res.text());
    if (!f) return "Formulaire illisible (connexion Google exigée, ou formulaire fermé).";
    return `${texteQuestions(f)}\nLien : ${g.url}`;
  }
  if (g.kind === "doc" || g.kind === "sheet") return (await res.text()).slice(0, 40_000) || "Document vide.";
  // Un fichier Drive : un .docx ou un .xlsx se lit ; le reste, on dit ce que c'est.
  const type = res.headers.get("content-type") ?? "";
  const buf = Buffer.from(await res.arrayBuffer());
  const { mkdtempSync, writeFileSync } = await import("node:fs");
  const dir = mkdtempSync(join(here, "etat", "formulaire-"));
  const ext = /wordprocessingml/.test(type) ? "docx" : /spreadsheetml/.test(type) ? "xlsx" : /pdf/.test(type) ? "pdf" : "bin";
  const f = join(dir, `document.${ext}`);
  writeFileSync(f, buf);
  return ext === "pdf" ? `PDF téléchargé : ${f.replace(here + sep, "")} (lis-le avec Read).` : ext === "bin" ? `Fichier téléchargé (${type || "type inconnu"}) : ${f.replace(here + sep, "")}.` : lireFichier(f);
}

function lireFichier(f) {
  if (/\.docx$/i.test(f)) return texteDocx(unzip(f, "word/document.xml")) || "Document Word vide ou illisible.";
  if (/\.xlsx$/i.test(f)) {
    const partages = unzip(f, "xl/sharedStrings.xml");
    const feuilles = [1, 2, 3].map((n) => [n, unzip(f, `xl/worksheets/sheet${n}.xml`)]).filter(([, x]) => x);
    return feuilles.map(([n, x]) => `## Feuille ${n}\n${texteFeuille(x, partages)}`).join("\n\n") || "Classeur Excel vide ou illisible.";
  }
  return "Seulement un .docx ou un .xlsx (un PDF : lis-le avec Read).";
}

async function main() {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === "lire") {
    const f = fichierEtat(a);
    return console.log(f ? lireFichier(f) : await lireLien(a));
  }
  if (cmd === "preremplir") {
    const g = lienGoogle(a);
    if (!g || g.kind !== "form") return console.log("Donne le lien du formulaire (…/forms/d/e/…/viewform), pas un lien court ni de modification.");
    const fj = fichierEtat(b);
    if (!fj) return console.log("Donne un fichier JSON de etat/ avec les réponses.");
    let reponses;
    try {
      reponses = JSON.parse(readFileSync(fj, "utf8"));
    } catch {
      return console.log("JSON illisible.");
    }
    const form = questionsForm(await (await telecharger(g.url)).text());
    if (!form) return console.log("Formulaire illisible (connexion Google exigée, ou fermé).");
    const r = lienPrerempli(form, reponses, g.url);
    return console.log([
      `Lien pré-rempli (Marc vérifie puis appuie sur Envoyer) :\n${r.url}`,
      r.vides.length ? `Laissé vide : ${r.vides.join(" ; ")}` : "",
      r.refus.length ? `Refusé : ${r.refus.join(" ; ")}` : "",
    ].filter(Boolean).join("\n"));
  }
  console.log("Commandes : lire <lien ou etat/fichier>, preremplir <lien du formulaire> <etat/réponses.json>.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
