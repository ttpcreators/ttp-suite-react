import type { EssaiIg } from "../../supabase/functions/_shared/igConnexion.ts";
import type { AFaire } from "./creatorAccueil";
import type { EtatPush } from "./notifIncitation";

/**
 * Arrivée d'un créateur (logique PURE, testée) : la liste « Pour bien démarrer » de son accueil.
 * Les cases se cochent d'après ses données, jamais à la main. Voir docs/PARCOURS.md, lot 3.
 */

// ── Ses informations ─────────────────────────────────────────────────────────
/** Ce qu'il faut pour ses contrats et ses factures. Le SIREN peut attendre (décision de Marc). */
export const CHAMPS_DEPART = ["phone", "address", "siren"] as const;
export type ChampDepart = (typeof CHAMPS_DEPART)[number];
type Fiche = Partial<Record<ChampDepart, string | null | undefined>>;

const vide = (v: string | null | undefined) => {
  const s = (v ?? "").trim();
  return !s || s === "—" || s === "-";
};

export const infosManquantes = (f: Fiche): ChampDepart[] => CHAMPS_DEPART.filter((k) => vide(f[k]));

/** 9 chiffres (SIREN) ou 14 (SIRET), espaces permis ; vide accepté. */
export function sirenValide(v: string): boolean {
  const s = v.replace(/[\s.]/g, "");
  return !s || /^(\d{9}|\d{14})$/.test(s);
}

/** Ce qui part en base : les champs qui manquaient et qu'il a remplis. Jamais un champ déjà rempli, jamais un vide. */
export function patchDepart(fiche: Fiche, saisie: Fiche): Partial<Record<ChampDepart, string>> {
  const patch: Partial<Record<ChampDepart, string>> = {};
  for (const k of infosManquantes(fiche)) if (!vide(saisie[k])) patch[k] = (saisie[k] ?? "").trim();
  return patch;
}

// ── Qui voit la liste ────────────────────────────────────────────────────────
/** Jamais eu de collab : aucune collab (sauf une négociation perdue), aucun brief, aucune facture. */
export function jamaisDeCollab(x: {
  collabs: readonly { status: string | null }[];
  briefs: readonly unknown[];
  invoices: readonly unknown[];
}): boolean {
  return x.briefs.length === 0 && x.invoices.length === 0 && !x.collabs.some((c) => c.status !== "perdue");
}

// ── Les étapes ───────────────────────────────────────────────────────────────
export type EtapeId = "infos" | "instagram" | "notifications" | "mediakit" | "collab";
/** « attente » : rien à faire pour lui (l'agence, Meta ou une marque). */
export type EtatEtape = "fait" | "a_faire" | "attente";
export type EtapeDepart = {
  id: EtapeId;
  etat: EtatEtape;
  /** Informations : ce qui manque. */
  manque?: ChampDepart[];
  /** Instagram : le dernier essai a échoué, on lui propose d'abord les autres étapes. */
  echec?: boolean;
  /** Notifications : iPhone hors écran d'accueil (installer d'abord), ou bloquées dans le téléphone. */
  push?: "installer" | "bloquees";
};

/** Échecs que l'agence ou Meta doit régler : réessayer ne sert à rien. */
const ATTENTE_AGENCE = new Set(["pas_autorise", "agence"]);

export function etapesDepart(x: {
  fiche: Fiche;
  ig: { ouvert: boolean; lie: boolean; essais: readonly EssaiIg[] };
  /** null : pas cet appareil (aperçu de l'agence), l'étape n'est pas montrée. */
  push: EtatPush | null;
  /** Il a touché « Désactiver » sur cet appareil : on respecte son choix. */
  pushCoupees: boolean;
  mediakitEnLigne: boolean;
}): EtapeDepart[] {
  const out: EtapeDepart[] = [];
  const manque = infosManquantes(x.fiche);
  out.push({ id: "infos", etat: manque.some((k) => k !== "siren") ? "a_faire" : "fait", manque });

  if (x.ig.lie) out.push({ id: "instagram", etat: "fait" });
  else if (x.ig.ouvert) {
    const d = x.ig.essais[0];
    const echec = !!d && !d.ok;
    out.push({ id: "instagram", etat: echec && ATTENTE_AGENCE.has(String(d.raison ?? "")) ? "attente" : "a_faire", echec });
  }

  if (x.push === "enabled" || x.push === "dans-app") out.push({ id: "notifications", etat: "fait" });
  else if (x.push === "denied") out.push({ id: "notifications", etat: "attente", push: "bloquees" });
  else if (x.push === "needs-install") out.push({ id: "notifications", etat: "a_faire", push: "installer" });
  else if (x.push === "default" || (x.push === "disabled" && !x.pushCoupees)) out.push({ id: "notifications", etat: "a_faire" });

  out.push({ id: "mediakit", etat: x.mediakitEnLigne ? "fait" : "attente" });
  out.push({ id: "collab", etat: "attente" });
  return out;
}

/** L'étape mise en avant : la première à faire ; une connexion qui vient d'échouer passe en dernier. */
export function prochaineDepart(etapes: readonly EtapeDepart[]): EtapeDepart | null {
  const f = etapes.filter((e) => e.etat === "a_faire");
  return f.find((e) => !e.echec) ?? f[0] ?? null;
}

/**
 * La carte du haut : d'abord ce qui presse (en retard ou d'ici 2 jours), puis la liste de départ,
 * puis le reste ; sinon son media kit à partager s'il est en ligne.
 */
export function carteDepart(etapes: readonly EtapeDepart[], aFaire: readonly AFaire[], mediakitEnLigne: boolean):
  | { type: "tache"; tache: AFaire }
  | { type: "depart"; etape: EtapeDepart }
  | { type: "partage" }
  | null {
  const t = aFaire[0];
  if (t?.type === "etape" && t.etape.days != null && t.etape.days <= 2) return { type: "tache", tache: t };
  const etape = prochaineDepart(etapes);
  if (etape) return { type: "depart", etape };
  if (t) return { type: "tache", tache: t };
  return mediakitEnLigne ? { type: "partage" } : null;
}

/** Les stats du mois attendent qu'il ait essayé de connecter son Instagram : elles arriveront peut-être seules. */
export function aFairePourDepart(etapes: readonly EtapeDepart[], aFaire: readonly AFaire[]): AFaire[] {
  const ig = etapes.find((e) => e.id === "instagram");
  if (ig?.etat !== "a_faire" || ig.echec) return [...aFaire];
  return aFaire.filter((x) => !(x.type === "etape" && x.etape.kind === "stats"));
}

/** La phrase du haut : clé française, {name} et {a} remplis à l'affichage. */
export function phraseDepart(etapes: readonly EtapeDepart[]): string {
  if (etapes.some((e) => e.etat === "a_faire")) return "Bienvenue {name}. Il te reste {a} à faire.";
  return etapes.some((e) => e.id === "mediakit" && e.etat === "fait")
    ? "Tout est prêt, {name}. Il ne manque que {a}."
    : "C'est bon de ton côté, {name}. {a} ton media kit.";
}
