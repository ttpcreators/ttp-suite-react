// ============================================================================
// _shared/mediakitBio.ts : la bio d'un media kit annonce-t-elle un nombre d'abonnés périmé ?
// ----------------------------------------------------------------------------
// Demande de Marc (16 décembre 2026) : des bios gardaient un ancien nombre d'abonnés à côté
// du chiffre à jour de la même page. Repère les nombres d'abonnés écrits dans la bio française
// et la bio anglaise (« 238 000 », « 238K », « 1,2 million », « 6,176 followers », « deux cent
// mille »), les compare aux abonnés du kit (par réseau et au total) et propose le texte
// corrigé. Ne modifie jamais rien : `corrigerBio` n'est appelé que sur un clic.
// Les chiffres du kit eux-mêmes sont comparés aux vrais chiffres par mediakitControle.ts.
// Logique pure, testée par mediakitBio.test.ts.
// ============================================================================

import { chiffresDuKit, compact, NOM_PLATEFORME } from "./mediakitControle.ts";

/**
 * Écart toléré entre la bio et le kit : les deux chiffres se lisent sur la même page, 238 000 à côté
 * de 244 000 se voit. Un simple arrondi du chiffre du kit (« 240K » pour 238 400, « 1M » pour
 * 1 040 000) n'est jamais signalé.
 */
export const TOLERANCE_BIO = 0.02;
/** « Plus de 200 000 » reste vrai quand le compte grandit : à revoir au delà de 25 % de plus. */
export const MARGE_PLUS_DE = 0.25;

export type Langue = "fr" | "en";
export type BioPerimee = {
  langue: Langue;
  /** Position du nombre dans la bio. */
  debut: number;
  fin: number;
  /** Le nombre tel qu'il est écrit (« 226k »). */
  ecrit: string;
  valeur: number;
  /** Le chiffre du kit le plus proche, et où il se trouve (« sur Instagram », « au total »). */
  kit: number;
  ou: string;
  /** Ce qu'il faudrait écrire, dans le même style (« 241k »). */
  remplacement: string;
};
export type ControleBio = { perimes: BioPerimee[]; anglaiseManquante: boolean };

// ── Lecture des nombres ──────────────────────────────────────────────────────

/** Minuscules sans accents, de la MÊME longueur : les positions restent celles de la bio. */
const plie = (s: string) =>
  Array.from({ length: s.length }, (_, i) => {
    const c = s[i];
    if (/\s/.test(c)) return c === "\n" ? c : " ";
    if (c === "’") return "'";
    return c.normalize("NFD")[0].toLowerCase()[0];
  }).join("");

type Nombre = { debut: number; fin: number; valeur: number; unite: string; sep: string; decimales: boolean; mots: boolean; plus: boolean };

const CHIFFRES = /(?<![a-z\d@_.,])(\d{1,3}(?:[ .,']\d{3})+(?!\d)|\d+(?:[.,]\d{1,2}(?!\d))?)(?:([ -]?)(k|m|mille|millions?|thousand)(?![a-z\d]))?( ?\+)?/g;

const VALEUR_MOT: Record<string, number> = {
  un: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
  one: 1, two: 2, three: 3, four: 4, five: 5, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const ECHELLE: Record<string, number> = { mille: 1e3, thousand: 1e3, million: 1e6, millions: 1e6 };
const MOT = [...Object.keys(VALEUR_MOT), ...Object.keys(ECHELLE), "cents?", "hundred", "demi", "half"].join("|");
const MOTS = new RegExp(`(?<![a-z\\d])(?<!\\d[ -])(?:${MOT})(?:[ -]+(?:(?:et|and|a|and a)[ -]+)?(?:${MOT}))*(?![a-z\\d])`, "g");

/** « deux cent mille » → 200000 ; null sans « mille » ni « million » (« deux », « cent »). */
function enChiffres(s: string): number | null {
  let total = 0, cours = 0, echelle = 0, avant = "";
  for (const m of s.split(/[ -]+/)) {
    if (m in ECHELLE) {
      echelle = ECHELLE[m];
      total += (cours || 1) * echelle;
      cours = 0;
    } else if (/^cents?$|^hundred$/.test(m)) cours = (cours || 1) * 100;
    else if (m === "demi" || m === "half") {
      // « un million et demi », sinon « un demi-million », « half a million ».
      if (echelle) total += echelle / 2;
      else cours = 0.5;
    } else if (m.startsWith("vingt") && avant === "quatre") cours += 76;
    else if (m in VALEUR_MOT) cours += VALEUR_MOT[m];
    avant = m;
  }
  return echelle ? total + cours : null;
}

function nombres(t: string): Nombre[] {
  const out: Nombre[] = [];
  for (const m of t.matchAll(CHIFFRES)) {
    const groupe = /^\d{1,3}([ .,'])\d{3}/.exec(m[1]);
    const unite = m[3] ?? "";
    const base = groupe ? Number(m[1].replace(/\D/g, "")) : Number(m[1].replace(",", "."));
    const fois = !unite ? 1 : unite.startsWith("mil") && unite !== "mille" ? 1e6 : unite === "m" ? 1e6 : 1e3;
    const plus = m[4] ?? "";
    out.push({ debut: m.index, fin: m.index + m[0].length - plus.length, valeur: base * fois, unite, sep: groupe ? groupe[1] : "", decimales: !groupe && /[.,]/.test(m[1]), mots: false, plus: !!plus });
  }
  for (const m of t.matchAll(MOTS)) {
    const valeur = enChiffres(m[0]);
    const debut = m.index, fin = m.index + m[0].length;
    if (valeur == null || out.some((n) => debut < n.fin && n.debut < fin)) continue;
    out.push({ debut, fin, valeur, unite: "", sep: "", decimales: false, mots: true, plus: false });
  }
  return out.sort((a, b) => a.debut - b.debut);
}

// ── Est-ce un nombre d'abonnés, et de quel réseau ? ──────────────────────────

const ABONNES = "(?:abonne|follower|subscriber|fans?(?![a-z]))";
const COMMUNAUTE = "(?:communaut|community|audience|suivie?s?(?![a-z])|followed|cumul|rassembl|reuni|total)";
const AUTRE_UNITE = /^ ?(?:de |d'|of )?(?:[a-z-]+ )?(?:vues?|views?|likes?|j'aime|impressions?|comptes|accounts|km|kilo|metres?|meters?|€|euros?|\$|%|ans|years?|mois|months?|heures?|hours?|jours?|days?|videos?|reels?|posts?|marques?|brands?|collab|calories|pas|steps|spectateurs?|viewers?|visiteurs?|minutes?|commentaires?|comments?|partages?|shares?)(?![a-z])/;
const GAGNES = /(?:gagn|gain|perdu|lost|nouveaux|new )[^.]{0,12}$/;
const PLUS_DE = /(?:plus de|plus d'|pres de|over|more than|\+(?: de)?|above)\s*$/;

const RESEAUX: [string, RegExp][] = [
  ["instagram", /^(?:insta|ig)/], ["tiktok", /^tik/], ["youtube", /^(?:you|yt)/], ["snapchat", /^snap/], ["facebook", /^face/], ["x", /^(?:twitter|x)/],
];
const RESEAU = "(?:instagram|insta|ig|tik ?tok|you ?tube|yt|snapchat|snap|facebook|twitter|x)(?![a-z\\d])";
const LISTE = `${RESEAU}(?: ?(?:,|et|and|&|\\+|/) ?(?:(?:sur|on) )?${RESEAU})*`;
const APRES = [
  // « 238K abonnés sur Instagram et TikTok », « 45K sur son compte TikTok »
  new RegExp(`^[^,;:(]{0,45}?(?<![a-z])(?:sur|on) (?:[a-z]+ ){0,3}?(${LISTE})`),
  // « 238K Instagram followers », « 238K abonnés (Instagram) », « 120K TikTok »
  new RegExp(`^ ?(?:${ABONNES}[a-z·.]* )?\\(?(${LISTE})`),
];
const AVANT = [
  // « Instagram : 238K », « Instagram (238K abonnés) »
  new RegExp(`(?<![a-z])(${LISTE}) ?[:(=]? ?(?:(?:avec|with) )?(?:(?:plus de|over|more than|\\+) ?)?$`),
  // « Sur TikTok, elle réunit 120K abonnés »
  new RegExp(`(?<![a-z])(?:sur|on) (${LISTE})[^.;]{0,25}$`),
];
const lesReseaux = (s: string): string[] => {
  const out = new Set<string>();
  for (const m of s.matchAll(new RegExp(`(?<![a-z])${RESEAU}`, "g"))) out.add(RESEAUX.find(([, re]) => re.test(m[0]))![0]);
  return [...out];
};

type Annonce = Nombre & { reseaux: string[]; total: boolean; auMoins: boolean };

/** Les nombres d'abonnés annoncés dans un texte, avec le réseau quand il est dit. */
export function abonnesAnnonces(bio: string): Annonce[] {
  const t = plie(bio);
  const ns = nombres(t);
  const out: Annonce[] = [];
  // Fin de ce que le nombre précédent a déjà pris (« 45K sur Instagram » et 120K…).
  let pris = 0;
  ns.forEach((n, i) => {
    const bornes = [...t.matchAll(/[.!?;](?= |$|\n)|\n/g)].map((m) => m.index);
    const debutPhrase = Math.max(0, ...bornes.filter((b) => b < n.debut).map((b) => b + 1));
    const finPhrase = bornes.find((b) => b >= n.fin) ?? t.length;
    const avant = t.slice(Math.max(debutPhrase, pris), n.debut);
    const apres = t.slice(n.fin + (n.plus ? t.slice(n.fin).indexOf("+") + 1 : 0), Math.min(finPhrase, ns[i + 1]?.debut ?? t.length));
    const phrase = t.slice(debutPhrase, finPhrase);

    const direct = new RegExp(`^ ?(?:d'|de |of )?(?:[a-z-]+ ){0,2}${ABONNES}`).test(apres);
    if (n.valeur < (direct ? 100 : 1000)) return;
    if (!direct && !n.unite && !n.sep && !n.mots && n.valeur >= 1900 && n.valeur <= 2100) return; // une année
    if (AUTRE_UNITE.test(apres) || GAGNES.test(avant) || /^ ?(?:nouveaux|new) /.test(apres)) return;

    const suite = APRES.map((re) => re.exec(apres)).find(Boolean);
    const devant = suite ? null : AVANT.map((re) => re.exec(avant)).find(Boolean);
    const parle = new RegExp(`${ABONNES}|${COMMUNAUTE}`);
    const estAbonnes =
      direct ||
      new RegExp(`^[^,;]{0,40}${ABONNES}`).test(apres) ||
      new RegExp(`${COMMUNAUTE}[^.;]{0,45}$`).test(avant) ||
      new RegExp(`${ABONNES}[a-z]* ?[:(=] ?$`).test(avant) ||
      (!!(suite || devant) && parle.test(phrase));
    if (!estAbonnes) return;

    if (suite) pris = n.fin + suite[0].length;
    out.push({
      ...n,
      reseaux: lesReseaux((suite ?? devant)?.[1] ?? ""),
      total: /(?:cumul|au total|in total|total of|tous reseaux|all platforms|across)/.test(`${avant}|${apres}`),
      auMoins: n.plus || PLUS_DE.test(avant),
    });
  });
  return out;
}

// ── La comparaison ───────────────────────────────────────────────────────────

const juste = (valeur: number, kit: number, auMoins: boolean) =>
  auMoins ? valeur <= kit * 1.01 && kit <= valeur * (1 + MARGE_PLUS_DE) : Math.abs(valeur - kit) / kit <= TOLERANCE_BIO;

/** Le chiffre du kit écrit comme l'ancien nombre (« 226k » → « 241k », « 6,176 » → « 6,420 »). */
function ecrire(kit: number, n: Annonce, brut: string, langue: Langue): string {
  const rond = (x: number) => (n.auMoins ? Math.floor(x + 1e-9) : Math.round(x));
  const dec = (x: number) => String(rond(x * 10) / 10).replace(".", langue === "fr" ? "," : ".");
  const uniteEcrite = n.unite ? /[^\d.,'   -]+$/.exec(brut)?.[0] ?? "" : "";
  const espace = n.unite ? brut.slice(0, brut.length - uniteEcrite.length).match(/[\s-]+$/)?.[0] ?? "" : "";
  if (n.unite && (kit >= 1e6 || (n.unite.startsWith("m") && n.unite !== "mille"))) {
    const million = n.unite.length > 1;
    if (kit >= 1e6) return million ? `${dec(kit / 1e6)} million${langue === "fr" && kit >= 2e6 ? "s" : ""}` : `${dec(kit / 1e6)}${espace}M`;
    if (!million) return `${kit >= 1e4 ? rond(kit / 1e3) : dec(kit / 1e3)}${espace}K`;
  } else if (n.unite) {
    const x = kit / 1e3;
    return `${x < 10 || n.decimales ? dec(x) : rond(x)}${espace}${uniteEcrite}`;
  }
  // En toutes lettres, en « million » passé sous le million, ou en chiffres : au même arrondi.
  const pas = n.mots || n.unite || n.valeur % 1000 === 0 ? (kit >= 1e4 ? 1000 : 100) : n.valeur % 100 === 0 ? 100 : 1;
  const v = Math.max(rond(kit / pas) * pas, kit < 100 ? rond(kit) : 0);
  const sep = n.sep ? /\d([^\d])\d{3}/.exec(brut)?.[1] ?? n.sep : n.mots || n.unite || n.valeur < 1000 ? (langue === "fr" ? " " : ",") : "";
  return String(v).replace(/\B(?=(\d{3})+$)/g, sep);
}

/** Les nombres d'abonnés d'une bio qui ne correspondent plus au kit. */
export function bioPerimee(bio: unknown, abonnes: Record<string, number>, langue: Langue): BioPerimee[] {
  if (typeof bio !== "string" || !bio.trim()) return [];
  const noms = Object.keys(abonnes);
  if (!noms.length) return [];
  const somme = (l: string[]) => l.reduce((s, r) => s + abonnes[r], 0);
  const total = { kit: somme(noms), ou: noms.length > 1 ? "au total" : `sur ${NOM_PLATEFORME[noms[0]] ?? noms[0]}` };
  const out: BioPerimee[] = [];
  for (const n of abonnesAnnonces(bio)) {
    let candidats: { kit: number; ou: string }[];
    if (n.reseaux.length) {
      // Réseau cité mais sans chiffre dans le kit : rien à comparer.
      if (n.reseaux.some((r) => !abonnes[r])) continue;
      candidats = [{ kit: somme(n.reseaux), ou: `sur ${n.reseaux.map((r) => NOM_PLATEFORME[r] ?? r).join(" et ")}` }];
    } else if (n.total) candidats = [total];
    // Réseau non précisé : le total ou l'un des réseaux convient.
    else candidats = [total, ...(noms.length > 1 ? noms.map((r) => ({ kit: abonnes[r], ou: `sur ${NOM_PLATEFORME[r] ?? r}` })) : [])];
    if (candidats.some((c) => juste(n.valeur, c.kit, n.auMoins))) continue;
    const ecart = (c: { kit: number }) => Math.abs(Math.log(c.kit / n.valeur));
    const { kit, ou } = candidats.reduce((a, b) => (ecart(b) < ecart(a) ? b : a));
    let fin = n.fin;
    let remplacement = ecrire(kit, n, bio.slice(n.debut, n.fin), langue);
    // « 1,2 million d'abonnés » devenu « 950 000 abonnés » : le « d' » part aussi.
    if (remplacement.toLowerCase() === bio.slice(n.debut, n.fin).toLowerCase()) continue; // simple arrondi
    if ((n.unite.startsWith("million") || n.mots) && !/million/.test(remplacement)) {
      const lien = /^\s+d(?:['’]|e\s+)/.exec(bio.slice(n.fin))?.[0];
      if (lien) {
        fin += lien.length;
        remplacement += " ";
      }
    }
    out.push({ langue, debut: n.debut, fin, ecrit: bio.slice(n.debut, fin), valeur: n.valeur, kit, ou, remplacement });
  }
  return out;
}

/** Contrôle des deux bios d'un media kit. `bioEn` : traduction de repli quand le champ est vide. */
export function controlerBios(mediakit: unknown, bioEn?: string): ControleBio {
  const mk = (mediakit && typeof mediakit === "object" ? mediakit : {}) as { bio?: unknown; bioEn?: unknown };
  const texte = (v: unknown) => (typeof v === "string" ? v : "");
  const en = texte(mk.bioEn).trim() ? texte(mk.bioEn) : texte(bioEn);
  const abonnes: Record<string, number> = {};
  for (const c of chiffresDuKit(mediakit)) if (c.chiffre === "abonnes") abonnes[c.plateforme] = c.valeur;
  return {
    perimes: [...bioPerimee(mk.bio, abonnes, "fr"), ...bioPerimee(en, abonnes, "en")],
    anglaiseManquante: !!texte(mk.bio).trim() && !en.trim(),
  };
}

/** « Bio en français : « 226k », le kit affiche 241 K sur Instagram ». */
export const texteBio = (b: BioPerimee) => `Bio en ${b.langue === "fr" ? "français" : "anglais"} : « ${b.ecrit} », le kit affiche ${compact(b.kit)} ${b.ou}`;

/** La bio avec le nombre remplacé, ou null si elle a changé depuis le contrôle. */
export function corrigerBio(bio: string, b: BioPerimee): string | null {
  return bio.slice(b.debut, b.fin) === b.ecrit ? bio.slice(0, b.debut) + b.remplacement + bio.slice(b.fin) : null;
}
