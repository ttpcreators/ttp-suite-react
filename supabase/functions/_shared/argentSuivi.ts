// ============================================================================
// _shared/argentSuivi.ts : l'argent qu'on ne doit jamais oublier (demande de Marc, 1er décembre
// 2026 : « qu'Alfred n'oublie pas les paiements, car moi je vais peut-être oublier »).
// Les collabs publiées sans facture, et les factures restées en brouillon. Les factures en
// retard et les reversements dus viennent des outils factures et reversements (mêmes calculs
// que l'app). Logique PURE, testée par argentSuivi.test.ts.
// ============================================================================

type J = Record<string, unknown>;
const plie = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const jours = (depuis: unknown, maintenant: number) => {
  const t = Date.parse(String(depuis ?? ""));
  return Number.isFinite(t) ? Math.floor((maintenant - t) / 86400000) : 0;
};

/** Collab arrivée à « Publication » (étape 6) ou plus loin, sans facture (ni reliée, ni même marque et créateur). */
export function collabsSansFacture(collabs: J[], factures: J[], maintenant = Date.now()): { collab: J; jours: number }[] {
  const vivantes = factures.filter((f) => plie(f.status) !== "annulee");
  return collabs
    .filter((c) => (Number(c.step) || 1) >= 6 && !/perdu|annul/i.test(String(c.status ?? "")))
    .filter((c) => !vivantes.some((f) => (f.collab_id && f.collab_id === c.id) || (plie(f.party).includes(plie(c.brand)) && plie(c.brand) && plie(f.creator) === plie(c.creator))))
    .map((c) => ({ collab: c, jours: jours(c.updated_at, maintenant) }))
    .sort((a, b) => b.jours - a.jours);
}

/** Factures restées en brouillon depuis plus de `delai` jours. */
export function brouillonsOublies(factures: J[], maintenant = Date.now(), delai = 2): { facture: J; jours: number }[] {
  return factures
    .filter((f) => plie(f.status) === "brouillon")
    .map((f) => ({ facture: f, jours: jours(f.created_at, maintenant) }))
    .filter((x) => x.jours > delai)
    .sort((a, b) => b.jours - a.jours);
}

export function texteArgent(o: { sansFacture: { collab: J; jours: number }[]; brouillons: { facture: J; jours: number }[]; retard: string; reversements: string }): string {
  const out = ["# L'argent à suivre (tout, sans plafond)"];
  out.push("\n## Collabs publiées sans facture");
  if (!o.sansFacture.length) out.push("Aucune.");
  for (const x of o.sansFacture.slice(0, 20)) out.push(`- ${x.collab.brand} × ${x.collab.creator} · étape ${x.collab.step} · ${x.jours} j sans facture [collab ${x.collab.id}]`);
  out.push("\n## Factures restées en brouillon");
  if (!o.brouillons.length) out.push("Aucune.");
  for (const x of o.brouillons.slice(0, 20)) out.push(`- ${x.facture.ref || "sans numéro"} · ${x.facture.party} · ${x.facture.amount ?? ""} · ${x.jours} j`);
  out.push(`\n## Factures en retard\n${o.retard.trim() || "Aucune."}`);
  out.push(`\n## Reversements dus aux créateurs\n${o.reversements.trim() || "Aucun."}`);
  return out.join("\n");
}
