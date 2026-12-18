// ============================================================================
// _shared/quiEstCe.ts : « Qui est-ce ? » d'une marque (nouveauté du 18 décembre 2026).
// En haut de la fiche marque et des demandes entrantes : ce que fait l'entreprise, sa taille, et
// si elle a déjà travaillé avec TTP. Rempli par Alfred (outil noter_qui_est_ce) : l'activité en
// mots simples d'après le site de la marque, la taille et la date de création d'après le registre
// officiel (recherche-entreprises.api.gouv.fr). « Déjà avec TTP » se calcule dans l'app.
// Rangé dans le blob agence, clé `quiEstCe` = { [cleMarque]: FicheQui }. Logique PURE, testée.
// ============================================================================

export const CLE_QUI_EST_CE = "quiEstCe";

export type FicheQui = {
  /** Ce que fait l'entreprise, en une phrase simple. */
  activite: string;
  /** « 20 à 49 salariés », d'après le registre. */
  taille?: string | null;
  /** PME, ETI, grande entreprise. */
  categorie?: string | null;
  /** Année de création. */
  creee?: string | null;
  ville?: string | null;
  siren?: string | null;
  site?: string | null;
  /** Société fermée au registre. */
  fermee?: boolean;
  maj: string;
  par?: string | null;
};

/** Même marque, quelle que soit l'écriture : minuscules, sans accents ni ponctuation. */
export function cleMarque(marque: string): string {
  return String(marque ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Tranches d'effectif salarié de l'INSEE. */
const TRANCHES: Record<string, string> = {
  "00": "aucun salarié", "01": "1 ou 2 salariés", "02": "3 à 5 salariés", "03": "6 à 9 salariés",
  "11": "10 à 19 salariés", "12": "20 à 49 salariés", "21": "50 à 99 salariés", "22": "100 à 199 salariés",
  "31": "200 à 249 salariés", "32": "250 à 499 salariés", "41": "500 à 999 salariés", "42": "1 000 à 1 999 salariés",
  "51": "2 000 à 4 999 salariés", "52": "5 000 à 9 999 salariés", "53": "10 000 salariés et plus",
};
const CATEGORIES: Record<string, string> = { PME: "PME", ETI: "ETI", GE: "grande entreprise" };

const s = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const titre = (t: string) => t.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase());

/** La part du registre (une réponse de recherche-entreprises) : taille, catégorie, création, ville. */
export function partRegistre(r: Record<string, unknown>): Pick<FicheQui, "taille" | "categorie" | "creee" | "ville" | "siren" | "fermee"> {
  const siege = (r.siege && typeof r.siege === "object" ? r.siege : {}) as Record<string, unknown>;
  const tranche = s(r.tranche_effectif_salarie ?? siege.tranche_effectif_salarie, 2);
  const cree = s(r.date_creation, 10);
  return {
    taille: TRANCHES[tranche] ?? null,
    categorie: CATEGORIES[s(r.categorie_entreprise, 4)] ?? null,
    creee: /^\d{4}/.test(cree) ? cree.slice(0, 4) : null,
    // « LYON 3E ARRONDISSEMENT » → « Lyon ».
    ville: siege.libelle_commune ? titre(s(siege.libelle_commune, 60).replace(/\s+\d+\s*(er|e)?\s+arrondissement$/i, "")) : null,
    siren: /^\d{9}$/.test(s(r.siren, 9)) ? s(r.siren, 9) : null,
    fermee: r.etat_administratif === "C",
  };
}

/** Lecture prudente de la clé du blob. */
export function lireQuiEstCe(v: unknown): Record<string, FicheQui> {
  const o = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const out: Record<string, FicheQui> = {};
  for (const [k, x] of Object.entries(o)) {
    const r = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const activite = s(r.activite, 200);
    if (!activite && !r.taille) continue;
    const opt = (n: string, max: number) => (typeof r[n] === "string" && s(r[n], max) ? s(r[n], max) : null);
    out[k] = {
      activite,
      taille: opt("taille", 40),
      categorie: opt("categorie", 30),
      creee: opt("creee", 4),
      ville: opt("ville", 60),
      siren: opt("siren", 9),
      site: opt("site", 200),
      fermee: r.fermee === true,
      maj: typeof r.maj === "string" ? r.maj : "",
      par: opt("par", 40),
    };
  }
  return out;
}

export type CollabMarque = { brand: string | null; status?: string | null; step?: number | null; created_at?: string | null };

/** Déjà travaillé avec TTP : les collabs de cette marque qui ne sont pas perdues. */
export function dejaAvecTtp(collabs: readonly CollabMarque[], marque: string): { nombre: number; derniere: string | null } {
  const k = cleMarque(marque);
  const ok = collabs.filter((c) => cleMarque(c.brand ?? "") === k && !/perdu|lost|annul/i.test(String(c.status ?? "")));
  const derniere = ok.map((c) => c.created_at ?? "").filter(Boolean).sort().pop() ?? null;
  return { nombre: ok.length, derniere };
}
