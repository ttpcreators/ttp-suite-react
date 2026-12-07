// ============================================================================
// _shared/radarPool.ts : quels comptes du Scouting le radar (ig-sourcing) relit.
// ----------------------------------------------------------------------------
// Avant (07/12/2026) : 40 comptes par passage, les moins récemment lus d'abord, quel que
// soit leur statut. Avec 16 passages par jour, chaque compte était relu 2 à 3 fois par
// jour, écartés compris, et ces lectures prenaient le quota Meta dont la recherche de
// nouvelles créatrices a besoin. Désormais :
//   1. un compte ajouté au Scouting et jamais lu depuis passe en premier ;
//   2. « écarté » : jamais relu ;
//   3. les autres : au plus une fois tous les 7 jours (à contacter, en discussion, signé
//      d'abord, puis en observation ou sans statut), les plus anciens d'abord ;
//   4. un compte en erreur (privé, introuvable) attend aussi 7 jours avant un nouvel essai.
// Logique pure (ni Supabase ni Meta) : testée par radarPool.test.ts.
// ============================================================================

export const RELIRE_POOL_JOURS = 7;
const JOUR = 86_400_000;

/** Statuts du Scouting relus en priorité (une piste en cours). */
const SUIVIS = new Set(["contacter", "discussion", "signe"]);

export type ComptePool = {
  /** @ Instagram en minuscules. */
  username: string;
  /** Date d'ajout au Scouting (creator_pool.created_at). */
  ajoute: string | null;
  /** Statut du Scouting (poolTracking[id].status) ; absent = observation. */
  statut: string | null;
};

export type LectureConnue = { scanned_at: string | null; at: string | null; why: string | null } | undefined;

const ms = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};

/**
 * Dernier essai du radar sur ce compte : sa dernière lecture réussie (scanned_at), ou, si la
 * dernière lecture a échoué (why), la date de cet échec.
 */
export function dernierEssai(k: LectureConnue): number | null {
  if (!k) return null;
  const lu = ms(k.scanned_at);
  const echec = k.why ? ms(k.at) : null;
  if (lu === null) return echec;
  if (echec === null) return lu;
  return Math.max(lu, echec);
}

/**
 * Comptes du Scouting à relire ce passage, dans l'ordre, `max` au plus. Un même compte
 * présent deux fois n'est pris qu'une fois (le premier statut non écarté l'emporte).
 */
export function choisirPool(
  comptes: ComptePool[],
  connu: (u: string) => LectureConnue,
  exclus: Set<string>,
  max: number,
  now = Date.now(),
  jours = RELIRE_POOL_JOURS,
): string[] {
  // Un @ présent deux fois : écarté seulement si toutes ses fiches le sont.
  const parCompte = new Map<string, ComptePool>();
  for (const c of comptes) {
    const u = (c.username ?? "").trim().toLowerCase();
    if (!u || exclus.has(u)) continue;
    const avant = parCompte.get(u);
    if (!avant || (avant.statut ?? "") === "ecarte") parCompte.set(u, { ...c, username: u });
  }
  const delai = jours * JOUR;
  const candidats: { u: string; rang: number; essai: number }[] = [];
  for (const c of parCompte.values()) {
    const statut = (c.statut ?? "").trim().toLowerCase();
    if (statut === "ecarte") continue;
    const k = connu(c.username);
    const essai = dernierEssai(k);
    const ajout = ms(c.ajoute);
    // Jamais lu depuis l'ajout (ni réussi, ni en échec) : en tête.
    const jamaisDepuisAjout = essai === null || (ajout !== null && essai < ajout);
    if (jamaisDepuisAjout) {
      candidats.push({ u: c.username, rang: 0, essai: essai ?? -Infinity });
      continue;
    }
    if (now - essai < delai) continue; // lu il y a moins de 7 jours
    candidats.push({ u: c.username, rang: SUIVIS.has(statut) ? 1 : 2, essai });
  }
  candidats.sort((a, b) => a.rang - b.rang || a.essai - b.essai || a.u.localeCompare(b.u));
  return candidats.slice(0, Math.max(0, max)).map((c) => c.u);
}
