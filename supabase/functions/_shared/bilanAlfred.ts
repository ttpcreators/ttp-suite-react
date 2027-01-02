// ============================================================================
// _shared/bilanAlfred.ts : ce qu'Alfred a fait gagner dans la semaine (demande de Marc, 1er
// décembre 2026, lot H) : le temps (chaque action réussie compte un temps estimé, prudent) et
// l'argent encaissé après une relance qu'il a préparée. Logique PURE, testée.
// ============================================================================

import { amountOf } from "./reversements.ts";

/** Minutes que Marc aurait passées à le faire lui même (estimations prudentes). */
export const MINUTES: Record<string, number> = {
  creer_brouillon_mail: 8, preparer_devis: 15, preparer_contrat: 30, preparer_facture: 8,
  creer_tache: 2, cocher_tache: 1, modifier_element: 2, creer_element: 2, avancer_collab: 3,
  noter_echange_contact: 2, ajouter_contact: 3, memoire_createur: 2, noter_droits: 3,
  creer_evenement: 3, prevenir_createur: 4, brouillon_post_instagram: 10, creer_espace_createur: 10, completer_fiche: 5, remplir_mediakit: 20, signer_document: 5, ouvrir_deal: 20, noter_visio: 10, noter_candidature: 15, noter_echange_createur: 5, ranger_ventes: 5, preparer_page_vente: 20, modifier_page_vente: 5, lire_mail: 1, rechercher_mails: 1,
};

export type AppelOk = { tool: string; summary?: string | null; at: string };
export type FacturePayee = { party?: unknown; amount?: unknown; paid_at?: unknown; ref?: unknown };

const plie = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function bilanSemaine(appels: AppelOk[], payees: FacturePayee[]) {
  let minutes = 0;
  const par = new Map<string, number>();
  for (const a of appels) {
    const m = MINUTES[a.tool];
    if (!m) continue;
    minutes += m;
    par.set(a.tool, (par.get(a.tool) ?? 0) + 1);
  }
  // Encaissé après une relance d'Alfred : une facture payée dont la marque a reçu de lui un brouillon
  // de relance (objet ou texte : relance, facture, paiement) dans les 30 jours avant le paiement.
  const relances = appels.filter((a) => a.tool === "creer_brouillon_mail" && /relance|facture|paiement|reglement/.test(plie(a.summary)));
  const recuperes: { marque: string; montant: number; ref: string }[] = [];
  for (const f of payees) {
    const marque = plie(f.party);
    const paye = Date.parse(String(f.paid_at ?? ""));
    if (marque.length < 3 || !Number.isFinite(paye)) continue;
    const vue = relances.some((r) => plie(r.summary).includes(marque) && paye - Date.parse(r.at) >= 0 && paye - Date.parse(r.at) <= 30 * 86400000);
    if (vue) recuperes.push({ marque: String(f.party), montant: amountOf(f.amount) || 0, ref: String(f.ref ?? "") });
  }
  return { minutes, par: [...par.entries()].sort((a, b) => b[1] - a[1]), recuperes };
}

const NOMS: Record<string, string> = {
  creer_brouillon_mail: "mails préparés", preparer_devis: "devis", preparer_contrat: "contrats", preparer_facture: "factures préparées",
  creer_tache: "tâches créées", cocher_tache: "tâches cochées", modifier_element: "mises à jour dans l'app", creer_element: "fiches créées",
  avancer_collab: "collabs avancées", noter_echange_contact: "échanges notés", ajouter_contact: "contacts ajoutés", memoire_createur: "infos créateurs",
  noter_droits: "droits notés", creer_evenement: "rendez-vous", prevenir_createur: "notifications aux créateurs",
  brouillon_post_instagram: "posts Instagram préparés", creer_espace_createur: "espaces créateurs", completer_fiche: "fiches complétées", remplir_mediakit: "media kits remplis", signer_document: "documents signés", ouvrir_deal: "deals ouverts ou avancés", noter_visio: "visios notées", noter_candidature: "candidatures lues", noter_echange_createur: "échanges avec les créateurs notés", ranger_ventes: "passages sur le pipeline", preparer_page_vente: "pages de vente préparées", modifier_page_vente: "pages de vente modifiées", lire_mail: "mails lus", rechercher_mails: "recherches de mails",
};

export function texteBilan(b: ReturnType<typeof bilanSemaine>): string {
  const h = Math.floor(b.minutes / 60);
  const m = b.minutes % 60;
  const total = b.recuperes.reduce((t, r) => t + r.montant, 0);
  return [
    `# Ce qu'Alfred t'a fait gagner (7 derniers jours)`,
    `Temps : environ ${h} h ${String(m).padStart(2, "0")} (estimation prudente, action par action).`,
    ...b.par.slice(0, 6).map(([t, n]) => `- ${n} ${NOMS[t] ?? t}`),
    b.recuperes.length
      ? `Argent : ${Math.round(total).toLocaleString("fr-FR")} € encaissés après une relance qu'il a préparée (${b.recuperes.map((r) => `${r.marque}${r.ref ? ` ${r.ref}` : ""}`).slice(0, 4).join(", ")}).`
      : "Argent : aucun paiement cette semaine après une de ses relances.",
  ].join("\n");
}
