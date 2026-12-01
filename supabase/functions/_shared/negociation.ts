// ============================================================================
// _shared/negociation.ts : le carnet de négociation et les profils des interlocuteurs
// (demande de Marc, 1er décembre 2026 : qu'Alfred négocie avec les vrais chiffres de l'agence
// et lise les personnes). Tables agent.negociations et agent.profils_contacts
// (sql/2026-12-01-negociation-profils). Mise en forme et calculs PURS, testés par
// negociation.test.ts.
// ============================================================================

type J = Record<string, unknown>;
const s = (v: unknown, n = 160) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const num = (v: unknown) => {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const euros = (n: number) => `${Math.round(n).toLocaleString("fr-FR").replace(/ /g, " ")} €`;
const jour = (v: unknown) => {
  const d = s(v, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${Number(d.slice(8))}/${d.slice(5, 7)}/${d.slice(2, 4)}` : "";
};

export type Stats = { cle: string; n: number; gagnees: number; perdues: number; ratio: number | null };

/** Par secteur (ou « sans secteur ») : nombre, gagnées, perdues, et le prix obtenu rapporté au prix demandé (deals gagnés). */
export function statsNegociations(rows: J[]): Stats[] {
  const par = new Map<string, { n: number; g: number; p: number; ratios: number[] }>();
  for (const r of rows) {
    const cle = s(r.secteur, 40).toLowerCase() || "sans secteur";
    const m = par.get(cle) ?? { n: 0, g: 0, p: 0, ratios: [] };
    m.n++;
    if (r.issue === "gagnee") m.g++;
    if (r.issue === "perdue") m.p++;
    const d = num(r.prix_demande);
    const o = num(r.prix_obtenu);
    if (r.issue === "gagnee" && d && o) m.ratios.push(o / d);
    par.set(cle, m);
  }
  return [...par.entries()]
    .map(([cle, m]) => ({ cle, n: m.n, gagnees: m.g, perdues: m.p, ratio: m.ratios.length ? m.ratios.reduce((a, b) => a + b, 0) / m.ratios.length : null }))
    .sort((a, b) => b.n - a.n);
}

export function texteNegociations(rows: J[], titre: string): string {
  if (!rows.length) return `${titre}\nAucune négociation notée.`;
  const out = [titre, "", "## En chiffres"];
  for (const st of statsNegociations(rows)) {
    const fin = st.gagnees + st.perdues;
    out.push(`- ${st.cle} : ${st.n} négo(s), ${st.gagnees} gagnée(s), ${st.perdues} perdue(s)${fin ? ` (${Math.round((st.gagnees / fin) * 100)} % gagnées)` : ""}${st.ratio ? `, prix obtenu = ${Math.round(st.ratio * 100)} % du prix demandé en moyenne` : ""}`);
  }
  out.push("", "## Les dernières");
  for (const r of rows.slice(0, 15)) {
    const d = num(r.prix_demande);
    const o = num(r.prix_obtenu);
    const prix = d || o ? ` · ${d ? `demandé ${euros(d)}` : ""}${d && o ? ", " : ""}${o ? `obtenu ${euros(o)}` : ""}` : "";
    out.push(`- ${jour(r.maj_le) || jour(r.cree_le)} ${s(r.marque, 40)}${r.createur ? ` × ${s(r.createur, 40)}` : ""} · ${s(r.issue, 10)}${prix}${r.livrables ? ` · ${s(r.livrables, 60)}` : ""} [négo ${s(r.id, 36)}]`);
    if (r.objections) out.push(`  objections : ${s(r.objections, 160)}`);
    if (r.deblocage) out.push(`  ce qui a débloqué : ${s(r.deblocage, 160)}`);
    if (r.decideur) out.push(`  qui décidait : ${s(r.decideur, 80)}`);
  }
  return out.join("\n");
}

/** Champs d'un profil : seuls les champs donnés et non vides changent ; une note s'ajoute, datée, sans effacer les autres. */
export const CHAMPS_PROFIL = ["marque", "personne", "style", "delai", "decideur", "leviers", "freins"] as const;
export function fusionProfil(avant: J | null, a: J, aujourdhui: string): J {
  const apres: J = {};
  for (const k of CHAMPS_PROFIL) {
    const v = s(a[k], 300);
    if (v) apres[k] = v;
  }
  const note = s(a.note, 300);
  if (note) apres.notes = [`${aujourdhui} : ${note}`, s(avant?.notes, 2000)].filter(Boolean).join("\n").slice(0, 2000);
  return apres;
}

export function texteProfil(p: J): string {
  const l = [`- ${s(p.personne, 60) || s(p.email, 80)}${p.marque ? ` (${s(p.marque, 40)})` : ""} · ${s(p.email, 80)}`];
  const champ = (nom: string, v: unknown) => (s(v) ? l.push(`  ${nom} : ${s(v, 200)}`) : 0);
  champ("style", p.style);
  champ("répond", p.delai);
  champ("décide", p.decideur);
  champ("le fait avancer", p.leviers);
  champ("le bloque", p.freins);
  if (s(p.notes)) l.push(`  notes : ${s(String(p.notes).split("\n").slice(0, 3).join(" · "), 300)}`);
  return l.join("\n");
}
