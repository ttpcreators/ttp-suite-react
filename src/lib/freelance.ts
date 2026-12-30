/**
 * Accès freelance (20 déc. 2026) : logique PURE de l'espace des talent managers externes
 * et de la page Réglages › Freelances. Ni React ni Supabase (testée par freelance.test.ts).
 *
 * Un freelance ne lit rien en direct : tout passe par les fonctions SQL fl_* (voir
 * supabase/sql/2026-12-20-acces-freelance.sql), qui ne rendent que ses créateurs et
 * aucune colonne d'argent. Les types ci-dessous sont exactement ce qu'elles renvoient.
 */
import { STEPS, STEP_COUNT } from "./collabs";
import type { StatusTone } from "./statusTone";

export type FlCreateur = {
  name: string; handle: string | null; niche: string | null; platform: string | null; followers: string | null;
  photo_url: string | null; instagram: string | null; tiktok: string | null; status: string | null; lang: string | null;
};
export type FlCollab = {
  id: string; brand: string; creator: string; contact: string | null; title: string | null; deliverables: string | null;
  step: number; status: string | null; brief_id: string | null; created_at: string; updated_at: string | null;
};
export type FlBrief = {
  id: string; brand: string | null; creator: string; deliverables: string | null; due: string | null; status: string | null;
  consignes: string | null; objectif: string | null; validated: boolean | null; concept: string | null;
  concept_status: string | null; created_at: string;
};
export type FlIdee = { id: string; text: string; creator: string; status: string | null; echeance: string | null; created_at: string };
export type FlTache = {
  id: string; text: string; descr: string | null; due: string | null; creator: string; priority: string | null;
  done: boolean; created_at: string;
  /** Qui s'en charge (SQL 2026-12-20, absents avant) : son nom, ou null = Libre ; qui l'a donnée. */
  responsable?: string | null; donnee_par?: string | null;
  a_moi?: boolean; libre?: boolean; donnee_par_moi?: boolean;
};
export type FlRdv = { id: string; date: string | null; time: string | null; title: string; type: string | null; who: string | null };
export type FlContenu = {
  id: string; collab_id: string; creator: string; url: string; platform: string | null; views: number | null;
  likes: number | null; comments: number | null; shares: number | null; saves: number | null; stats_at: string | null; created_at: string;
};
export type FlMarque = { brand: string; person: string | null; role: string | null; email: string | null };
export type FlBrouillon = {
  id: string; creator: string; pour: "createur" | "marque"; collab_id: string | null; destinataire: string | null;
  objet: string | null; corps: string; statut: "a_valider" | "valide" | "refuse"; note: string | null;
  traite_at: string | null; created_at: string;
};

/** Les pages de l'espace freelance, dans l'ordre du menu. */
export const FL_PAGES = [
  { id: "accueil", label: "Accueil" },
  { id: "createurs", label: "Mes créateurs" },
  { id: "collabs", label: "Collabs" },
  { id: "briefs", label: "Briefs" },
  { id: "planning", label: "Planning" },
  { id: "idees", label: "Idées" },
  { id: "todo", label: "To-do" },
  { id: "contenus", label: "Contenus" },
  { id: "brouillons", label: "Brouillons" },
] as const;
export type FlPage = (typeof FL_PAGES)[number]["id"];
export const FL_PAGE_IDS: FlPage[] = FL_PAGES.map((p) => p.id);
/** Barre du bas sur téléphone (le reste est dans « Plus »). */
export const FL_BARRE: FlPage[] = ["accueil", "createurs", "collabs", "todo"];
export const flLabel = (id: FlPage) => FL_PAGES.find((p) => p.id === id)?.label ?? id;

/** Une phrase d'aide par page, derrière le « ? ». */
export const FL_AIDES: Record<FlPage, string> = {
  accueil: "Ce qui demande ton attention aujourd'hui, pour les créateurs que tu suis.",
  createurs: "Les créateurs que l'agence t'a confiés. Touche un créateur pour voir tout son suivi.",
  collabs: "Les collabs de tes créateurs et leur étape. Les montants restent à l'agence.",
  briefs: "Les briefs des marques pour tes créateurs.",
  planning: "Les tournages, appels et rendez-vous de tes créateurs.",
  idees: "Les idées de contenu de tes créateurs. Tu peux en ajouter.",
  todo: "Les tâches de l'équipe pour tes créateurs. Tu peux en ajouter et les cocher.",
  contenus: "Les contenus publiés pour les collabs, avec leurs chiffres.",
  brouillons: "Tes messages et mails. Rien ne part sans la validation d'un fondateur.",
};

/** Libellé court de l'étape d'une collab (« Tournage », « 4/11 »). */
export function etapeCollab(step: number): { label: string; rang: string } {
  const n = Math.min(Math.max(Math.round(Number(step) || 1), 1), STEP_COUNT);
  return { label: STEPS[n - 1]?.short ?? "", rang: `${n}/${STEP_COUNT}` };
}

/** Couleur d'état d'une collab : en cours (bleu) tant qu'elle n'est pas close. */
export function toneCollab(c: Pick<FlCollab, "step" | "status">): StatusTone {
  const s = (c.status ?? "").toLowerCase();
  if (/archiv|termin|clos|annul|perdu/.test(s)) return "closed";
  if (c.step >= 9) return "ok";
  if (c.step <= 3) return "wait";
  return "progress";
}

/** Collab encore ouverte (ni close ni au bilan). */
export const collabOuverte = (c: Pick<FlCollab, "step" | "status">) => toneCollab(c) !== "closed" && c.step < STEP_COUNT;

/** Date ISO (AAAA-MM-JJ) du jour, à l'heure de Paris si possible. */
export function isoDuJour(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const dateIso = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

/** Rendez-vous à venir (aujourd'hui compris), triés, `jours` jours au plus. */
export function rdvAVenir(rdv: readonly FlRdv[], jours = 14, now: Date = new Date()): FlRdv[] {
  const debut = isoDuJour(now);
  const fin = isoDuJour(new Date(now.getTime() + jours * 86_400_000));
  return rdv
    .filter((r) => {
      const d = dateIso(r.date);
      return !!d && d >= debut && d <= fin;
    })
    .sort((a, b) => `${a.date} ${a.time ?? ""}`.localeCompare(`${b.date} ${b.time ?? ""}`));
}

/** Tâches ouvertes, les plus urgentes d'abord (en retard, puis date, puis priorité). */
export function tachesOuvertes(taches: readonly FlTache[]): FlTache[] {
  const rangPrio = (p: string | null) => (p === "haute" ? 0 : p === "basse" ? 2 : 1);
  return taches
    .filter((t) => !t.done)
    .sort((a, b) => {
      const da = dateIso(a.due) ?? "9999";
      const db = dateIso(b.due) ?? "9999";
      return da.localeCompare(db) || rangPrio(a.priority) - rangPrio(b.priority);
    });
}

/** Tâche en retard (date passée, pas faite). */
export function tacheEnRetard(t: Pick<FlTache, "due" | "done">, now: Date = new Date()): boolean {
  const d = dateIso(t.due);
  return !t.done && !!d && d < isoDuJour(now);
}

/** Les chiffres d'un créateur pour sa carte : collabs ouvertes, tâches ouvertes, prochain rendez-vous. */
export function resumeCreateur(nom: string, collabs: readonly FlCollab[], taches: readonly FlTache[], rdv: readonly FlRdv[], now: Date = new Date()) {
  const siens = <T extends { creator: string }>(l: readonly T[]) => l.filter((x) => x.creator === nom);
  const prochain = rdvAVenir(rdv.filter((r) => (r.who ?? "").split(", ").includes(nom)), 60, now)[0] ?? null;
  return {
    collabs: siens(collabs).filter(collabOuverte).length,
    taches: siens(taches).filter((t) => !t.done).length,
    retard: siens(taches).filter((t) => tacheEnRetard(t, now)).length,
    prochain,
  };
}

/** Nombre compact (12 300 → « 12,3 k »). */
export function nombreCourt(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M`;
  if (n >= 10_000) return `${(n / 1_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} k`;
  return n.toLocaleString("fr-FR");
}

/** État d'un brouillon, pour sa pastille. */
export function etatBrouillon(s: FlBrouillon["statut"]): { label: string; tone: StatusTone } {
  if (s === "valide") return { label: "Validé", tone: "ok" };
  if (s === "refuse") return { label: "Refusé", tone: "closed" };
  return { label: "À valider", tone: "wait" };
}

/** Ce que dit une ligne du journal, en mots simples (page Réglages › Freelances). */
export function actionJournal(action: string, detail?: string | null): string {
  switch (action) {
    case "connexion": return "S'est connecté";
    case "idee": return "A ajouté une idée";
    case "tache": return "A ajouté une tâche";
    case "tache_faite": return "A coché une tâche";
    case "tache_rouverte": return "A rouvert une tâche";
    case "brouillon": return detail === "marque" ? "A écrit un mail pour une marque" : "A écrit un message pour un créateur";
    case "brouillon_valide": return "Brouillon validé";
    case "brouillon_refuse": return "Brouillon refusé";
    case "createurs": return detail ? `Créateurs suivis : ${detail}` : "Plus aucun créateur suivi";
    case "acces_retire": return "Accès retiré";
    case "acces_rendu": return "Accès rendu";
    default: return action;
  }
}

/** Message à montrer pour une erreur des fonctions fl_* / freelance_*. */
export function messageErreurFreelance(err: { code?: string; message?: string } | null | undefined): string {
  const m = err?.message ?? "";
  if (/createur_non_assigne|collab_invalide/.test(m)) return "Ce créateur ne fait pas partie de tes créateurs.";
  if (/destinataire_invalide/.test(m)) return "Cette adresse n'est pas celle d'une marque de tes collabs.";
  if (/texte_invalide/.test(m)) return "Écris un texte (500 caractères au plus).";
  if (/date_invalide/.test(m)) return "Date invalide.";
  if (/deja_traite/.test(m)) return "Déjà traité par quelqu'un d'autre.";
  if (/deja_prise/.test(m)) return "Quelqu'un vient de la prendre.";
  if (/sans_createur/.test(m)) return "Cette tâche n'a pas de créateur : garde-la ou demande à l'agence de la reprendre.";
  if (/pas_un_freelance/.test(m)) return "Ce compte n'est pas un compte freelance.";
  if (err?.code === "42501" || /non_autorise/.test(m)) return "Accès refusé.";
  return "Erreur, réessaie";
}

/** Mot de passe provisoire lisible (sans 0/O ni 1/l), 14 caractères. */
export function motDePasseProvisoire(alea: (n: number) => number = (n) => Math.floor(Math.random() * n)): string {
  const lettres = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
  const chiffres = "23456789";
  let s = "";
  for (let i = 0; i < 10; i++) s += lettres[alea(lettres.length)];
  for (let i = 0; i < 3; i++) s += chiffres[alea(chiffres.length)];
  return `${s}!`;
}

/** Message d'invitation à copier pour le freelance (adresse de l'app, identifiant, mot de passe). */
export function messageInvitation(nom: string, email: string, motDePasse: string, adresse = "https://app.ttpcreators.pro"): string {
  const prenom = nom.trim().split(/\s+/)[0] || "";
  return [
    `Bonjour${prenom ? ` ${prenom}` : ""},`,
    "",
    "Ton accès à TTP Suite est prêt.",
    `Adresse : ${adresse}`,
    `Identifiant : ${email}`,
    `Mot de passe provisoire : ${motDePasse}`,
    "",
    "Change-le à ta première connexion (Compte › Mot de passe).",
  ].join("\n");
}
