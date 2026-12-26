// ============================================================================
// _shared/permis.ts : le permis à points d'Alfred (demande de Marc, 1er décembre 2026). Pour
// chaque famille de propositions (relance de facture, réponse à une marque, prospection…), ce que
// Marc en a fait sur 30 jours : validées telles quelles, écartées. Une famille sans faute atteint
// le permis : ses cartes sont fiables, Marc peut les valider en lot. Décision de Marc du 23/12/2026 :
// « rien sans mon oui », donc le permis n'ouvre plus aucun envoi seul (avant : une délégation).
// Logique PURE, testée par permis.test.ts.
// ============================================================================

export type Proposition = { type: string; contexte?: string | null; cible?: string | null; statut: string; id?: string; traite_le?: string | null; /** Écartée sans faute (remplacée, déjà faite, périmée) : ne compte pas. */ rangee?: boolean };
export type Famille = { famille: string; envoyees: number; ecartees: number; enAttente: number; rangees: number };

/** Les raisons d'un agent (ecarter_proposition) qui disent une vraie erreur ou un refus de Marc. */
const FAUTES = ["corrigee_par_marc", "refusee_par_marc", "erreur"];

/**
 * Marque les propositions écartées sans faute (relevé du 26 décembre 2026 : sur 106 écartées en
 * 30 jours, 24 seulement étaient un refus de Marc ou une erreur, le reste des versions remplacées ;
 * aucun permis ne pouvait être atteint). Compte comme faute : ce que Marc a refusé ou modifié lui même (journal
 * « marc_ecarte », au même moment), et ce qu'Alfred a retiré pour erreur ou sur sa demande.
 * `retraits` : les appels ecarter_proposition réussis (mcp_log.summary) ; `refus` : le journal.
 */
export function trierEcarts(ps: Proposition[], retraits: (string | null)[], refus: { cree_le: string; detail: string | null }[]): Proposition[] {
  const raisons = new Map<string, string>();
  for (const s of retraits) {
    const id = /[0-9a-f]{8}(?=[0-9a-f-]*)/i.exec(s ?? "")?.[0]?.toLowerCase();
    const r = /"raison"\s*:\s*"([a-z_]+)/.exec(s ?? "")?.[1];
    if (id && r) raisons.set(id, r);
  }
  const deMarc = refus.filter((r) => !/\(via Claude\)/.test(r.detail ?? "")).map((r) => ({ quand: Date.parse(r.cree_le), detail: r.detail ?? "" }));
  return ps.map((p) => {
    if (p.statut !== "ecarte") return p;
    const raison = raisons.get(String(p.id ?? "").slice(0, 8).toLowerCase());
    if (raison) return { ...p, rangee: !FAUTES.includes(raison) };
    const quand = Date.parse(String(p.traite_le ?? ""));
    const parMarc = deMarc.some((r) => Math.abs(r.quand - quand) < 5000 && (!p.cible || r.detail.includes(p.cible)));
    return { ...p, rangee: !parMarc };
  });
}

const plie = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** La famille d'une proposition, d'après son type et son contexte. */
export function familleDe(p: Proposition): string {
  const t = plie(p.type);
  const c = plie(`${p.contexte ?? ""} ${p.cible ?? ""}`);
  if (t === "whatsapp") return "message WhatsApp";
  if (t === "linkedin") return "message LinkedIn";
  if (t === "instagram") return "DM Instagram";
  if (t === "alerte") return /facture/.test(c) ? "facture à créer" : "action dans l'app";
  if (/prospection/.test(c)) return "prospection";
  if (/relance/.test(c) && /(facture|paiement|reglement|impaye)/.test(c)) return "relance de facture";
  if (/relance/.test(c)) return "relance d'une marque";
  if (/createur|talent@/.test(c)) return "mail à un créateur";
  return "réponse à une marque";
}

export const PERMIS = { envoyees: 20, tauxEcart: 0.1 };

export function permisParFamille(ps: Proposition[]): (Famille & { permis: boolean })[] {
  const par = new Map<string, Famille>();
  for (const p of ps) {
    const f = familleDe(p);
    const x = par.get(f) ?? { famille: f, envoyees: 0, ecartees: 0, enAttente: 0, rangees: 0 };
    if (p.statut === "envoye") x.envoyees++;
    else if (p.statut === "ecarte" && p.rangee) x.rangees++;
    else if (p.statut === "ecarte") x.ecartees++;
    else x.enAttente++;
    par.set(f, x);
  }
  return [...par.values()]
    .map((f) => ({ ...f, permis: f.envoyees >= PERMIS.envoyees && f.ecartees / Math.max(1, f.envoyees + f.ecartees) < PERMIS.tauxEcart }))
    .sort((a, b) => b.envoyees - a.envoyees);
}

export function textePermis(fs: (Famille & { permis: boolean })[], jours: number): string {
  if (!fs.length) return `Aucune proposition sur ${jours} jours.`;
  const lignes = [`# Le permis à points d'Alfred (${jours} derniers jours)`];
  for (const f of fs) {
    const total = f.envoyees + f.ecartees;
    const taux = total ? Math.round((f.ecartees / total) * 100) : 0;
    lignes.push(`- ${f.famille} : ${f.envoyees} validée(s), ${f.ecartees} écartée(s) (${taux} %)${f.rangees ? `, ${f.rangees} remplacée(s) ou déjà faite(s)` : ""}${f.enAttente ? `, ${f.enAttente} en attente` : ""}${f.permis ? " · PERMIS ATTEINT : fiable, à valider en lot" : ""}`);
  }
  lignes.push("", `Permis : au moins ${PERMIS.envoyees} validées et moins de ${Math.round(PERMIS.tauxEcart * 100)} % écartées. « Écartée » : refusée ou modifiée par Marc, ou retirée pour une erreur ; une carte remplacée par une version à jour, déjà faite ou périmée ne compte pas. Rien ne part sans le oui de Marc, permis ou pas (décision du 23 décembre 2026) : ne propose pas d'envoyer seul.`);
  return lignes.join("\n");
}
