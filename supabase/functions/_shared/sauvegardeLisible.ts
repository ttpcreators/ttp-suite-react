// ============================================================================
// _shared/sauvegardeLisible.ts : le contenu du fichier Excel de la semaine (fonction
// sauvegarde-semaine). Logique pure, testée par sauvegardeLisible.test.ts.
// ----------------------------------------------------------------------------
// Demande de Marc (13 décembre 2026, idée 7) : chaque semaine, les créateurs, les collabs
// et les factures dans un fichier qu'il peut ouvrir. Trois onglets, titres en français,
// statuts écrits en clair, montants en euros et vraies dates. La sauvegarde mensuelle
// (monthly-backup) garde tout le reste, en brut.
// ============================================================================

import type { Cellule, Feuille } from "./xlsx.ts";
import { parseAmountStrict } from "./controle.ts";
import { ETAPES } from "./dossierCreateur.ts";

export type Ligne = Record<string, unknown>;

/** Clé du blob agence : état du dernier passage du lundi (lu par Paramètres). */
export const SAUVEGARDE_SEMAINE_KEY = "sauvegardeSemaine";
/** Dossier Drive, sous « TTP Suite · Sauvegardes ». */
export const DOSSIER_SEMAINE = "Chaque semaine";
/** Fichier remplacé chaque semaine, à côté des fichiers datés. */
export const FICHIER_A_JOUR = "ttp-lisible-a-jour.xlsx";

/** Colonnes lues en base (pas les gros champs : stats, media kit, chiffres des réseaux). */
export const COLONNES = {
  creators: "id, name, handle, status, niche, platform, followers, commission, exclu, email, email_pro, phone, ville, address, siren, instagram, tiktok, lang, created_at",
  collabs: "id, brand, creator, title, deliverables, cachet, step, status, contact, note, created_at, updated_at",
  invoices: "id, ref, party, creator, amount, date, status, paid_at, collab_id, created_at",
} as const;

export type EtatSemaine = {
  at: string;
  ok: boolean;
  /** « ok », raison du refus de Drive, ou « google_non_connecte ». */
  drive: string;
  lignes: { createurs: number; collabs: number; factures: number };
  /** Listes lues en partie seulement (le fichier le dit, la ligne de Paramètres aussi). */
  incompletes?: string[];
};

const txt = (v: unknown): string => (v == null ? "" : String(v)).replace(/\s+/g, " ").trim();
const majuscule = (s: string): string => (s ? s.charAt(0).toLocaleUpperCase("fr") + s.slice(1) : s);

/** « 2026-12-14 » → « ttp-lisible-2026-12-14.xlsx ». */
export function nomFichierSemaine(jour: string): string {
  return `ttp-lisible-${jour}.xlsx`;
}

/** Un montant écrit en texte (« 1 500 € ») devient un nombre ; sinon le texte reste. */
function euros(v: unknown): Cellule {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = txt(v);
  if (!t) return null;
  const n = parseAmountStrict(t);
  return n == null ? t : n;
}

const STATUT_COLLAB: Record<string, string> = { active: "En cours", gagnee: "Gagnée", perdue: "Perdue", archivee: "Archivée" };
const STATUT_FACTURE: Record<string, string> = { brouillon: "Brouillon", envoye: "Envoyée", envoyee: "Envoyée", payee: "Payée", retard: "En retard", annulee: "Annulée" };

/** « 4/11 · Tournage » ; une étape hors de 1 à 11 reste un nombre écrit. */
export function etapeCollab(step: unknown): string {
  const n = Number(step);
  if (!Number.isInteger(n) || n < 1 || n > ETAPES.length) return txt(step);
  return `${n}/${ETAPES.length} · ${ETAPES[n - 1]}`;
}

const parNom = (a: Ligne, b: Ligne) => txt(a.name).localeCompare(txt(b.name), "fr", { sensitivity: "base" });
const plusRecent = (cle: string) => (a: Ligne, b: Ligne) => txt(b[cle]).localeCompare(txt(a[cle]));

/** Les trois onglets du fichier. Les listes reçues ne sont pas modifiées. */
export function feuillesLisibles(d: { createurs: readonly Ligne[]; collabs: readonly Ligne[]; factures: readonly Ligne[] }): Feuille[] {
  const marqueDe = new Map(d.collabs.map((c) => [txt(c.id), txt(c.brand)]));
  return [
    {
      nom: "Créateurs",
      colonnes: [
        { titre: "Nom", largeur: 24 }, { titre: "Pseudo", largeur: 20 }, { titre: "Statut", largeur: 12 },
        { titre: "Niche", largeur: 16 }, { titre: "Plateforme", largeur: 14 }, { titre: "Abonnés", largeur: 12 },
        { titre: "Commission", largeur: 12 }, { titre: "Exclusivité", largeur: 11 }, { titre: "E-mail", largeur: 28 },
        { titre: "E-mail pro", largeur: 28 }, { titre: "Téléphone", largeur: 16 }, { titre: "Ville", largeur: 16 },
        { titre: "Adresse", largeur: 32 }, { titre: "SIREN", largeur: 14 }, { titre: "Instagram", largeur: 22 },
        { titre: "TikTok", largeur: 22 }, { titre: "Langue", largeur: 8 }, { titre: "Ajouté le", type: "date", largeur: 12 },
      ],
      lignes: [...d.createurs].sort(parNom).map((c) => [
        txt(c.name), txt(c.handle), majuscule(txt(c.status)), txt(c.niche), txt(c.platform), txt(c.followers),
        txt(c.commission), c.exclu === true ? "Oui" : "", txt(c.email), txt(c.email_pro), txt(c.phone), txt(c.ville),
        txt(c.address), txt(c.siren), txt(c.instagram), txt(c.tiktok), txt(c.lang).toUpperCase(), txt(c.created_at),
      ]),
    },
    {
      nom: "Collabs",
      colonnes: [
        { titre: "Marque", largeur: 22 }, { titre: "Créateur", largeur: 22 }, { titre: "Titre", largeur: 28 },
        { titre: "Livrables", largeur: 32 }, { titre: "Cachet", type: "euros", largeur: 14 }, { titre: "Étape", largeur: 26 },
        { titre: "Statut", largeur: 11 }, { titre: "Contact", largeur: 24 }, { titre: "Note", largeur: 40 },
        { titre: "Créée le", type: "date", largeur: 12 }, { titre: "Mise à jour", type: "date", largeur: 12 },
      ],
      lignes: [...d.collabs].sort(plusRecent("created_at")).map((c) => [
        txt(c.brand), txt(c.creator), txt(c.title), txt(c.deliverables), euros(c.cachet), etapeCollab(c.step),
        STATUT_COLLAB[txt(c.status)] ?? majuscule(txt(c.status)), txt(c.contact), txt(c.note), txt(c.created_at), txt(c.updated_at),
      ]),
    },
    {
      nom: "Factures",
      colonnes: [
        { titre: "Numéro", largeur: 14 }, { titre: "Client", largeur: 26 }, { titre: "Créateur", largeur: 22 },
        { titre: "Montant", type: "euros", largeur: 14 }, { titre: "Date", type: "date", largeur: 12 },
        { titre: "Statut", largeur: 11 }, { titre: "Payée le", type: "date", largeur: 12 }, { titre: "Collab", largeur: 22 },
      ],
      lignes: [...d.factures].sort(plusRecent("created_at")).map((f) => [
        txt(f.ref), txt(f.party), txt(f.creator), euros(f.amount), txt(f.date),
        STATUT_FACTURE[txt(f.status)] ?? majuscule(txt(f.status)), txt(f.paid_at), marqueDe.get(txt(f.collab_id)) ?? "",
      ]),
    },
  ];
}

/** Ligne de Paramètres sous « Sauvegarde de la semaine ». */
export function ligneEtatSemaine(e: unknown, fmtJour: (iso: string) => string): { texte: string; echec: boolean } {
  const s = e && typeof e === "object" ? (e as Partial<EtatSemaine>) : null;
  if (!s?.at) return { texte: "Premier fichier lundi prochain.", echec: false };
  const quand = fmtJour(s.at);
  if (!s.ok) {
    const raison = s.drive === "google_non_connecte" ? "Google n'est pas connecté" : s.drive === "autorisation_manquante" ? "Drive n'est pas autorisé" : "Drive n'a pas répondu";
    return { texte: `Lundi ${quand} : fichier pas rangé dans Drive (${raison}).`, echec: true };
  }
  const l = s.lignes ?? { createurs: 0, collabs: 0, factures: 0 };
  const manque = s.incompletes?.length ? ` · incomplet : ${s.incompletes.join(", ")}` : "";
  return { texte: `Dernier fichier : ${quand} · ${l.createurs} créateurs, ${l.collabs} collabs, ${l.factures} factures${manque}`, echec: !!s.incompletes?.length };
}
