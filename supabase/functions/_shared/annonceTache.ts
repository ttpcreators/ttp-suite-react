// ============================================================================
// _shared/annonceTache.ts : une tâche née d'un mail se lit et s'annonce en trois lignes (demande de
// Marc, 27 décembre 2026 : « qu'il soit vraiment capable de me dire »). Avant : un pavé de 550
// caractères en moyenne, avec les numéros de fil au milieu. Après : pourquoi, à faire, d'où ça vient,
// et le repère d'Alfred à la fin. Logique PURE, testée par annonceTache.test.ts.
// ============================================================================

const net = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export type OrigineTache = { pourquoi?: unknown; a_faire?: unknown; source?: unknown; repere?: unknown; details?: unknown };

/** Les détails rangés de la tâche ; sans aucun des champs neufs, les détails tels quels. */
export function detailsTache(o: OrigineTache): string {
  const l = [
    ["Pourquoi", net(o.pourquoi, 240)],
    ["À faire", net(o.a_faire, 300)],
    ["Source", net(o.source, 160)],
  ].filter(([, v]) => v).map(([k, v]) => `${k} : ${v}`);
  const plus = String(o.details ?? "").trim();
  const rep = net(o.repere, 120);
  return [l.join("\n"), plus, rep ? `Repère : ${rep}` : ""].filter(Boolean).join("\n\n").slice(0, 2000);
}

/** Une tâche qui surveille (« relancer si pas de réponse ») : elle ne demande rien à Marc aujourd'hui. */
export const tacheDeSuivi = (titre: string) => /si pas de réponse|sans réponse|(^|[:,]\s*)(attendre|surveiller|recevoir|vérifier (leur|sa|la) réponse|avoir (son|leur) retour)\b/i.test(titre);

/** Ce qu'Alfred dit à Marc, déjà écrit. Null : rien à annoncer. */
export function annonceTache(t: { id: string; titre: string; quand: string | null; pourMarc: boolean; source: string; pourquoi: string }): string | null {
  if (!t.source || !t.id) return null;
  if (!t.pourMarc || tacheDeSuivi(t.titre)) return "À Marc : rien à annoncer (un suivi, ou la tâche de quelqu'un d'autre). Elle compte dans « Fait sans toi ».";
  return [
    "À dire à Marc, tel quel (plusieurs tâches dans ce passage : un seul message « **Nouvelles tâches** », les deux premières lignes de chacune, sans bouton) :",
    `**${net(t.titre, 120)}**${t.quand ? ` · ${t.quand}` : ""}`,
    [net(t.pourquoi, 160), `*${net(t.source, 120)}*`].filter(Boolean).join(" "),
    `Bouton : C'est fait = fait tâche ${t.id}`,
    `Bouton : Pas utile = pas utile tâche ${t.id}`,
  ].join("\n");
}
