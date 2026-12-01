// ============================================================================
// _shared/qualiteAgent.ts : le compteur d'erreurs d'Alfred, chaque lundi (demande de Marc, 1er
// décembre 2026 : « comment être sûr qu'Alfred fasse très peu d'erreurs ? »). Mesurer avant de
// lui confier plus : ce que le serveur a refusé (et pourquoi), ce que Marc a écarté, ce qui a
// été annulé. Comparé à la semaine d'avant. Mise en forme PURE, testée par qualiteAgent.test.ts.
// ============================================================================

export type Appel = { tool: string; ok: boolean; error?: string | null; summary?: string | null; at: string };

/** La raison d'un refus, ramenée à une famille courte (pour compter les erreurs qui se répètent). */
export function familleRefus(tool: string, error: string | null | undefined): string {
  const e = String(error ?? "").toLowerCase();
  if (/ton trop familier/.test(e)) return "ton familier";
  if (/salue/.test(e)) return "mauvais prénom";
  if (/va chez .* mais parle de/.test(e)) return "mauvaise marque";
  if (/ne tombe pas juste/.test(e)) return "jour faux";
  if (/cite un autre créateur|un taux de commission|cite .*un montant/.test(e)) return "info interdite à un créateur";
  if (/mauvaise collab|mauvais créateur/.test(e)) return "mauvaise collab";
  if (/donne la preuve|rien n'est coché/.test(e)) return "tâche sans preuve";
  if (/part de (talent|partnerships)@/.test(e)) return "mauvaise boîte";
  if (/doublon/.test(e)) return "doublon";
  if (/media kit|kit faux/.test(e)) return "media kit faux";
  if (/ne plus contacter|rebond|adresse en erreur|invalide/.test(e)) return "adresse bloquée ou fausse";
  if (/validation|à valider|proposer_action|verrou/.test(e)) return "validation manquante";
  return `autre (${tool})`;
}

export type Semaine = { appels: number; refus: number; familles: [string, number][]; ecartees: number; annulees: number };

export function semaine(appels: Appel[], ecartees: number): Semaine {
  const refus = appels.filter((a) => !a.ok);
  const par = new Map<string, number>();
  for (const r of refus) par.set(familleRefus(r.tool, r.error), (par.get(familleRefus(r.tool, r.error)) ?? 0) + 1);
  const annulees = appels.filter((a) => a.ok && ((a.tool === "avancer_collab" && /"revenir":true/.test(String(a.summary))) || (a.tool === "cocher_tache" && /"fait":false/.test(String(a.summary))))).length;
  return { appels: appels.length, refus: refus.length, familles: [...par.entries()].sort((a, b) => b[1] - a[1]), ecartees, annulees };
}

const taux = (s: Semaine) => (s.appels ? Math.round((s.refus / s.appels) * 1000) / 10 : 0);
const fleche = (a: number, b: number) => (a < b ? "en baisse" : a > b ? "en hausse" : "stable");

export function texteQualite(cette: Semaine, avant: Semaine): string {
  const lignes = [
    `# Le compteur d'erreurs d'Alfred (7 derniers jours)`,
    `Refus du serveur : ${cette.refus} sur ${cette.appels} appels (${taux(cette)} %), ${fleche(taux(cette), taux(avant))} (semaine d'avant : ${avant.refus}, ${taux(avant)} %).`,
    `Propositions écartées par Marc : ${cette.ecartees} (avant : ${avant.ecartees}). Actions annulées : ${cette.annulees} (avant : ${avant.annulees}).`,
  ];
  if (cette.familles.length) {
    lignes.push("", "Les erreurs qui reviennent :");
    for (const [f, n] of cette.familles.slice(0, 5)) lignes.push(`- ${f} : ${n}`);
  }
  lignes.push("", "Un refus du serveur est une erreur ATTRAPÉE (rien n'est parti) ; une proposition écartée ou une action annulée, une erreur que Marc a dû corriger.");
  return lignes.join("\n");
}
