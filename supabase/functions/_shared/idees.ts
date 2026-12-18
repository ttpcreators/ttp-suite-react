/**
 * Les idées de contenu reliées à Alfred et à Gianni (demande de Marc, 18 décembre 2026).
 * Une idée dite par un créateur (WhatsApp, mail, DM, espace créateur) arrive seule dans Idées,
 * sans doublon ; sa date arrive dans le Planning et se surveille. Logique pure, testée.
 */
import { motsCles } from "./todoDoublon.ts";

export const ORIGINES = ["whatsapp", "mail", "dm", "espace", "appel", "agence"] as const;
export type Origine = (typeof ORIGINES)[number];
export const STATUTS_IDEE = ["À explorer", "À faire", "En cours", "Publiée"] as const;
export type StatutIdee = (typeof STATUTS_IDEE)[number];

export const ORIGINE_LABEL: Record<Origine, string> = {
  whatsapp: "WhatsApp", mail: "Mail", dm: "DM Instagram", espace: "Espace créateur", appel: "Appel", agence: "Agence",
};

export type Idee = {
  id: string;
  text: string;
  creator?: string | null;
  status?: string | null;
  source?: string | null;
  origine?: string | null;
  echeance?: string | null;
  collab_id?: string | null;
  subtasks?: { id: string; text: string; done: boolean }[] | null;
};

const sansAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** « WhatsApp », « whats app », « e-mail », « Instagram »… → l'origine rangée, ou null. */
export function lireOrigine(v: unknown): Origine | null {
  const t = sansAccents(String(v ?? "")).replace(/[^a-z]/g, "");
  if (!t) return null;
  if (t.startsWith("whats") || t === "wa") return "whatsapp";
  if (t.includes("mail")) return "mail";
  if (t === "dm" || t.includes("insta") || t.includes("tiktok")) return "dm";
  if (t.includes("espace") || t.includes("app")) return t.includes("appel") ? "appel" : "espace";
  if (t.includes("appel") || t.includes("call") || t.includes("visio") || t.includes("tel")) return "appel";
  if (t.includes("agence") || t.includes("marc") || t.includes("gianni")) return "agence";
  return null;
}

/** « en cours », « EN COURS », « publiee »… → le statut tel que l'app l'affiche, ou null. */
export function lireStatut(v: unknown): StatutIdee | null {
  const t = sansAccents(String(v ?? ""));
  return STATUTS_IDEE.find((s) => sansAccents(s) === t) ?? null;
}

/** Une date AAAA-MM-JJ qui existe vraiment, ou null. */
export function lireJour(v: unknown): string | null {
  const t = String(v ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return null;
  const d = new Date(t + "T12:00:00Z");
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== t ? null : t;
}

/**
 * L'idée encore ouverte (pas « Publiée ») qui dit la même chose pour le même créateur, ou null.
 * Les idées sont formulées plus librement que les tâches : 60 % des mots clés du plus court des
 * deux textes en commun suffisent, avec au moins deux mots en commun.
 */
export function ideeEnDouble(texte: string, createur: string | null, idees: Idee[]): Idee | null {
  const a = new Set(motsCles(texte));
  if (!a.size) return null;
  const qui = (createur ?? "").trim().toLowerCase();
  let meilleure: { i: Idee; score: number } | null = null;
  for (const i of idees) {
    if ((i.status ?? "") === "Publiée") continue;
    if ((i.creator ?? "").trim().toLowerCase() !== qui) continue;
    const b = new Set(motsCles(i.text));
    if (!b.size) continue;
    const communs = [...a].filter((m) => b.has(m)).length;
    const score = communs / Math.min(a.size, b.size);
    if (communs >= Math.min(2, a.size, b.size) && score >= 0.6 && (!meilleure || score > meilleure.score)) meilleure = { i, score };
  }
  return meilleure?.i ?? null;
}

/** Ajoute une ligne datée au commentaire d'une idée, sans répéter une ligne déjà notée. */
export function completerCommentaire(avant: string | null | undefined, ajout: string, jour: string, origine: Origine | null): string {
  const base = String(avant ?? "").trim();
  const texte = ajout.trim();
  if (!texte) return base;
  if (sansAccents(base).includes(sansAccents(texte))) return base;
  const ligne = `${jourCourt(jour)}${origine ? ` (${ORIGINE_LABEL[origine]})` : ""} : ${texte}`;
  return base ? `${base}\n${ligne}` : ligne;
}

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
/** « 2026-12-21 » → « 21 déc. », comme fmtDay dans l'app. */
export function jourCourt(iso: string): string {
  const d = lireJour(iso);
  if (!d) return iso;
  return `${Number(d.slice(8, 10))} ${MOIS[Number(d.slice(5, 7)) - 1]}`;
}

const ecartJours = (de: string, a: string) => Math.round((Date.parse(a + "T12:00:00Z") - Date.parse(de + "T12:00:00Z")) / 86400000);

/** Où en est la date d'une idée par rapport à aujourd'hui : null si pas de date ou idée publiée. */
export function etatEcheance(i: Pick<Idee, "echeance" | "status">, aujourdhui: string): { retard: boolean; jours: number; texte: string } | null {
  const d = lireJour(i.echeance);
  if (!d || (i.status ?? "") === "Publiée") return null;
  const n = ecartJours(aujourdhui, d);
  const texte = n < 0 ? `en retard de ${-n} j` : n === 0 ? "aujourd'hui" : n === 1 ? "demain" : `dans ${n} j`;
  return { retard: n < 0, jours: n, texte };
}

/** Les idées à surveiller : en retard d'abord, puis celles des `horizon` prochains jours. */
export function ideesASurveiller<T extends Idee>(idees: T[], aujourdhui: string, horizon = 2): { idee: T; texte: string; retard: boolean }[] {
  return idees
    .map((idee) => ({ idee, e: etatEcheance(idee, aujourdhui) }))
    .filter((x): x is { idee: T; e: NonNullable<ReturnType<typeof etatEcheance>> } => !!x.e && x.e.jours <= horizon)
    .sort((x, y) => x.e.jours - y.e.jours)
    .map(({ idee, e }) => ({ idee, texte: e.texte, retard: e.retard }));
}

/** Titre de la deadline d'une idée dans le Planning (45 caractères au plus, règle de l'app). */
export function titrePlanning(texte: string): string {
  const t = texte.replace(/\s+/g, " ").trim();
  const court = t.length > 37 ? `${t.slice(0, 36).trimEnd()}…` : t;
  return `Idée : ${court}`;
}

/** Une ligne lisible pour Claude : statut, créateur, d'où elle vient, sa date, ses sous-tâches. */
export function ligneIdee(i: Idee, aujourdhui: string, nom: (s: string) => string = (s) => s): string {
  const o = lireOrigine(i.origine);
  const e = etatEcheance(i, aujourdhui);
  const st = i.subtasks ?? [];
  const bouts = [
    i.status || "À faire",
    i.creator ? nom(i.creator) : "agence",
    i.source === "creator" ? `proposée par le créateur${o ? ` (${ORIGINE_LABEL[o]})` : ""}` : `ajoutée par l'agence${o && o !== "agence" ? ` (${ORIGINE_LABEL[o]})` : ""}`,
    ...(i.echeance ? [`date ${jourCourt(i.echeance)}${e ? `, ${e.texte}` : ""}`] : []),
    ...(st.length ? [`sous-tâches ${st.filter((s) => s.done).length}/${st.length}`] : []),
  ];
  return `- ${e?.retard ? "EN RETARD · " : ""}« ${i.text.replace(/\s+/g, " ").slice(0, 200)} » · ${bouts.join(" · ")} (id ${i.id})`;
}
