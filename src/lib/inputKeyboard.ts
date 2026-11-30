/**
 * Le bon clavier sur téléphone selon le champ (iPhone surtout) : les attributs HTML à poser
 * sur un <input>. Pur : ni React ni Supabase (testé par inputKeyboard.test.ts).
 *
 * - `tel` : pavé téléphone pour le numéro d'un autre (marque, créateur saisi par l'agence,
 *   contact du media kit, émetteur des factures). `autoComplete="off"` : la valeur « tel »
 *   veut dire « mon numéro », l'iPhone (barre au-dessus du clavier) et Chrome proposeraient
 *   celui de la personne connectée, qu'un toucher enregistrerait sur la fiche d'un autre ;
 * - `telPerso` : pavé téléphone pour son propre numéro (son téléphone dans l'espace créateur,
 *   le « Mobile » de sa signature) : le navigateur peut proposer le numéro enregistré ;
 * - `email` : clavier e-mail (@ et point), ni majuscule ni correction automatique ;
 * - `numeric` : chiffres seuls (SIREN, SIRET) ;
 * - `decimal` : chiffres et virgule (pourcentages, montants) ;
 * - `handle` : un @ Instagram ou TikTok, ni majuscule ni correction automatique ;
 * - `url` : clavier lien, ni majuscule ni correction. Le type reste « text » : un
 *   type="url" refuserait « marque.fr » (sans https://) à l'envoi d'un formulaire.
 *
 * Pas de `pattern` : il bloquerait l'envoi d'un SIRET saisi avec des espaces.
 */
export type KeyboardKind = "tel" | "telPerso" | "email" | "numeric" | "decimal" | "handle" | "url";

export type KeyboardAttrs = {
  type?: "tel" | "email";
  inputMode?: "tel" | "email" | "numeric" | "decimal" | "url";
  autoComplete?: string;
  autoCapitalize?: "none";
  autoCorrect?: "off";
  spellCheck?: boolean;
};

/** Ni majuscule en début de saisie, ni correction, ni soulignement d'orthographe. */
const BRUT = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const;

export function keyboardProps(kind?: KeyboardKind | null): KeyboardAttrs {
  switch (kind) {
    case "tel":
      return { type: "tel", inputMode: "tel", autoComplete: "off" };
    case "telPerso":
      return { type: "tel", inputMode: "tel", autoComplete: "tel" };
    case "email":
      return { type: "email", inputMode: "email", ...BRUT };
    case "numeric":
      return { inputMode: "numeric", autoComplete: "off" };
    case "decimal":
      return { inputMode: "decimal" };
    case "handle":
      return { autoComplete: "off", ...BRUT };
    case "url":
      return { inputMode: "url", ...BRUT };
    default:
      return {};
  }
}

/**
 * Clavier déduit du type d'un champ (« email », « tel ») quand rien d'autre n'est précisé.
 * « tel » donne le numéro d'un autre, sans numéro proposé : pour son propre numéro, préciser
 * `telPerso`.
 */
export function keyboardForType(type?: string | null): KeyboardKind | undefined {
  if (type === "email") return "email";
  if (type === "tel") return "tel";
  return undefined;
}
