// ============================================================================
// _shared/rechercheNom.ts : un nom introuvable à la lettre, retrouvé à l'oreille (1er janvier 2027).
// ----------------------------------------------------------------------------
// Marc dit en vocal « le mail de Verdon », la transcription l'écrit comme elle l'entend, et la société
// s'appelle « Vardon ». Une recherche exacte ne rend rien, et Alfred enchaînait les essais au hasard.
// Ici, les noms que l'app a vus récemment (mails reçus, contacts, collabs, créateurs, tâches, rendez-vous)
// sont comparés par le son et à une ou deux lettres près ; le mieux placé, le plus récent d'abord.
// Logique PURE, testée par rechercheNom.test.ts. Lecture de la base : ttp-mcp/nomProche.ts.
// ============================================================================

import { COURANTS, motsDe, plat, proximite } from "./nomEntendu.ts";

export type Trace = {
  /** « mail reçu », « contact », « collab », « pipeline », « créateur », « scouting », « tâche », « rendez-vous ». */
  source: string;
  /** Le nom tel qu'il est écrit : l'expéditeur, la marque, le créateur. Vide pour un texte libre (une tâche). */
  nom: string;
  /** Un texte libre où le nom peut se cacher : objet, début du mail, titre de la tâche. */
  texte?: string;
  /** Ce qu'on affiche à la place du texte comparé (l'objet d'un mail transféré, pas tout le mail). */
  montre?: string;
  /** Date ISO : à note égale, le plus récent passe devant. */
  le?: string | null;
  /** Ce qu'il faut pour aller le lire : « fil … · boîte … », « collab … ». */
  ref?: string;
};
export type Piste = Trace & { note: number; lu: string };

/** Les noms propres d'un texte libre : les mots qui commencent par une majuscule, avec ceux qui les suivent (« Vardon Entertainment »). */
export function nomsPropres(texte: string): string[] {
  return [...String(texte ?? "").matchAll(/\p{Lu}[\p{L}\d'’&.-]*(?:[ ]\p{Lu}[\p{L}\d'’&.-]*){0,3}/gu)].map((m) => m[0].replace(/[.’'-]+$/, "")).filter((x) => x.length >= 3);
}

/** Des mots souvent écrits avec une majuscule dans un mail, qui ne sont le nom de personne. */
const DEBUTS = new Set(("merci voici nous vous votre notre suite avec cordialement belle bonne bonsoir madame monsieur janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre " +
  "lundi mardi mercredi jeudi vendredi samedi dimanche reel reels story stories tiktok instagram youtube facture devis contrat campagne partenariat collaboration proposition projet demande objet date envoye forwarded message transfere").split(" "));

/**
 * Compare des mots écrits au nom entendu. Chaque mot n'est mesuré qu'une fois par recherche (les mêmes
 * reviennent dans des milliers de mails) : la fonction du serveur n'a que deux secondes de calcul.
 */
function comparateur(entendu: string): (mots: string[]) => number {
  const dits = motsDe(entendu);
  const comptent = dits.filter((m) => m.length >= 3 && !COURANTS.has(m)).slice(0, 4);
  const colle = dits.join("");
  const memo = new Map<string, number[]>();
  const notesDe = (mot: string) => {
    let n = memo.get(mot);
    if (!n) memo.set(mot, n = mot.length < 3 || COURANTS.has(mot) || DEBUTS.has(mot) ? comptent.map(() => 0) : comptent.map((d) => proximite(d, mot)));
    return n;
  };
  return (mots) => {
    if (!comptent.length || !mots.length) return 0;
    const meilleures = comptent.map(() => 0);
    for (const m of mots) notesDe(m).forEach((n, i) => { if (n > meilleures[i]) meilleures[i] = n; });
    // Un nom dit en deux mots et écrit en un (« Body Gold », « bodygold »), ou l'inverse.
    const entier = mots.length <= 4 && (mots.length > 1 || dits.length > 1) ? proximite(colle, mots.join("")) : 0;
    return Math.max(entier, meilleures.every((n) => n > 0) ? Math.min(...meilleures) : 0);
  };
}

/** Ce qui, dans cette trace, ressemble le plus au nom entendu : la note (0 à 3) et le nom lu. */
function meilleur(compare: (mots: string[]) => number, t: Trace): { note: number; lu: string } {
  let out = { note: compare(motsDe(t.nom)), lu: t.nom };
  if (out.note < 3 && t.texte) {
    for (const suite of nomsPropres(t.texte)) {
      const note = compare(motsDe(suite));
      if (note > out.note) out = { note, lu: suite };
      if (out.note === 3) break;
    }
  }
  return out;
}

/** Les pistes pour un nom entendu, les meilleures d'abord, sans répéter deux fois la même chose. */
export function pistesPour(entendu: string, traces: readonly Trace[], max = 6): Piste[] {
  const vues = new Set<string>();
  const compare = comparateur(entendu);
  return traces
    .map((t) => ({ ...t, ...meilleur(compare, t) }))
    .filter((p) => p.note > 0)
    .sort((a, b) => b.note - a.note || String(b.le ?? "").localeCompare(String(a.le ?? "")))
    .filter((p) => {
      // Un même nom dans une même sorte de chose : la plus récente suffit.
      const cle = `${p.source}|${plat(p.lu)}`;
      if (vues.has(cle)) return false;
      vues.add(cle);
      return true;
    })
    .slice(0, max);
}

const jour = (iso?: string | null) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso ?? ""));
  return m ? `${Number(m[3])}/${m[2]}` : "";
};
const net = (v: unknown, n: number) => String(v ?? "").replace(/[\r\n[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

/** Une piste par ligne, avec de quoi aller la lire. */
export function textePistes(entendu: string, pistes: readonly Piste[]): string {
  if (!pistes.length) return "";
  return [
    `Rien à la lettre près pour « ${net(entendu, 60)} ». Un nom dit en vocal s'écrit souvent autrement. Ce qui y ressemble :`,
    ...pistes.map((p) => {
      const qui = p.nom && plat(p.nom) !== plat(p.lu) ? ` de ${net(p.nom, 60)}` : "";
      const vu = p.montre ?? p.texte;
      const objet = vu ? ` · « ${net(vu, 110)} »` : "";
      return `- ${net(p.lu, 60)} · ${p.source}${qui}${jour(p.le) ? ` · ${jour(p.le)}` : ""}${objet}${p.ref ? ` [${p.ref}]` : ""}`;
    }),
    "Si c'est l'une d'elles, relance avec le vrai nom (ou lis le fil donné) et emploie ce nom avec Marc. Un doute entre deux : demande lui laquelle.",
  ].join("\n");
}

/**
 * Le nom cherché dans une requête Gmail : sans les opérateurs de date et de dossier, avec ce que visent
 * from:, to: et subject:. « from:verdon newer_than:30d » donne « verdon ». Vide : pas de nom à rapprocher.
 */
export function nomDeLaRequete(q: string): string {
  return String(q ?? "")
    .replace(/(^|\s)-\S+/g, " ")
    .replace(/\b(newer_than|older_than|newer|older|after|before|in|is|has|label|category|filename|larger|smaller|size|rfc822msgid|deliveredto|list)\s*:\s*\S+/gi, " ")
    .replace(/\b(from|to|cc|bcc|subject)\s*:\s*/gi, " ")
    .replace(/\b(OR|AND|AROUND)\b/g, " ")
    .replace(/[(){}"“”«»]/g, " ")
    .replace(/(\S+)@(\S+?)\.[a-z]{2,}\b/gi, "$2")
    .replace(/\s+/g, " ").trim().slice(0, 80);
}

/** Par quelles lettres un nom entendu peut commencer une fois écrit : « Johanna » se cherche à j, y, i, g et h. */
export function lettresDeDepart(nom: string): string[] {
  const MEMES: Record<string, string> = {
    j: "jyigh", y: "yji", i: "iyjh", g: "gj", k: "kcq", c: "ckqs", q: "qkc", s: "scz", z: "zs", f: "fp", p: "pf", v: "vw", w: "wv", a: "ahe", e: "eha", o: "oha", u: "uho", h: "haeiouyj",
  };
  const mots = motsDe(nom).filter((m) => m.length >= 3 && !COURANTS.has(m));
  return [...new Set(mots.slice(0, 2).flatMap((m) => [...(MEMES[m[0]] ?? m[0])]))].filter((l) => /[a-z0-9]/.test(l)).slice(0, 12);
}
