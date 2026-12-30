/**
 * « Prévenir le créateur » (nouveauté du 18 décembre 2026) : quand une tâche du type
 * « Contacter Nova pour Léa » est cochée, l'app propose tout de suite le petit message pour
 * Léa. Il part en notification sur son téléphone (comme l'outil prevenir_createur du
 * connecteur), seulement au clic de la personne qui a coché.
 * Logique pure : la feuille est src/components/prevenir-createur.tsx.
 */

/** Un message prêt pour un créateur, après une tâche faite. */
export type APrevenir = {
  createur: string;
  /** Ce qui a été contacté (la marque), si la tâche le dit. */
  cible: string | null;
  verbe: "contacte" | "relance" | "ecrit" | "appele" | "envoye";
};

/** Même plafond que prevenir_createur : une notification se lit sur l'écran verrouillé. */
export const MESSAGE_MAX = 140;

const VERBES: [RegExp, APrevenir["verbe"]][] = [
  [/\bcontact(?:er|é|e)\b/i, "contacte"],
  [/\brelanc(?:er|é|e)\b/i, "relance"],
  [/\b(?:écrire|ecrire|répondre|repondre)\s+(?:à|a)\b/i, "ecrit"],
  [/\bappel(?:er|é|le)\b/i, "appele"],
  [/\benvoy(?:er|é|e)\b/i, "envoye"],
];

const sansAccents = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Le créateur nommé dans le texte (« pour Léa », « (Léa) »), parmi le roster. */
function createurDuTexte(texte: string, roster: readonly string[]): string | null {
  const t = sansAccents(texte);
  // Le nom le plus long d'abord : « Léa Martin » avant « Léa ».
  for (const n of [...roster].sort((a, b) => b.length - a.length)) {
    const k = sansAccents(n.trim());
    if (k.length < 2) continue;
    const prenom = k.split(/\s+/)[0];
    if (new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(t)) return n;
    if (prenom.length >= 3 && new RegExp(`\\b(pour|de|avec)\\s+${prenom}\\b|\\(${prenom}[)\\s]`).test(t)) return n;
  }
  return null;
}

/** La marque visée : « contacter Nova pour Léa », « Gianni : contacter Nova (Léa) ». */
function cibleDuTexte(texte: string): string | null {
  const m = /\b(?:contacter|contacté|relancer|relancé|écrire à|ecrire a|répondre à|repondre a|appeler|appelé|envoyer\s+(?:le|la|les|un|une)?\s*\S+\s+à)\s+(.+?)(?=\s+pour\s|\s*\(|\s*[,.;:!?]|\s+[-·]\s|$)/i.exec(texte);
  const c = m?.[1]?.trim().replace(/^(la marque|le client|la société)\s+/i, "") ?? "";
  return c && c.length <= 60 ? c : null;
}

/**
 * La tâche cochée appelle-t-elle un mot au créateur ? Oui si elle dit un contact (contacter,
 * relancer, écrire à, appeler, envoyer) et qu'un créateur est relié à la tâche ou nommé dedans.
 */
export function aPrevenir(t: { text: string; creators?: readonly string[] | null; creator?: string | null }, roster: readonly string[] = []): APrevenir | null {
  const texte = (t.text ?? "").trim();
  if (!texte) return null;
  const verbe = VERBES.find(([re]) => re.test(texte))?.[1];
  if (!verbe) return null;
  const relies = [...(t.creators ?? []), t.creator ?? ""].map((x) => x.trim()).filter(Boolean);
  const createur = createurDuTexte(texte, relies.length ? relies : roster) ?? relies[0] ?? null;
  if (!createur) return null;
  const cible = cibleDuTexte(texte);
  // « Contacter Léa » : c'est elle qu'on a contactée, il n'y a rien à lui annoncer.
  if (cible && sansAccents(cible).split(/\s+/)[0] === sansAccents(createur).split(/\s+/)[0]) return null;
  return { createur, cible, verbe };
}

const FAIT_FR: Record<APrevenir["verbe"], string> = { contacte: "j'ai contacté", relance: "j'ai relancé", ecrit: "j'ai écrit à", appele: "j'ai appelé", envoye: "c'est envoyé à" };
const FAIT_EN: Record<APrevenir["verbe"], string> = { contacte: "I reached out to", relance: "I followed up with", ecrit: "I wrote to", appele: "I called", envoye: "it's sent to" };

/** Le message proposé, dans la langue du créateur, 140 caractères au plus, sans montant. */
export function messagePrevenir(p: APrevenir, lang: "fr" | "en" = "fr"): string {
  const prenom = p.createur.trim().split(/\s+/)[0];
  const msg =
    lang === "en"
      ? p.cible
        ? `${prenom}, ${FAIT_EN[p.verbe]} ${p.cible}. I'll keep you posted as soon as they reply.`
        : `${prenom}, it's done. I'll keep you posted.`
      : p.cible
        ? `${prenom}, ${FAIT_FR[p.verbe]} ${p.cible}. Je te tiens au courant dès qu'ils répondent.`
        : `${prenom}, c'est fait. Je te tiens au courant.`;
  return msg.slice(0, MESSAGE_MAX);
}

/** Le message peut-il partir tel quel ? (vide, trop long, ou un montant : non.) */
export function refusMessage(texte: string): string | null {
  const t = texte.trim();
  if (!t) return "Le message est vide.";
  if (t.length > MESSAGE_MAX) return `${MESSAGE_MAX} caractères au plus (une notification).`;
  if (/\d[\d\s.,]*\s?(€|eur|euros?|k€|\$)|[€$]\s?\d/i.test(t)) return "Pas de montant dans une notification (elle s'affiche sur l'écran verrouillé).";
  return null;
}
