// Le fil d'un dossier (nouveauté 3 de Marc, 18 décembre 2026) : sur une collab ou une marque,
// UNE frise dans l'ordre : mails, WhatsApp, appels, tâches, contenus reçus, étapes de la collab
// et ce qu'Alfred a fait. Tout le monde de l'agence lit la même chose (Marc comme Gianni) : un
// appel noté par l'un apparaît chez l'autre. Logique PURE (ni React ni Supabase), testée.

import { ditReprise, estSuivi, reprise } from "../../supabase/functions/_shared/suiviClaude.ts";
import { STEPS } from "./collabs";
import { ligneDuFil } from "./journalAlfred";

export type GenreFil = "mail" | "whatsapp" | "appel" | "message" | "tache" | "contenu" | "etape" | "alfred";

export type EvenementFil = {
  id: string;
  ts: number;
  genre: GenreFil;
  titre: string;
  detail?: string;
  /** Pour un mail : le fil à ouvrir. */
  mail?: { threadId: string; box: string };
};

export type MailFil = { threadId: string; box: string; subject: string; name: string; ts: number; direction: "in" | "out"; kind?: string };
export type ContactFil = { id: string; person?: string | null; touches?: unknown };
export type TacheFil = { id: string; text: string; status?: string | null; done?: boolean | null; created_at?: string | null; done_at?: string | null; descr?: string | null; due?: string | null };
export type DocumentFil = { id: string; name: string; path?: string | null; created_at?: string | null; creator?: string | null };
export type EtapeFil = { id: string; collab_id: string; step: number; reached_at?: string | null };
export type ActionFil = { id: string; type: string; cible?: string | null; contexte?: string | null; statut?: string | null; cree_le?: string | null; traite_le?: string | null };
export type JournalFil = { id: string; action: string; detail?: string | null; cree_le?: string | null };

export type SourcesFil = {
  marque: string;
  mails?: readonly MailFil[] | null;
  contacts?: readonly ContactFil[];
  taches?: readonly TacheFil[];
  documents?: readonly DocumentFil[];
  etapes?: readonly EtapeFil[];
  actions?: readonly ActionFil[];
  journal?: readonly JournalFil[];
};

const ms = (d?: string | null) => {
  const t = d ? Date.parse(d) : NaN;
  return Number.isFinite(t) ? t : null;
};
const court = (t: string | null | undefined, n = 90) => {
  const s = String(t ?? "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
};
const sansAccents = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Le texte cite-t-il la marque (mot entier, sans accents ni casse) ? */
export function citeMarque(texte: string | null | undefined, marque: string): boolean {
  const m = sansAccents(marque).replace(/[^a-z0-9]+/g, " ").trim();
  if (m.length < 2) return false;
  const t = ` ${sansAccents(String(texte ?? "")).replace(/[^a-z0-9]+/g, " ")} `;
  return t.includes(` ${m} `);
}

/** Le motif de la base pour lire les lignes qui citent la marque (citeMarque tranche ensuite), ou null si son nom est trop court. */
export function motifMarque(marque: string): string | null {
  // Un seul caractère à la place d'un accent, d'une espace ou d'une apostrophe : « C&A » ne doit pas attraper toute la table.
  const nom = marque.normalize("NFC").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  return nom.replace(/[^A-Za-z0-9]/g, "").length < 2 ? null : `%${nom.replace(/[^A-Za-z0-9&]/gu, "_")}%`;
}

const CANAUX: Record<string, { genre: GenreFil; nom: string }> = {
  tel: { genre: "appel", nom: "Appel" },
  whatsapp: { genre: "whatsapp", nom: "WhatsApp" },
  instagram: { genre: "message", nom: "Instagram" },
  linkedin: { genre: "message", nom: "LinkedIn" },
  autre: { genre: "message", nom: "Échange" },
};
const SENS: Record<string, string> = { contact: "Premier contact", relance: "Relance", reponse: "Réponse reçue" };

const TYPES_ALFRED: Record<string, string> = {
  brouillon_mail: "Alfred a préparé un mail",
  whatsapp: "Alfred a préparé un WhatsApp",
  instagram: "Alfred a préparé un DM",
  linkedin: "Alfred a préparé un message LinkedIn",
  alerte: "Alerte d'Alfred",
  avancer_collab: "Alfred propose d'avancer la collab",
};
const STATUTS: Record<string, string> = {
  a_valider: "à valider",
  valide: "validé, pas encore parti",
  envoye: "parti",
  modifie_envoye: "parti après retouche",
  ecarte: "écarté",
};

/** Où en est une tâche. Un suivi du Claude de Gianni est coché dans la base, mais pas fait ; une tâche fermée au tri non plus. */
export function etatTache(t: { done?: boolean | null; status?: string | null; descr?: string | null; due?: string | null; done_at?: string | null }): string {
  if (estSuivi({ done: t.done, descr: t.descr })) return `En suivi${reprise(t) ? `, ${ditReprise(t)}` : ""}`;
  if (!t.done && t.status !== "Fait") return "Tâche créée";
  // Faite, mais quand ? La ligne est à la date de sa création : elle le dit.
  if (t.done_at === null) return "Tâche créée, faite depuis";
  return /Fermée au tri/.test(t.descr ?? "") ? "Fermée au tri" : "Tâche faite";
}

/** Toute la frise, la plus récente en haut. */
export function filDossier(s: SourcesFil): EvenementFil[] {
  const out: EvenementFil[] = [];

  for (const m of s.mails ?? []) {
    if (!Number.isFinite(m.ts)) continue;
    out.push({
      id: `m:${m.threadId}:${m.ts}`,
      ts: m.ts,
      genre: "mail",
      titre: court(m.subject, 60) || "Mail",
      detail: m.direction === "in" ? `Reçu de ${m.name || "la marque"}` : "Envoyé",
      mail: { threadId: m.threadId, box: m.box },
    });
  }

  for (const c of s.contacts ?? []) {
    const touches = Array.isArray(c.touches) ? (c.touches as Record<string, unknown>[]) : [];
    for (const t of touches) {
      const canal = CANAUX[String(t?.canal ?? "")];
      // Les mails viennent de Gmail : leur trace dans le journal ferait doublon.
      if (!canal) continue;
      const ts = ms(typeof t.date === "string" ? t.date : null);
      if (ts === null) continue;
      const sens = SENS[String(t.kind ?? "")];
      const qui = court(c.person, 40);
      out.push({
        id: `t:${c.id}:${String(t.id ?? ts)}`,
        ts,
        genre: canal.genre,
        titre: [canal.nom, qui].filter(Boolean).join(" avec "),
        detail: [sens, court(typeof t.note === "string" ? t.note : "", 120)].filter(Boolean).join(" · ") || undefined,
      });
    }
  }

  for (const t of s.taches ?? []) {
    const etat = etatTache(t);
    const ts = ms(/faite|Fermée/.test(etat) ? (t.done_at ?? t.created_at) : t.created_at);
    if (ts === null) continue;
    out.push({ id: `k:${t.id}`, ts, genre: "tache", titre: court(t.text, 70) || "Tâche", detail: etat });
  }

  for (const d of s.documents ?? []) {
    const ts = ms(d.created_at);
    if (ts === null) continue;
    const recu = String(d.path ?? "").startsWith("creator-uploads/");
    out.push({ id: `d:${d.id}`, ts, genre: "contenu", titre: court(d.name, 60) || "Document", detail: recu ? `Reçu${d.creator ? ` de ${court(d.creator, 30)}` : ""}` : "Document ajouté" });
  }

  for (const e of s.etapes ?? []) {
    const ts = ms(e.reached_at);
    if (ts === null) continue;
    const def = STEPS.find((x) => x.n === e.step);
    out.push({ id: `e:${e.id}`, ts, genre: "etape", titre: def?.label ?? `Étape ${e.step}`, detail: `Étape ${e.step} sur ${STEPS.length}` });
  }

  for (const a of s.actions ?? []) {
    if (!citeMarque(`${a.cible ?? ""} ${a.contexte ?? ""}`, s.marque)) continue;
    const ts = ms(a.traite_le ?? a.cree_le);
    if (ts === null) continue;
    out.push({
      id: `a:${a.id}`,
      ts,
      genre: "alfred",
      titre: TYPES_ALFRED[a.type] ?? "Proposition d'Alfred",
      detail: [court(a.contexte, 80), STATUTS[a.statut ?? ""]].filter(Boolean).join(" · ") || undefined,
    });
  }

  for (const j of s.journal ?? []) {
    const l = ligneDuFil(j, (t) => citeMarque(t, s.marque));
    const ts = ms(j.cree_le);
    if (!l || ts === null) continue;
    out.push({ id: `j:${j.id}`, ts, genre: "alfred", titre: court(l.titre, 70), detail: court(l.detail, 120) || undefined });
  }

  return out.sort((a, b) => b.ts - a.ts);
}

/** Libellé court du genre, à gauche de chaque ligne. */
export const NOM_GENRE: Record<GenreFil, string> = {
  mail: "Mail",
  whatsapp: "WhatsApp",
  appel: "Appel",
  message: "Message",
  tache: "Tâche",
  contenu: "Contenu",
  etape: "Étape",
  alfred: "Alfred",
};
