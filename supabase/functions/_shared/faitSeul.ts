// ============================================================================
// _shared/faitSeul.ts : ce qu'une connexion (Alfred) a changé seule dans l'app, pour le bilan
// du soir (demande de Marc, 1er décembre 2026 : deux semaines d'essai avant de lui laisser
// plus d'autonomie). Lu dans mcp_log (arguments de chaque appel réussi), jamais dans ce
// qu'Alfred a noté lui même : rien ne peut manquer au bilan.
// Mise en forme PURE, testée par faitSeul.test.ts.
// ============================================================================

/** Les outils qui changent l'app, avec leur libellé ; les brouillons sont seulement comptés (rien ne part). */
export const OUTILS_FAIT_SEUL: Record<string, string> = {
  avancer_collab: "Collab avancée",
  prevenir_createur: "Notification au créateur",
  creer_tache: "Tâche créée",
  cocher_tache: "Tâche cochée",
  modifier_element: "Modification",
  creer_element: "Création",
  supprimer_element: "Suppression",
  creer_evenement: "Rendez-vous",
  relier_mail: "Mail relié à une collab",
  ajouter_contact: "Contact ajouté",
  noter_echange_contact: "Échange noté",
  ajouter_au_scouting: "Scouting",
  changer_statut_scouting: "Scouting",
  noter_candidature: "Candidature notée",
  noter_echange_createur: "Échange avec un créateur noté",
  sequence_contact: "Séquence",
  noter_droits: "Droits notés",
  creer_espace_createur: "Espace et alias d'un créateur",
  completer_fiche: "Fiche complétée (validée)",
  ouvrir_deal: "Deal ouvert ou avancé",
  remplir_mediakit: "Media kit rempli (validé)",
  preparer_page_vente: "Page de vente préparée",
  modifier_page_vente: "Page de vente modifiée",
  mettre_en_ligne_page_vente: "Page de vente en ligne (validée) ou coupée",
  signer_document: "Document signé (validé)",
  noter_visio: "Résultat d'une visio noté",
  ranger_ventes: "Pipeline et prix rangés",
  noter_reversement: "Versement noté",
  envoyer_brouillon: "Mail envoyé (validé)",
  envoyer_brouillons_valides: "Mails envoyés (validés)",
  programmer_envoi: "Envoi programmé (validé)",
};
const COMPTES = new Set(["creer_brouillon_mail", "proposer_action"]);
export const OUTILS_LUS = [...Object.keys(OUTILS_FAIT_SEUL), ...COMPTES];

export type LigneLog = { tool: string; summary: string | null; at: string };

/** Une valeur des arguments journalisés (JSON parfois coupé : lu par motif). */
export function champ(summary: string | null, cle: string): string {
  const s = String(summary ?? "");
  try {
    const o = JSON.parse(s) as Record<string, unknown>;
    const v = o[cle];
    if (v === undefined || v === null) return "";
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  } catch {
    const m = new RegExp(`"${cle}":("(?:[^"\\\\]|\\\\.)*"?|-?\\d+(?:\\.\\d+)?|true|false)`).exec(s);
    if (!m) return "";
    return m[1].startsWith('"') ? m[1].replace(/^"|"$/g, "").replace(/\\"/g, '"') : m[1];
  }
}

const court = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const heure = (iso: string) =>
  new Date(iso).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).replace(":", " h ");

/** Le détail d'un changement, en une ligne courte. */
export function detail(l: LigneLog): string {
  const c = (k: string) => champ(l.summary, k);
  switch (l.tool) {
    case "avancer_collab":
      return `collab ${c("collab")}${c("createur") ? ` (${c("createur")})` : ""} → étape ${c("etape")}${c("revenir") === "true" ? " (retour)" : ""}`;
    case "prevenir_createur":
      return `${c("createur")} : « ${court(c("message"), 90)} »`;
    case "creer_tache":
      return `« ${court(c("titre") || c("text"), 80)} »${c("createur") ? ` (${c("createur")})` : ""}`;
    case "cocher_tache":
      return `tâche ${c("tache")}${c("fait") === "false" ? " (décochée)" : ""}`;
    case "modifier_element":
    case "creer_element":
    case "supprimer_element":
      return `${c("table")}${c("id") ? ` ${c("id")}` : ""}${c("champs") ? ` : ${court(c("champs"), 90)}` : ""}`;
    case "creer_evenement":
      return `« ${court(c("titre"), 70)} »${c("date") ? ` le ${c("date")}` : ""}`;
    case "relier_mail":
      return `fil ${c("fil")} → collab ${c("collab")}`;
    default:
      return court(String(l.summary ?? "").replace(/[{}"]/g, " ").replace(/\s+/g, " ").trim(), 100);
  }
}

/** Le relevé du jour : une ligne par changement (heure, libellé, détail), puis les comptes. */
export function texteFaitSeul(lignes: LigneLog[], depuis: string): string {
  const faits = lignes.filter((l) => OUTILS_FAIT_SEUL[l.tool]).sort((a, b) => a.at.localeCompare(b.at));
  const brouillons = lignes.filter((l) => l.tool === "creer_brouillon_mail").length;
  const propositions = lignes.filter((l) => l.tool === "proposer_action").length;
  const out = [`# Ce que tu as changé seul depuis ${depuis} (${faits.length})`];
  if (!faits.length) out.push("Rien de changé dans l'app.");
  for (const l of faits.slice(0, 60)) out.push(`- ${heure(l.at)} · ${OUTILS_FAIT_SEUL[l.tool]} · ${detail(l)}`);
  if (faits.length > 60) out.push(`… et ${faits.length - 60} de plus.`);
  const comptes = [brouillons ? `${brouillons} brouillon(s) préparé(s), rien d'envoyé sans validation` : "", propositions ? `${propositions} proposition(s) faite(s) à Marc` : ""].filter(Boolean);
  if (comptes.length) out.push(`\n${comptes.join(" · ")}.`);
  out.push("\nPour chaque ligne, le code d'annulation est dans etat/annulations.md (« Le bouton Annuler »). Une notification ne se reprend pas.");
  return out.join("\n");
}
