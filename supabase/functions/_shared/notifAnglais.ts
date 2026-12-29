// ============================================================================
// _shared/notifAnglais.ts : les textes que l'app écrit en français pour un créateur, en anglais.
// ----------------------------------------------------------------------------
// L'agence travaille en français : ses pages envoient à daily-digest un texte déjà écrit
// (« Concept validé · Alba »). Un créateur dont l'espace est en anglais le recevait tel quel. Un
// texte libre (le titre d'une tâche, un mot de l'agence) n'est jamais touché. Code PUR, testé.
// ============================================================================

/** Statuts d'un échange de mails (mêmes mots que l'espace en anglais, src/lib/i18n). */
export const STATUTS_EN: Record<string, string> = {
  "Nouvelle demande": "New request", "Démarchée par l'agence": "Pitched by the agency", "En négociation": "In negotiation",
  "À vérifier": "To check", "À valider": "To approve", "Validé": "Approved", "Refusé": "Declined", "En cours": "In progress",
};

// L'app coupe ses textes à 140 caractères : le guillemet de fin peut manquer.
const REGLES: [RegExp, (m: string[]) => string][] = [
  [/^Concept validé · (.+)$/s, (m) => `Concept approved · ${m[1]}`],
  [/^PDF joint au brief (.+)$/s, (m) => `PDF added to the ${m[1]} brief`],
  [/^Nouvelle idée : (.+)$/s, (m) => `New idea: ${m[1]}`],
  [/^Tâche terminée : « (.+?)(?: »)?$/s, (m) => `Task done: “${m[1]}”`],
  [/^« ([^»]+?)(?: »)?$/s, (m) => `“${m[1]}”`],
  [/^Ta feuille de route a été mise à jour, jette un œil\.$/, () => "Your roadmap was updated, take a look."],
  [/^Statut de l'agence · (.+?) : ([^:·«]+?)(?: · « (.+?)(?: »)?)?$/s, (m) => `Agency status · ${m[1]}: ${STATUTS_EN[m[2]] ?? m[2]}${m[3] ? ` · “${m[3]}”` : ""}`],
  [/^Nouvelle remarque de ton agence · (.+?) : (.+)$/s, (m) => `New note from your agency · ${m[1]}: ${m[2]}`],
  [/^(.+) a payé · ton versement arrive$/s, (m) => `${m[1]} paid · your payout is on its way`],
  [/^Ta part pour (.+) est versée$/s, (m) => `Your share for ${m[1]} has been paid`],
];

export function enAnglais(texte: string): string {
  for (const [motif, traduire] of REGLES) {
    const m = motif.exec(texte);
    if (m) return traduire(m);
  }
  return texte;
}
