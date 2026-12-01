// ============================================================================
// _shared/dossierCreateur.ts : tout sur un créateur en un seul appel (demande de Marc, 1er
// décembre 2026 : Alfred fait le relais entre les marques et les créateurs à sa place, il doit
// avoir le bon contexte avant chaque message). Miroir de dossier.ts (les marques) : ce qu'il
// aime ou refuse, ses collabs en cours et leur étape, ses briefs ouverts, ses tâches, ses
// rendez-vous et dates de publication à venir, ses derniers mails. Lecture en base seulement.
// Mise en forme PURE, testée par dossierCreateur.test.ts.
// ============================================================================

type J = Record<string, unknown>;

export type DossierCreateur = {
  nom: string;
  fiche: J;
  memoire: J[];
  collabs: J[];
  briefs: J[];
  taches: J[];
  rdv: J[];
  echanges: J[];
  /** Faux pour un membre : ni cachet ni commission. */
  fondateur?: boolean;
};

const s = (v: unknown, n = 120) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const jour = (v: unknown) => {
  const d = s(v, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return "";
  const [, m, j] = d.split("-");
  return `${Number(j)}/${m}`;
};
const ETAPES = ["Signature", "Brief transmis", "Concept validé", "Tournage", "Validation marque", "Publication", "Stats à 7 jours", "Facture envoyée", "Paiement marque reçu", "Créateur payé", "Bilan"];

/** REFUS et PRÉFÉRENCE d'abord (à relire avant toute proposition), puis le reste, du plus récent au plus ancien. */
export function memoireTriee(m: J[]): J[] {
  const rang = (x: J) => (/^\s*REFUS\b/i.test(s(x.info, 20)) ? 0 : /^\s*PR[ÉE]F[ÉE]RENCE\b/i.test(s(x.info, 20)) ? 1 : 2);
  return [...m].sort((a, b) => rang(a) - rang(b));
}

export function texteDossierCreateur(d: DossierCreateur): string {
  const f = d.fiche;
  const tete = [s(f.handle, 40) && `@${s(f.handle, 40).replace(/^@/, "")}`, s(f.niche, 40), s(f.status, 20), f.lang === "en" ? "écrit en ANGLAIS" : "écrit en français", f.exclu ? "exclusivité" : ""].filter(Boolean);
  const out = [`# Dossier ${d.nom}`, tete.join(" · ")];
  const adresses = [s(f.email, 80), s(f.email_pro, 80)].filter(Boolean);
  if (adresses.length) out.push(`Adresses : ${adresses.join(", ")}`);
  if (d.fondateur !== false && f.commission) out.push(`Commission : ${s(f.commission, 20)} (interne, jamais au créateur)`);

  out.push("\n## Ce qu'il aime ou refuse, et sa mémoire");
  if (!d.memoire.length) out.push("Rien de noté.");
  for (const m of memoireTriee(d.memoire).slice(0, 10)) out.push(`- ${s(m.info, 160)}${m.date || m.cree_le ? ` (${jour(m.date) || jour(m.cree_le)})` : ""}`);

  out.push("\n## Collabs en cours");
  const actives = d.collabs.filter((c) => (Number(c.step) || 1) < 11 && !/perdu|termin|annul/i.test(s(c.status, 20)));
  if (!actives.length) out.push("Aucune.");
  for (const c of actives.slice(0, 8)) {
    const e = Math.max(1, Math.min(11, Number(c.step) || 1));
    out.push(`- ${s(c.brand, 40)} · étape ${e}/11 « ${ETAPES[e - 1]} »${c.deliverables ? ` · ${s(c.deliverables, 60)}` : ""}${d.fondateur !== false && c.cachet ? ` · ${s(c.cachet, 30)}` : ""} · maj ${jour(c.updated_at)} [collab ${s(c.id, 36)}]`);
  }

  if (d.briefs.length) {
    out.push("\n## Briefs ouverts");
    for (const b of d.briefs.slice(0, 5)) out.push(`- ${s(b.brand, 40)} · ${s(b.status, 20) || "?"}${b.due ? ` · pour le ${jour(b.due) || s(b.due, 12)}` : ""}${b.concept_status ? ` · concept ${s(b.concept_status, 20)}` : ""}`);
  }

  out.push("\n## Tâches ouvertes");
  if (!d.taches.length) out.push("Aucune.");
  for (const t of d.taches.slice(0, 6)) out.push(`- ${s(t.text, 90)}${t.due ? ` · échéance ${jour(t.due) || s(t.due, 12)}` : ""}${t.status ? ` · ${s(t.status, 15)}` : ""}`);

  out.push("\n## À venir (rendez-vous, tournages, publications)");
  if (!d.rdv.length) out.push("Rien au planning.");
  for (const r of d.rdv.slice(0, 6)) out.push(`- ${jour(r.date) || s(r.date, 12)}${r.time ? ` ${s(r.time, 5)}` : ""} · ${s(r.title, 80)}`);

  out.push("\n## Derniers mails (journal de l'app)");
  if (!d.echanges.length) out.push("Aucun mail noté avec ses adresses.");
  for (const e of d.echanges.slice(0, 5)) {
    out.push(`- ${jour(e.created_at)} ${e.direction === "in" ? "reçu" : "envoyé"} · « ${s(e.subject, 70)} »${e.snippet ? ` : ${s(e.snippet, 100)}` : ""}${e.thread_id ? ` [fil ${s(e.thread_id, 30)} · boîte ${s(e.box, 80) || "partnerships"}]` : ""}`);
  }
  out.push("\nAvant de lui écrire : ses WhatsApp récents sur l'iMac, et rien d'une autre collab ni d'un autre créateur.");
  return out.join("\n");
}
