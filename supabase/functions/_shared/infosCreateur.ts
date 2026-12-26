// ============================================================================
// _shared/infosCreateur.ts : remplir la fiche d'un créateur avec ce que l'agence a déjà (demande de
// Marc, 26 décembre 2026 : « pré-remplir au maximum »). Règles PURES, testées par
// infosCreateur.test.ts ; la base, Gmail et le registre sont dans ttp-mcp/fiche.ts.
//   • une info a toujours une source, et rien n'est deviné : pas de source, pas d'info ;
//   • « sûre » : son contrat, ou SON mail quand la phrase dit que c'est la sienne. Le reste est « à
//     vérifier » et n'entre jamais seul dans la carte prête ;
//   • deux valeurs différentes pour la même info : aucune n'est retenue, Marc choisit ;
//   • un champ déjà rempli ne change jamais ici ;
//   • le registre officiel ne reçoit qu'un nom ou un SIREN : le mois de naissance et le code postal
//     se comparent chez nous.
// ============================================================================

import { foldName } from "./exclusivites.ts";

export type CleInfo = "telephone" | "email" | "adresse" | "siren" | "naissance" | "ville" | "instagram" | "tiktok";

/** Les infos d'une fiche, dans l'ordre où elles se lisent. `colonne` : table creators. */
export const INFOS: readonly { cle: CleInfo; colonne: string; label: string }[] = [
  { cle: "telephone", colonne: "phone", label: "téléphone" },
  { cle: "email", colonne: "email", label: "email perso" },
  { cle: "adresse", colonne: "address", label: "adresse" },
  { cle: "siren", colonne: "siren", label: "SIREN" },
  { cle: "naissance", colonne: "birth", label: "date de naissance" },
  { cle: "ville", colonne: "ville", label: "ville" },
  { cle: "instagram", colonne: "instagram", label: "Instagram" },
  { cle: "tiktok", colonne: "tiktok", label: "TikTok" },
];
export const labelInfo = (cle: CleInfo) => INFOS.find((i) => i.cle === cle)?.label ?? cle;

type Fiche = Record<string, unknown>;
export const infoVide = (v: unknown) => /^[\s—–-]*$/.test(String(v ?? ""));
export const infosManquantes = (f: Fiche): CleInfo[] => INFOS.filter((i) => infoVide(f[i.colonne])).map((i) => i.cle);

// ── Formats ──────────────────────────────────────────────────────────────────
const EMAIL = /^[^@\s<>,;"'()]+@[^@\s<>,;"'()]+\.[a-z]{2,}$/;
const uneLigne = (v: unknown) => String(v ?? "").replace(/\s*[\r\n]+\s*/g, ", ").replace(/\s+/g, " ").replace(/(,\s*)+/g, ", ").trim();

/** Clé de contrôle de l'INSEE (Luhn) : un chiffre mal recopié ne passe pas. */
export function numeroJuste(chiffres: string): boolean {
  let somme = 0;
  for (let i = 0; i < chiffres.length; i++) {
    let n = Number(chiffres[chiffres.length - 1 - i]);
    if (i % 2 === 1) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    somme += n;
  }
  return somme > 0 && somme % 10 === 0;
}

function dateReelle(a: number, m: number, j: number): string | null {
  const d = new Date(Date.UTC(a, m - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === m - 1 && d.getUTCDate() === j ? d.toISOString().slice(0, 10) : null;
}

/** La valeur telle que l'app la range, ou pourquoi elle ne va pas. `domaine` : celui de l'agence. */
export function normaliserInfo(cle: CleInfo, brut: unknown, domaine: string, aujourdhui = new Date().toISOString().slice(0, 10)): { valeur: string } | { refus: string } {
  const t = uneLigne(brut);
  if (!t) return { refus: "vide" };
  switch (cle) {
    case "telephone": {
      const c = t.replace(/\(0\)/g, "").replace(/[\s.()/-]/g, "").replace(/^00/, "+");
      const par2 = (s: string) => (s.match(/.{2}/g) ?? []).join(" ");
      if (/^0[1-9]\d{8}$/.test(c)) return { valeur: par2(c) };
      const fr = /^\+33([1-9])(\d{8})$/.exec(c);
      if (fr) return { valeur: `+33 ${fr[1]} ${par2(fr[2])}` };
      return /^\+(?!33)[1-9]\d{7,14}$/.test(c) ? { valeur: c } : { refus: "numéro illisible (10 chiffres, ou + et l'indicatif du pays)" };
    }
    case "email": {
      const e = t.toLowerCase();
      if (!EMAIL.test(e)) return { refus: "adresse mail mal écrite" };
      return e.endsWith(`@${domaine.toLowerCase()}`) ? { refus: "adresse de l'agence : il faut son email perso" } : { valeur: e };
    }
    case "adresse":
      if (t.length > 200) return { refus: "trop longue (200 caractères au plus)" };
      return t.length >= 10 && /\d/.test(t) && /\p{L}{3}/u.test(t) ? { valeur: t } : { refus: "adresse incomplète (numéro, rue, code postal, ville)" };
    case "siren": {
      const c = t.replace(/[\s.]/g, "");
      if (!/^(\d{9}|\d{14})$/.test(c)) return { refus: "9 chiffres (SIREN) ou 14 (SIRET)" };
      return numeroJuste(c) ? { valeur: c } : { refus: "numéro faux : un chiffre est mal recopié" };
    }
    case "naissance": {
      const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
      const fr = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
      const d = iso ? dateReelle(+iso[1], +iso[2], +iso[3]) : fr ? dateReelle(+fr[3], +fr[2], +fr[1]) : null;
      if (!d) return { refus: "date illisible (AAAA-MM-JJ, année comprise)" };
      const age = (Date.parse(aujourdhui) - Date.parse(d)) / (365.25 * 86_400_000);
      return age >= 13 && age <= 90 ? { valeur: d } : { refus: "date impossible pour une date de naissance" };
    }
    case "ville":
      return t.length <= 60 && /^[\p{L}][\p{L}\d' ().,/-]+$/u.test(t) ? { valeur: t } : { refus: "nom de ville illisible" };
    default: {
      const u = t.replace(/^https?:\/\//i, "").replace(/^(www\.|m\.)?(instagram|tiktok)\.com\//i, "").replace(/[/?#].*$/, "").replace(/^@+/, "");
      return /^[a-z0-9._]{2,30}$/i.test(u) ? { valeur: `@${u}` } : { refus: "@ illisible" };
    }
  }
}

// ── Lire un texte écrit par le créateur ──────────────────────────────────────
export type Trouvaille = { cle: CleInfo; valeur: string; source: string; sure: boolean; note?: string };

const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const TEL = /(?<![\d+])(?:(?:\+|00)33[\s.-]?(?:\(0\)[\s.-]?)?[67]|0[67])(?:[\s.-]?\d{2}){4}(?!\d)|(?<!\d)(?:\+|00)(?:32|41|352|377|34|39|44|1)[\s.-]?\d(?:[\s.-]?\d){6,11}(?!\d)/g;
const SIREN = /(?:siren|siret|immatricul\p{L}*|(?:micro|auto)[\s-]?entrepr\p{L}*)[^\d]{0,40}((?:\d[\s.]?){8,13}\d)/giu;
const NAISSANCE = /(?:n[ée]e?\s+le|naissance|anniversaire|birth(?:day|date)?|born(?:\s+on)?)[^\d\n]{0,25}(\d{1,2})(?:er)?[\s/.-]{1,3}(\d{1,2}|\p{L}{3,9})[\s/.-]{1,3}(\d{4})(?!\d)/giu;
const VOIE = "rue|avenue|av\\.?|bd|boulevard|all[ée]e|chemin|impasse|place|quai|route|cours|square|passage|r[ée]sidence|lotissement|sentier|villa|cit[ée]|hameau|faubourg|mont[ée]e|esplanade|promenade|voie";
const ADRESSE = new RegExp(`(?<!\\d)\\d{1,4}\\s?(?:bis|ter|quater)?,?\\s+(?:${VOIE})(?=[\\s'])[\\p{L}\\d' ,.°()/-]{2,80}?(?:\\n[\\p{L}\\d' ,.°()/-]{1,60}?)?[\\s,]+\\d{5}[\\s,]+\\p{L}[\\p{L}' -]{1,38}`, "giu");

const LIAISON = /^(sur|sous|en|la|le|les|l[eè]s|de|du|des|aux?|et)$/i;
/** Le nom de ville au début d'un texte : « Lyon merci beaucoup » → « Lyon », « Saint Denis en Val » entier. */
function debutVille(t: string): string {
  const m = t.trim().split(/\s+/);
  const garde: string[] = [];
  for (const x of m) {
    if (garde.length && !/^\p{Lu}/u.test(x) && !LIAISON.test(x) && !/^(saint|sainte|st|ste|le|la|les)$/i.test(garde[garde.length - 1])) break;
    garde.push(x);
  }
  while (garde.length > 1 && LIAISON.test(garde[garde.length - 1])) garde.pop();
  return garde.join(" ");
}

/** Le texte du mail seul : sans les lignes citées ni un message transféré (les coordonnées d'un autre). */
export const saPartie = (t: string) =>
  t.replace(/\r/g, "").split(/\n-{2,}\s*(?:forwarded message|message transf[ée]r[ée]|message d'origine|original message)|\n\s*d[ée]but du message (?:transf[ée]r[ée]|r[ée]exp[ée]di[ée])/i)[0]
    .split("\n").filter((l) => !/^\s*>/.test(l)).join("\n");

/**
 * Ce qu'un texte écrit PAR le créateur dit de lui. Téléphone et adresse ne sont sûrs que si la
 * phrase dit que ce sont les siens : un mail peut aussi donner l'adresse d'un tournage.
 */
export function infosDansTexte(texte: string, source: string, domaine: string): Trouvaille[] {
  const t = saPartie(texte).slice(0, 20_000);
  const out: Trouvaille[] = [];
  const ajouter = (cle: CleInfo, brut: string, sure: boolean) => {
    const n = normaliserInfo(cle, brut, domaine);
    if ("valeur" in n && !out.some((x) => x.cle === cle && x.valeur === n.valeur)) out.push({ cle, valeur: n.valeur, source, sure });
  };
  const avant = (i: number) => foldName(t.slice(Math.max(0, i - 70), i));
  for (const m of t.matchAll(TEL)) ajouter("telephone", m[0], /\b(mon (numero|tel|telephone|portable|whatsapp|06|07)|my (phone|number|mobile))\b[^.]*$/.test(avant(m.index)));
  for (const m of t.matchAll(SIREN)) {
    const c = m[1].replace(/\D/g, "");
    const bon = [c.slice(0, 14), c.slice(0, 9)].find((x) => (x.length === 14 || x.length === 9) && numeroJuste(x));
    if (bon) ajouter("siren", bon, false); // sûr seulement une fois vu au registre, à son nom
  }
  for (const m of t.matchAll(NAISSANCE)) {
    const mois = /^\d+$/.test(m[2]) ? Number(m[2]) : MOIS.findIndex((x) => x === foldName(m[2])) + 1;
    if (mois > 0) ajouter("naissance", `${m[1]}/${mois}/${m[3]}`, /\b(nee? le|date de naissance|date of birth|mon anniversaire)\b/.test(foldName(t.slice(Math.max(0, m.index - 12), m.index + m[0].length))));
  }
  for (const m of t.matchAll(ADRESSE)) ajouter("adresse", m[0].replace(/(\d{5}[\s,]+)([^\d]+)$/, (_x, cp: string, v: string) => cp + debutVille(v)), /\b(mon adresse|my address|j habite|chez moi)\b/.test(avant(m.index)));
  return out;
}

/** « 12 rue des Lilas, 69003 Lyon » → « Lyon ». */
export function villeDe(adresse: unknown): string {
  const m = /\b\d{5}[\s,]+(\p{L}[\p{L}' -]{1,38})/u.exec(uneLigne(adresse));
  return m ? debutVille(m[1].replace(/\s+(france|cedex)\b.*$/i, "")) : "";
}

// ── Le registre officiel des entreprises ─────────────────────────────────────
type J = Record<string, unknown>;
const mots = (s: unknown) => foldName(String(s ?? "")).split(" ").filter((m) => m.length >= 2);
const objets = (v: unknown): J[] => (Array.isArray(v) ? v.filter((x): x is J => !!x && typeof x === "object") : []);

/** Prénom et nom à chercher : « Léa Marie Exemple » se tente avec « Exemple », puis « Marie Exemple ». Un seul mot : rien. */
export function nomsAChercher(noms: readonly string[]): { prenom: string; nom: string }[] {
  const out: { prenom: string; nom: string }[] = [];
  for (const n of noms) {
    const m = n.trim().split(/\s+/).filter(Boolean);
    if (m.length < 2) continue;
    for (const p of [{ prenom: m.slice(0, -1).join(" "), nom: m[m.length - 1] }, ...(m.length > 2 ? [{ prenom: m[0], nom: m.slice(1).join(" ") }] : [])]) {
      if (!out.some((x) => foldName(x.prenom) === foldName(p.prenom) && foldName(x.nom) === foldName(p.nom))) out.push(p);
    }
  }
  return out.slice(0, 3);
}

export type AuRegistre = { siren: string; siege: string; preuve: string };

/**
 * Les entreprises individuelles à son nom, prouvées par le mois de naissance ou le code postal. Un
 * mois de naissance différent écarte la ligne, même au bon code postal. `homonymes` : même nom,
 * mais rien pour le prouver.
 */
export function parNom(resultats: unknown, qui: { prenom: string; nom: string; naissance?: unknown; adresse?: unknown }): { trouves: AuRegistre[]; homonymes: number } {
  const cherches = mots(`${qui.prenom} ${qui.nom}`);
  const mois = /^\d{4}-\d{2}/.exec(String(qui.naissance ?? ""))?.[0] ?? "";
  const cp = /\b\d{5}\b/.exec(String(qui.adresse ?? ""))?.[0] ?? "";
  const trouves: AuRegistre[] = [];
  let homonymes = 0;
  for (const r of objets(resultats)) {
    if (r.etat_administratif === "C") continue;
    const siege = (r.siege && typeof r.siege === "object" ? r.siege : {}) as J;
    const d = objets(r.dirigeants).find((x) => { const m = mots(`${x.nom ?? ""} ${x.prenoms ?? ""}`); return cherches.length > 1 && cherches.every((c) => m.includes(c)); });
    if (!d) continue;
    const sien = /^\d{4}-\d{2}/.exec(String(d.date_de_naissance ?? ""))?.[0] ?? "";
    if (mois && sien && mois !== sien) continue;
    const preuve = [mois && sien ? "né(e) le même mois" : "", cp && String(siege.code_postal ?? "") === cp ? "même code postal" : ""].filter(Boolean).join(", ");
    if (preuve && /^\d{9}$/.test(String(r.siren ?? ""))) trouves.push({ siren: String(r.siren), siege: uneLigne(siege.adresse), preuve: `même nom, ${preuve}` });
    else homonymes++;
  }
  return { trouves, homonymes };
}

export type EtatSiren = { etat: "ok" | "ferme" | "autre_nom" | "pseudo" | "cache" | "absent"; nom: string };

/** Un SIREN relu au registre : le sien, fermé, au nom de quelqu'un d'autre (ou d'on ne sait qui, si on ne connaît que son pseudo), caché ou absent. */
export function etatSiren(resultats: unknown, siren: string, noms: readonly string[]): EtatSiren {
  const r = objets(resultats).find((x) => String(x.siren ?? "") === siren.slice(0, 9));
  if (!r) return { etat: "absent", nom: "" };
  const nom = uneLigne(r.nom_complet).slice(0, 80);
  if (r.etat_administratif === "C") return { etat: "ferme", nom };
  const vus = new Set([...mots(nom), ...objets(r.dirigeants).flatMap((d) => mots(`${d.nom ?? ""} ${d.prenoms ?? ""}`))]);
  // Le nom de famille compte : un prénom commun ne suffit pas quand on connaît le nom entier.
  if (noms.some((n) => { const m = mots(n); return m.length > 0 && m.filter((x) => vus.has(x)).length >= Math.min(2, m.length); })) return { etat: "ok", nom };
  if (/non.?diffusible/i.test(nom) || r.statut_diffusion === "P" || !vus.size) return { etat: "cache", nom: "" };
  return { etat: noms.some((n) => mots(n).length > 1) ? "autre_nom" : "pseudo", nom };
}

export const phraseSiren = (e: EtatSiren): string => ({
  ok: "au registre, à son nom",
  ferme: "au registre, FERMÉ : pas à utiliser",
  autre_nom: `au registre, au nom de ${e.nom} : sûrement pas le sien`,
  pseudo: `au registre, au nom de ${e.nom} : à vérifier avec lui, on ne connaît que son pseudo`,
  cache: "au registre, nom caché : à vérifier avec lui",
  absent: "pas au registre (très récent, ou faux) : à vérifier avec lui",
})[e.etat];

// ── Le tri ───────────────────────────────────────────────────────────────────
export type Tri = { retenues: Trouvaille[]; aVerifier: Trouvaille[]; conflits: CleInfo[]; absentes: CleInfo[] };

const pareil = (cle: CleInfo, a: string, b: string) =>
  cle === "siren" ? a.slice(0, 9) === b.slice(0, 9)
    : cle === "telephone" ? a.replace(/\D/g, "").slice(-9) === b.replace(/\D/g, "").slice(-9)
    : foldName(a) === foldName(b);

/** Pour chaque info qui manque : une seule valeur sûre est retenue ; le reste est à vérifier, deux valeurs sûres font un conflit. */
export function trier(manque: readonly CleInfo[], trouvailles: readonly Trouvaille[]): Tri {
  const tri: Tri = { retenues: [], aVerifier: [], conflits: [], absentes: [] };
  for (const cle of manque) {
    const groupes: Trouvaille[] = [];
    for (const t of trouvailles.filter((x) => x.cle === cle)) {
      const g = groupes.find((x) => pareil(cle, x.valeur, t.valeur));
      if (!g) groupes.push({ ...t });
      else {
        if (!g.source.split(" + ").includes(t.source)) g.source = `${g.source} + ${t.source}`;
        g.sure ||= t.sure;
        g.note ??= t.note;
      }
    }
    const sures = groupes.filter((g) => g.sure);
    if (!groupes.length) tri.absentes.push(cle);
    else if (sures.length === 1) tri.retenues.push(sures[0]);
    else {
      if (sures.length > 1) tri.conflits.push(cle);
      tri.aVerifier.push(...(sures.length ? sures : groupes));
    }
  }
  return tri;
}
