// ============================================================================
// _shared/suiviLiens.ts : le code ajouté aux liens envoyés (règles pures).
// ----------------------------------------------------------------------------
// Demande de Gianni, accord de Marc (1er janvier 2027) : savoir quel contact ouvre les media kits et les
// pages de vente qu'on lui envoie. Le code s'ajoute au DERNIER moment, quand le mail part : un brouillon
// n'en contient jamais, et un lien recopié d'un autre mail reçoit le code du bon destinataire.
// Un seul code par adresse (SQL 2027-01-01-suivi-liens). Le texte visible du mail ne change pas, et rien
// n'y est ajouté (Gianni, 1er janvier 2027) : l'information est dans /confidentialite/ du site.
// Règle de prudence partout : au moindre doute, le mail est rendu tel quel. Voir docs/suivi-liens.md.
// Sans réseau ni API Deno : testé par suiviLiens.test.ts.
// ============================================================================

/** Les pages suivies : media kit (agence, créateur, version anglaise ou UGC) et page de vente. Jamais un PDF. */
const LIEN = () =>
  /https?:\/\/(?:(?:www\.)?ttpcreators\.pro\/mediakit\/([a-z0-9-]{1,80})((?:\/ugc)?(?:\/en)?)\/?(?:\?c=[0-9a-f]{12})?|app\.ttpcreators\.pro\/proposition\/\?((?:[a-z0-9-]{1,30}-)?([0-9a-f]{12})|p=([0-9a-f]{12})[0-9a-f]{52})(?:&(?:amp;)?c=[0-9a-f]{12})?)(?![a-z0-9/?#&=_%-]|\.[a-z0-9])/gi;

type Lien = { page: string; propre: string; suivi: (code: string, html: boolean) => string };
function lire(m: RegExpMatchArray): Lien {
  if (m[1]) {
    const propre = `https://ttpcreators.pro/mediakit/${m[1].toLowerCase()}${m[2].toLowerCase()}/`;
    return { page: `mediakit/${m[1].toLowerCase()}`, propre, suivi: (c) => `${propre}?c=${c}` };
  }
  const propre = `https://app.ttpcreators.pro/proposition/?${m[3]}`;
  return { page: `proposition/${(m[4] ?? m[5]).toLowerCase()}`, propre, suivi: (c, html) => `${propre}${html ? "&amp;" : "&"}c=${c}` };
}

/** Les pages suivies citées dans un texte ou un HTML, sans doublon. */
export const pagesCitees = (s: string): string[] => [...new Set([...String(s ?? "").matchAll(LIEN())].map((m) => lire(m).page))];

/** Texte simple : chaque lien suivi reçoit le code (celui d'un autre est remplacé). */
export const codeDansTexte = (s: string, code: string): string => s.replace(LIEN(), (...a) => lire(a as unknown as RegExpMatchArray).suivi(code, false));

/** HTML : le code va dans l'adresse du lien ; le texte affiché reste propre. Une adresse écrite sans lien en devient un. */
export function codeDansHtml(html: string, code: string): string {
  let dansLien = 0, saute = 0;
  return html.split(/(<!--[\s\S]*?-->|<[^>]*>)/).map((bout, i) => {
    if (i % 2) {
      if (/^<(style|script|title)\b/i.test(bout) && !/\/>$/.test(bout)) saute++;
      else if (/^<\/(style|script|title)\b/i.test(bout)) saute = Math.max(0, saute - 1);
      if (/^<\/a\b/i.test(bout)) dansLien = Math.max(0, dansLien - 1);
      if (!/^<a\b/i.test(bout)) return bout;
      dansLien++;
      return bout.replace(/(\shref\s*=\s*)("[^"]*"|'[^']*')/i, (_t, avant: string, val: string) =>
        avant + val.replace(LIEN(), (...a) => lire(a as unknown as RegExpMatchArray).suivi(code, true)));
    }
    if (saute) return bout;
    return bout.replace(LIEN(), (...a) => {
      const l = lire(a as unknown as RegExpMatchArray);
      return dansLien ? l.propre : `<a href="${l.suivi(code, true)}">${l.propre}</a>`;
    });
  }).join("");
}

// ── Un mail complet (format brut de Gmail) ───────────────────────────────────
// On travaille sur une chaîne où chaque signe est un octet : rien n'est perdu dans les pièces jointes
// ni dans les en-têtes, seuls les corps texte et HTML sont décodés puis réécrits.

const enOctets = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const enBinaire = (o: Uint8Array) => {
  let s = "";
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
  return s;
};
export const brutVersBinaire = (raw: string) => atob(raw.replace(/-/g, "+").replace(/_/g, "/"));
export const binaireVersBrut = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const champ = (entetes: string, nom: string) =>
  new RegExp(`^${nom}:[ \\t]*([^\\r\\n]*(?:\\r?\\n[ \\t][^\\r\\n]*)*)`, "im").exec(entetes)?.[1].replace(/\r?\n[ \t]+/g, " ").trim() ?? "";

function decoder(corps: string, codage: string): string | null {
  const c = codage.toLowerCase();
  if (c === "base64") return atob(corps.replace(/[^A-Za-z0-9+/=]/g, ""));
  if (c === "quoted-printable") return corps.replace(/[ \t]+(?=\r?\n)/g, "").replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
  return c === "" || c === "7bit" || c === "8bit" ? corps : null;
}

function partie(s: string, code: string, pages: Set<string>, niveau = 0): string {
  const coupe = /\r?\n\r?\n/.exec(s);
  if (!coupe || niveau > 6) return s;
  const entetes = s.slice(0, coupe.index), corps = s.slice(coupe.index + coupe[0].length);
  const type = champ(entetes, "Content-Type") || "text/plain";
  const multi = /^multipart\//i.test(type) ? /boundary\s*=\s*(?:"([^"]+)"|([^\s;]+))/i.exec(type) : null;
  if (multi) {
    const b = `--${multi[1] ?? multi[2]}`;
    // Une ligne « --limite » ouvre chaque partie ; le saut de ligne d'avant lui appartient.
    const lignes = new RegExp(`((?:^|\\r?\\n)${b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:--)?[ \\t]*(?=\\r?\\n|$))`);
    const bouts = corps.split(lignes);
    for (let i = 2; i < bouts.length; i += 2) {
      if (/--[ \t]*$/.test(bouts[i - 1]) && bouts[i - 1].trim() === `${b}--`) break;
      const saut = /^\r?\n/.exec(bouts[i])?.[0] ?? "";
      bouts[i] = saut + partie(bouts[i].slice(saut.length), code, pages, niveau + 1);
    }
    return s.slice(0, coupe.index) + coupe[0] + bouts.join("");
  }
  const html = /^text\/html\b/i.test(type);
  if (!html && !/^text\/plain\b/i.test(type)) return s;
  if (/^attachment\b/i.test(champ(entetes, "Content-Disposition"))) return s;
  const jeu = /charset\s*=\s*"?([^\s";]+)/i.exec(type)?.[1]?.toLowerCase() ?? "us-ascii";
  if (!["utf-8", "utf8", "us-ascii", "ascii"].includes(jeu)) return s;
  const codage = champ(entetes, "Content-Transfer-Encoding");
  const binaire = decoder(corps, codage);
  if (binaire === null) return s;
  const texte = new TextDecoder("utf-8", { fatal: true }).decode(enOctets(binaire));
  const citees = pagesCitees(texte);
  if (!citees.length) return s;
  for (const p of citees) pages.add(p);
  const neuf = btoa(enBinaire(new TextEncoder().encode(html ? codeDansHtml(texte, code) : codeDansTexte(texte, code)))).replace(/.{76}(?=.)/g, "$&\r\n");
  const sansCodage = entetes.replace(/^Content-Transfer-Encoding:[^\r\n]*(?:\r?\n[ \t][^\r\n]*)*(?:\r?\n|$)/im, "").replace(/\r?\n$/, "");
  // Le corps est réécrit en UTF-8 : un type absent ou « us-ascii » est corrigé avec.
  const types = champ(entetes, "Content-Type")
    ? sansCodage.replace(/(charset\s*=\s*"?)(?:us-)?ascii/i, "$1UTF-8")
    : `${sansCodage}${sansCodage ? "\r\n" : ""}Content-Type: text/plain; charset=UTF-8`;
  const fin = /(?:\r?\n)+$/.exec(corps)?.[0] ?? "";
  return `${types}\r\nContent-Transfer-Encoding: base64${coupe[0]}${neuf}${fin}`;
}

/** Les pages suivies d'un mail brut, sans rien changer. */
export function pagesDuBrut(raw: string): string[] {
  const pages = new Set<string>();
  try { partie(brutVersBinaire(raw), "000000000000", pages); } catch { return []; }
  return [...pages];
}

/** Le mail brut avec les liens suivis, et les pages touchées. null : rien à suivre, ou un doute (le mail part tel quel). */
export function suivreBrut(raw: string, code: string): { raw: string; pages: string[] } | null {
  try {
    const pages = new Set<string>();
    const s = partie(brutVersBinaire(raw), code, pages);
    return pages.size ? { raw: binaireVersBrut(s), pages: [...pages] } : null;
  } catch {
    return null;
  }
}

/** La personne suivie : la première adresse « À » hors de l'agence et hors du roster. null : personne. */
export function aSuivre(a: string, agence: string, createurs: readonly string[] = []): string | null {
  const nos = new Set(createurs.map((e) => e.trim().toLowerCase()).filter(Boolean));
  const vus = (String(a ?? "").match(/[^\s<>,;"']+@[^\s<>,;"']+\.[^\s<>,;"']+/g) ?? []).map((e) => e.toLowerCase());
  return vus.find((e) => !e.endsWith(`@${agence.toLowerCase()}`) && !nos.has(e)) ?? null;
}

// ── Ce que l'app et le connecteur affichent ──────────────────────────────────

export type LigneSuivi = { email: string; page: string; premier_envoi: string | null; dernier_envoi: string | null; envois: number; ouvertures: number; premiere: string | null; derniere: string | null };

/** « mediakit/ana » → « Media kit · ana » ; l'agence et la page de vente ont leur nom. */
export function nomPage(page: string, noms: Readonly<Record<string, string>> = {}): string {
  const [genre, cle] = page.split("/");
  if (genre === "proposition") return noms[page] ? `Page de vente ${noms[page]}` : "Page de vente";
  if (cle === "agence") return "Media kit de l'agence";
  return `Media kit ${noms[page] ?? cle.split("-").map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join(" ")}`;
}

/** Ce que rend la fonction SQL suivi_bilan : les mêmes chiffres pour l'app et pour l'outil ouvertures_liens. */
export type BilanSuivi = {
  mails: number; personnes: number; ont_ouvert: number; sous_7_jours: number;
  pages: { page: string; recues: number; ouvertes: number }[];
  semaines: { lundi: string; personnes: number; ont_ouvert: number }[];
  liste: LigneSuivi[][];
  visites: { personnes: number; fois: number };
  visites_liste: { email: string; page: string; fois: number; derniere: string }[];
};

/** « 42 % », « 0,4 % » : une décimale sous 10 %, pour ne pas afficher 0 quand quelqu'un a ouvert. */
export const tauxSuivi = (n: number, d: number): string => {
  const v = d ? (n / d) * 100 : 0;
  return `${(v > 0 && v < 10 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString("fr-FR")} %`;
};

const jourParis = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const plusJours = (jour: string, n: number) => new Date(Date.parse(`${jour}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Minuit à Paris, heure d'été comprise. */
function minuitParis(jour: string): string {
  const ete = new Date(`${jour}T00:00:00+02:00`);
  return (jourParis(ete) === jour ? ete : new Date(`${jour}T00:00:00+01:00`)).toISOString();
}
const estJour = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

/** Des jours entiers, heure de Paris : « du » et « au » compris, sinon les N derniers jours, aujourd'hui compris. */
export function periodeSuivi(a: { du?: unknown; au?: unknown; jours?: unknown }, maintenant = new Date()): { du: string; au: string; p_du: string; p_au: string } | { erreur: string } {
  for (const k of ["du", "au"] as const) if (a[k] !== undefined && a[k] !== "" && !estJour(a[k])) return { erreur: `« ${k} » s'écrit AAAA-MM-JJ.` };
  const au = estJour(a.au) ? a.au : jourParis(maintenant);
  const jours = Math.max(1, Math.min(400, Math.round(Number(a.jours)) || 30));
  const du = estJour(a.du) ? a.du : plusJours(au, 1 - jours);
  if (du > au) return { erreur: "La période finit avant de commencer." };
  return { du, au, p_du: minuitParis(du), p_au: minuitParis(plusJours(au, 1)) };
}
