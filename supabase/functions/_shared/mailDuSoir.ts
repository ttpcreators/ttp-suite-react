// ============================================================================
// _shared/mailDuSoir.ts : le mail du soir aux créateurs sans notifications (règles pures).
// ----------------------------------------------------------------------------
// Un créateur qui n'a accepté les notifications sur aucun appareil n'apprenait rien de ce que
// l'agence faisait pour lui. Chaque notification qui n'a pas pu partir est gardée, puis un seul
// mail par jour les réunit, dans sa langue. Un contenu à rendre le lendemain y passe en premier :
// le rappel de 8 h, lui, ne part qu'en notification. Ici : ce qui s'affiche. Jamais de montant.
// ============================================================================

import { contientMontant } from "./montant.ts";
import { clip, deepLinkUrl, safeUrl, tidyText } from "./pushPayload.ts";

export type LangueMail = "fr" | "en";

/** Une notification qui n'a pas pu partir chez le créateur. */
export type Nouvelle = {
  /**
   * Ce qu'elle annonce, comme dans daily-digest (« task », « brief-update »…). « message » : un
   * mot écrit pour lui, toujours montré. « creator-mail… » : un mail reçu.
   */
  genre: string;
  titre: string;
  texte: string;
  /** Ce qu'elle ouvre dans l'app (« /?open=cs-tab&tab=missions »). */
  url: string;
  /** Mails reçus : combien, et de qui. */
  nombre?: number | null;
  qui?: string | null;
  quand: string;
  /** Le nom de l'objet, relu au moment du mail : une tâche a pu changer de titre depuis. */
  nom?: string | null;
};

/** Un contenu à rendre demain : sa marque ("" si inconnue) et le brief qu'il ouvre. */
export type RenduDemain = { marque: string; brief: string };

export type LigneMail = { icone: string; titre: string; texte: string; url: string };

const APP = "https://app.ttpcreators.pro";
/** Au-delà, le mail dit combien il en reste. */
export const LIGNES_MAX = 6;

const T = {
  fr: {
    bonjour: (p: string) => (p ? `Salut ${p},` : "Salut,"),
    intro: "Voici ce qu'il y a de nouveau pour toi.",
    rappel: "Un petit rappel pour demain.",
    demain: "À rendre demain",
    contenu: (m: string) => (m ? `Ton contenu ${m}` : "Ton contenu"),
    contenus: (n: number) => `${n} contenus`,
    sujet: (n: number) => `${n} nouveautés dans ton espace TTP`,
    neuf: "Du nouveau dans ton espace",
    mails: (n: number) => (n > 1 ? `${n} nouveaux mails` : "Nouveau mail"),
    reste: (n: number) => (n > 1 ? `Et ${n} autres nouveautés` : "Et une autre nouveauté"),
    bouton: "Ouvrir mon espace",
    notifs: ["Pour le savoir tout de suite, ", "active les notifications", "."],
    rythme: "Un seul mail par jour, seulement quand c'est utile.",
    stop: "Ne plus recevoir ce mail",
    deux: " : ",
  },
  en: {
    bonjour: (p: string) => (p ? `Hi ${p},` : "Hi,"),
    intro: "Here's what's new for you.",
    rappel: "A quick reminder for tomorrow.",
    demain: "Due tomorrow",
    contenu: (m: string) => (m ? `Your ${m} content` : "Your content"),
    contenus: (n: number) => `${n} pieces of content`,
    sujet: (n: number) => `${n} updates in your TTP space`,
    neuf: "Something new in your space",
    mails: (n: number) => (n > 1 ? `${n} new emails` : "New email"),
    reste: (n: number) => (n > 1 ? `And ${n} more updates` : "And one more update"),
    bouton: "Open my space",
    notifs: ["To know right away, ", "turn on notifications", "."],
    rythme: "One email a day at most, only when it's useful.",
    stop: "Stop these emails",
    deux: ": ",
  },
} as const;

/**
 * À ajouter à une recherche Gmail pour laisser ces mails de côté : une phrase que chacun porte.
 * L'en-tête EN_TETE_APP (_shared/mailKind.ts) les reconnaît à coup sûr, mais ne se cherche pas.
 */
export const HORS_MAIL_DU_SOIR = `-"${T.fr.rythme.split(" c'est")[0]}" -"${T.en.rythme.split(" it's")[0]}"`;

/** L'icône d'une ligne : celle de la page qu'elle ouvre (public/mail/<nom>.png). */
const ICONES: Record<string, string> = {
  todo: "taches", ideas: "idees", missions: "collabs", planning: "planning", documents: "documents", gifting: "cadeaux",
  gains: "gains", mediakit: "mediakit", debrief: "bilan", rapport: "bilan", roadmap: "route",
};
/** Quelque chose de créé pour lui ; « <type>-update » dit ensuite ce qui a changé dessus. */
const CREATIONS = new Set(["task", "idea", "brief", "event", "document", "mediakit", "gift", "invoice"]);

const parametres = (url: string) => new URLSearchParams(url.split("?")[1] ?? "");
const estMail = (n: Nouvelle) => n.genre.startsWith("creator-mail");
const plie = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim();

/** Les nouvelles d'un même objet font une seule ligne ; un mot écrit pour lui garde la sienne. */
function cleDe(n: Nouvelle): string {
  const q = parametres(n.url);
  const objet = q.get("item") || q.get("thread");
  return objet && n.genre !== "message" ? `${q.get("tab") ?? "mails"}|${objet}` : `${plie(n.titre)}|${plie(n.texte)}`;
}

/**
 * Les lignes du mail, la plus récente d'abord : une seule par objet (sa dernière nouvelle ; créé
 * puis modifié le même jour, il reste une nouveauté), les mails reçus réunis en une ligne sans
 * leur objet, et aucun montant (le texte est retiré, le titre reste).
 */
export function lignesDuMail(nouvelles: Nouvelle[], lang: LangueMail): LigneMail[] {
  const t = T[lang];
  const tri = [...nouvelles].sort((a, b) => b.quand.localeCompare(a.quand));
  const objets = new Map<string, Nouvelle[]>();
  for (const n of tri) if (!estMail(n)) objets.set(cleDe(n), [...(objets.get(cleDe(n)) ?? []), n]);
  const out = [...objets.values()].map((groupe): LigneMail => {
    const derniere = groupe[0];
    const base = derniere.genre.replace(/-update$/, "");
    const creation = CREATIONS.has(base) ? groupe.find((n) => n.genre === base) : undefined;
    const titre = (creation ?? derniere).titre.trim();
    const texte = creation ? clip(tidyText(creation.nom), 140) || creation.texte.trim() : derniere.texte.trim();
    const q = parametres(derniere.url);
    return {
      icone: q.get("open") === "cs-mails" ? "mails" : ICONES[q.get("tab") ?? ""] ?? "mot",
      titre: !titre || contientMontant(titre) ? t.neuf : titre,
      texte: contientMontant(texte) ? "" : texte,
      url: APP + safeUrl(derniere.url),
    };
  });
  const mails = tri.filter(estMail);
  if (mails.length) {
    const qui = [...new Set(mails.map((m) => (m.qui ?? "").trim()).filter((x) => x && !contientMontant(x)))];
    const nombre = mails.reduce((s, m) => s + Math.max(1, Math.floor(Number(m.nombre) || 1)), 0);
    out.push({ icone: "mails", titre: t.mails(nombre), texte: qui.slice(0, 3).join(", "), url: APP + deepLinkUrl({ open: "cs-mails" }) });
  }
  return out;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const POLICE = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const table = (style: string, dedans: string) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;${style}">${dedans}</table>`;
const rang = (style: string, dedans: string) => `<tr><td style="${POLICE};${style}">${dedans}</td></tr>`;

function ligneHtml(l: LigneMail, derniere: boolean): string {
  const trait = derniere ? "" : "border-bottom:1px solid #e5e5ea;";
  const lien = (dedans: string) => `<a href="${esc(l.url)}" style="color:#1c1c1e;text-decoration:none;">${dedans}</a>`;
  return `<tr>
<td width="40" valign="top" style="padding:14px 12px 14px 14px;">${lien(`<img src="${APP}/mail/${l.icone}.png" width="40" height="40" alt="" style="display:block;border:0;">`)}</td>
<td valign="middle" style="${POLICE};padding:14px 0;${trait}">${lien(`<span style="display:block;font-size:17px;line-height:22px;font-weight:600;">${esc(l.titre)}</span>${l.texte ? `<span style="display:block;padding-top:1px;font-size:15px;line-height:20px;color:#636366;">${esc(l.texte)}</span>` : ""}`)}</td>
<td width="26" valign="middle" align="center" style="${POLICE};padding:14px 10px 14px 4px;font-size:20px;color:#b4b4ba;${trait}">${lien(`<span style="color:#b4b4ba;">&#8250;</span>`)}</td>
</tr>`;
}

/** Le mail du soir, ou `null` s'il n'y a rien à dire. Un contenu à rendre demain est en tête, et dans l'objet. */
export function mailDuSoir(o: { prenom: string; lang: LangueMail; nouvelles: Nouvelle[]; demain?: RenduDemain[] }): { sujet: string; html: string } | null {
  const t = T[o.lang];
  const rappels = (o.demain ?? []).map((d): LigneMail => ({
    icone: "collabs", titre: t.demain, texte: t.contenu(contientMontant(d.marque) ? "" : d.marque.trim()),
    url: APP + deepLinkUrl({ open: "cs-tab", tab: "missions", item: d.brief }),
  }));
  const neuves = lignesDuMail(o.nouvelles, o.lang);
  const lignes = [...rappels, ...neuves];
  if (!lignes.length) return null;
  const suite = (l: LigneMail) => (rappels.includes(l) ? l.texte.charAt(0).toLowerCase() + l.texte.slice(1) : l.texte);
  const phrase = (l: LigneMail) => (l.texte ? `${l.titre}${t.deux}${suite(l)}` : l.titre);
  const sujet = rappels.length > 1 ? `${t.demain}${t.deux}${t.contenus(rappels.length)}`
    : rappels.length || lignes.length === 1 ? clip(phrase(lignes[0]), 90) : t.sujet(lignes.length);
  const montrees = lignes.length > LIGNES_MAX ? lignes.slice(0, LIGNES_MAX) : lignes;
  const reste = lignes.length - montrees.length;
  const espace = APP + deepLinkUrl({ open: "cs-tab", tab: "accueil" });
  const reglages = APP + deepLinkUrl({ open: "cs-tab", tab: "parametres" });
  const lien = (href: string, texte: string, couleur: string) => `<a href="${esc(href)}" style="color:${couleur};text-decoration:underline;">${esc(texte)}</a>`;
  const [avant, active, apres] = t.notifs;
  const corps = [
    rang("", `<img src="${APP}/icon-192.png" width="44" height="44" alt="TTP Creators" style="display:block;border:0;border-radius:11px;">`),
    rang("padding-top:22px;font-size:26px;line-height:32px;font-weight:700;letter-spacing:-0.4px;color:#1c1c1e;", esc(t.bonjour(o.prenom))),
    rang("padding-top:4px;font-size:17px;line-height:24px;color:#48484a;", esc(neuves.length ? t.intro : t.rappel)),
    rang("padding-top:20px;", table("border:1px solid #e5e5ea;border-radius:18px;background:#ffffff;", montrees.map((l, i) => ligneHtml(l, i === montrees.length - 1)).join(""))),
    reste ? rang("padding-top:12px;font-size:15px;line-height:20px;color:#636366;", esc(t.reste(reste))) : "",
    rang("padding-top:20px;", table("", `<tr><td align="center" bgcolor="#0071e3" style="border-radius:14px;background:#0071e3;"><a href="${esc(espace)}" style="${POLICE};display:block;padding:15px 20px;font-size:17px;line-height:20px;font-weight:600;color:#ffffff;text-decoration:none;">${esc(t.bouton)}</a></td></tr>`)),
    rang("padding-top:24px;font-size:15px;line-height:22px;color:#48484a;", `${esc(avant)}${lien(reglages, active, "#0066cc")}${esc(apres)}`),
    rang("padding-top:22px;font-size:13px;line-height:19px;color:#6e6e73;", `${esc(t.rythme)}<br>${lien(reglages, t.stop, "#6e6e73")}`),
  ].join("");
  const html = `<!doctype html><html lang="${o.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(sujet)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;">
<div style="display:none;max-height:0;overflow:hidden;">${esc(clip(lignes.map(phrase).join(" · "), 140))}</div>
${table("background:#ffffff;", `<tr><td align="center" style="padding:28px 20px 40px;">${table("max-width:480px;text-align:left;", corps)}</td></tr>`)}
</body></html>`;
  return { sujet, html };
}
