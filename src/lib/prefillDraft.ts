/**
 * Brouillon gardé d'un mail pré-rempli (Facturation « Envoyer au client », Contacts
 * « Écrire ») quand le texte proposé a changé depuis (facture ou devis corrigé) : ce que
 * Marc n'a pas retouché suit le nouveau texte (destinataire, objet, lignes du montant et de
 * l'échéance), ce qui ne peut pas suivre est signalé pour être relu. Logique pure, testée
 * dans `prefillDraft.test.ts` ; utilisée par la fenêtre « Nouveau mail » (`mail-tools.tsx`).
 */

/** Destinataire, objet et texte proposés par le mail pré-rempli. */
export type PrefillText = { to: string; subject: string; body: string };

export type RebasedDraft = {
  /** Texte à afficher dans la fenêtre. */
  text: PrefillText;
  /**
   * false : le texte proposé a changé et une partie retouchée par Marc n'a pas pu suivre
   * (ou garde un ancien montant, une ancienne date) : à relire avant d'envoyer.
   */
  clean: boolean;
};

/** Texte proposé lu dans un brouillon stocké sur l'appareil (null s'il manque ou est abîmé). */
export function asPrefillText(v: unknown): PrefillText | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  return typeof o.to === "string" && typeof o.subject === "string" && typeof o.body === "string" ? { to: o.to, subject: o.subject, body: o.body } : null;
}

const splitLines = (s: string): string[] => s.replace(/\r\n?/g, "\n").split("\n");

/** Morceaux chiffrés d'une ligne (montant, date, numéro) : « 900,00 », « 15/12/2026 ». */
export function figures(line: string): string[] {
  return line
    .split(/\s+/)
    .map((t) => t.replace(/^[(«"']+/, "").replace(/[).,;:!?»"']+$/, ""))
    .filter((t) => t.length >= 3 && /\d/.test(t));
}

/** Objet ou destinataire : suit le nouveau texte s'il n'a pas été retouché. */
function rebaseField(draft: string, old: string, next: string): { value: string; clean: boolean } {
  if (draft === old) return { value: next, clean: true };
  // Retouché par Marc : on le garde ; à relire si le document propose autre chose.
  return { value: draft, clean: next === old || next === draft || !next.trim() };
}

/** Texte : les lignes changées du texte proposé sont remplacées là où Marc ne les a pas retouchées. */
function rebaseBody(draft: string, old: string, next: string): { value: string; clean: boolean } {
  if (draft === old) return { value: next, clean: true };
  if (next === old) return { value: draft, clean: true };
  const o = splitLines(old);
  const n = splitLines(next);
  if (o.length !== n.length) return { value: draft, clean: false };
  const lines = splitLines(draft);
  const swap = new Map<string, string>();
  const gone = new Set<string>();
  let clean = true;
  for (let i = 0; i < o.length; i++) {
    if (o[i] === n[i]) continue;
    const kept = new Set(figures(n[i]));
    for (const f of figures(o[i])) if (!kept.has(f)) gone.add(f);
    // Ligne vide ou retouchée par Marc : elle ne peut pas suivre.
    if (!o[i].trim() || !lines.includes(o[i])) clean = false;
    else swap.set(o[i], n[i]);
  }
  const value = lines.map((l) => swap.get(l) ?? l).join("\n");
  // Un ancien montant ou une ancienne date resté dans une phrase écrite par Marc.
  for (const f of gone) if (value.includes(f)) clean = false;
  return { value, clean };
}

/**
 * Brouillon gardé (`draft`) écrit à partir du texte proposé `old`, alors que le mail propose
 * maintenant `next`. Sans `old` (brouillon d'avant ce mécanisme) : le brouillon tel quel.
 */
export function rebasePrefillDraft(draft: PrefillText, old: PrefillText | null | undefined, next: PrefillText): RebasedDraft {
  if (!old) return { text: draft, clean: true };
  const to = rebaseField(draft.to, old.to, next.to);
  const subject = rebaseField(draft.subject, old.subject, next.subject);
  const body = rebaseBody(draft.body, old.body, next.body);
  return { text: { to: to.value, subject: subject.value, body: body.value }, clean: to.clean && subject.clean && body.clean };
}
