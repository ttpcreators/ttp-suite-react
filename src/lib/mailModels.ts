/**
 * Modèles de mails (page « Modèles ») : ceux fournis d'office + ceux de l'agence (clé
 * `customTemplates` du blob). Partagés par la page Modèles et le sélecteur des Mails.
 * Variables : {marque}, {créateur}, {prénom} (remplacées si connues, sinon laissées).
 */

/** `id` : présent sur les modèles perso (généré à l'écriture pour les anciens). */
export type Template = { id?: string; category: string; title: string; body: string };

export const DEFAULT_TEMPLATES: Template[] = [
  {
    category: "Prospection",
    title: "DM marque à froid",
    body:
      "Bonjour {marque},\n\n" +
      "Je m'occupe des collabs de {créateur} chez TTP Creators. Je pense à vous pour [l'idée en une phrase : un lancement, un temps fort, un format].\n\n" +
      "Je vous envoie son media kit par mail ?\n\n" +
      "Marc",
  },
  {
    category: "Prospection",
    title: "Relance après devis",
    body:
      "Bonjour {marque},\n\n" +
      "Vous avez pu regarder le devis pour {créateur} ?\n\n" +
      "Si le format ou le budget coince, dites-moi ce qui vous irait et je l'ajuste.\n\n" +
      "Marc",
  },
  {
    category: "Négociation",
    title: "Contre-proposition tarif",
    body:
      "Bonjour {marque},\n\n" +
      "Merci pour votre retour. Pour ce format, {créateur} est à [Montant].\n\n" +
      "Si c'est trop pour cette fois, on peut partir sur plus petit : une seule vidéo avec ses stories, ou des vidéos que {créateur} tourne pour vous et que vous publiez vous-même. Dites-moi ce qui vous parle le plus.\n\n" +
      "Marc",
  },
  {
    category: "Suivi",
    title: "Brief validé",
    body:
      "Bonjour {marque},\n\n" +
      "{créateur} valide le brief, on lance la production.\n\n" +
      "Vous aurez les premiers contenus le [Date] pour relecture.\n\n" +
      "Marc",
  },
  {
    category: "Suivi",
    title: "Rappel deadline",
    body:
      "Bonjour {marque},\n\n" +
      "Pour livrer les contenus de {créateur} le [Date], il nous manque encore [élément manquant].\n\n" +
      "Vous pouvez nous l'envoyer d'ici [Date] ?\n\n" +
      "Merci,\nMarc",
  },
  {
    category: "Facturation",
    title: "Envoi de facture",
    body:
      "Bonjour {marque},\n\n" +
      "Voici la facture #[Réf] pour la collab avec {créateur} : [Montant], à régler sous [30] jours.\n\n" +
      "Merci encore pour cette collab !\n\n" +
      "Marc",
  },
  {
    category: "Facturation",
    title: "Relance impayé",
    body:
      "Bonjour {marque},\n\n" +
      "La facture #[Réf] de [Montant] était à régler le [Date], et je ne vois pas encore le paiement.\n\n" +
      "Vous pouvez me dire quand il part ? S'il est déjà fait, oubliez ce mail.\n\n" +
      "Marc",
  },
];

/** Ordre d'affichage des catégories (les autres viennent après). */
export const MODEL_CATEGORY_ORDER = ["Prospection", "Négociation", "Suivi", "Facturation"];

/** Tous les modèles, rangés par catégorie (ordre ci-dessus, puis les autres). */
export function groupModels(list: readonly Template[]): { category: string; items: Template[] }[] {
  const cats: string[] = [];
  for (const t of list) if (!cats.includes(t.category)) cats.push(t.category);
  cats.sort((a, b) => {
    const ia = MODEL_CATEGORY_ORDER.indexOf(a), ib = MODEL_CATEGORY_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return cats.map((category) => ({ category, items: list.filter((t) => t.category === category) }));
}

export type ModelVars = { marque?: string | null; createur?: string | null; prenom?: string | null };

/** Remplace les variables connues ; une variable inconnue reste visible (à compléter). */
export function fillModel(body: string, v: ModelVars): string {
  const val = (x: string | null | undefined) => (x ?? "").trim();
  return body
    .replace(/\{marque\}/gi, (m) => val(v.marque) || m)
    .replace(/\{cr[ée]ateur\}/gi, (m) => val(v.createur) || m)
    .replace(/\{pr[ée]nom\}/gi, (m) => val(v.prenom) || m);
}

const PUBLIC_DOMAINS = ["gmail", "googlemail", "outlook", "hotmail", "live", "yahoo", "icloud", "me", "orange", "free", "sfr", "laposte", "wanadoo", "proton", "protonmail", "gmx"];
/** « anna@nike.com » → « Nike » ; adresse perso (gmail…) → "". */
export function brandFromEmail(email: string | null | undefined): string {
  const host = String(email ?? "").toLowerCase().split("@")[1] ?? "";
  const parts = host.split(".").filter(Boolean);
  if (parts.length < 2) return "";
  // « marque.co.uk », « marque.com.au » : le nom est avant le suffixe à deux niveaux.
  const twoLevel = parts.length >= 3 && parts[parts.length - 1].length === 2 && ["co", "com", "org", "net", "gouv", "ac"].includes(parts[parts.length - 2]);
  const name = parts[parts.length - (twoLevel ? 3 : 2)];
  if (PUBLIC_DOMAINS.includes(name)) return "";
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Ajoute le modèle au texte déjà écrit (séparé par une ligne vide), ou le pose tel quel. */
export function insertModel(current: string, model: string): string {
  const cur = current.replace(/\s+$/, "");
  return cur ? `${cur}\n\n${model}` : model;
}

/** Clé stable d'un modèle (favoris) : son id, sinon « défaut : titre » pour les modèles fournis. */
export const modelKey = (t: Template) => t.id ?? `def:${t.title}`;

/** Favoris d'abord (dans l'ordre de la liste), pour la section « Favoris » du sélecteur. */
export function favoriteModels(list: readonly Template[], favs: Readonly<Record<string, unknown>> | null | undefined): Template[] {
  if (!favs) return [];
  return list.filter((t) => !!favs[modelKey(t)]);
}
