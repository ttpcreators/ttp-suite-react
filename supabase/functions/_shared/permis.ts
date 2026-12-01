// ============================================================================
// _shared/permis.ts : le permis à points d'Alfred (demande de Marc, 1er décembre 2026). Pour
// chaque famille de propositions (relance de facture, réponse à une marque, prospection…), ce que
// Marc en a fait sur 30 jours : validées telles quelles, écartées. Une famille sans faute atteint
// le permis : Alfred PROPOSE alors à Marc une délégation permanente pour elle (« Ce que Marc te
// délègue »). Rien ne s'ouvre tout seul : c'est Marc qui dit oui, et la première erreur la reprend.
// Logique PURE, testée par permis.test.ts.
// ============================================================================

export type Proposition = { type: string; contexte?: string | null; cible?: string | null; statut: string };
export type Famille = { famille: string; envoyees: number; ecartees: number; enAttente: number };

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
    const x = par.get(f) ?? { famille: f, envoyees: 0, ecartees: 0, enAttente: 0 };
    if (p.statut === "envoye") x.envoyees++;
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
    lignes.push(`- ${f.famille} : ${f.envoyees} validée(s), ${f.ecartees} écartée(s) (${taux} %)${f.enAttente ? `, ${f.enAttente} en attente` : ""}${f.permis ? " · PERMIS ATTEINT : proposer à Marc une délégation permanente" : ""}`);
  }
  lignes.push("", `Permis : au moins ${PERMIS.envoyees} validées et moins de ${Math.round(PERMIS.tauxEcart * 100)} % écartées. « Écartée » compte aussi une proposition remplacée par une version corrigée. Rien ne s'ouvre sans le oui de Marc, et la première erreur reprend la délégation.`);
  return lignes.join("\n");
}
