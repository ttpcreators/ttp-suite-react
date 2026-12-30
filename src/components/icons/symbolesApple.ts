import { estAppNative } from "@/lib/appNative";
import { natif } from "@/lib/natif";

/**
 * Dans l'app iPhone, les icônes sont celles d'Apple (SF Symbols), dessinées par iOS au lancement
 * (Marc, 29 déc. 2026 : « je veux les vraies icônes Apple »). Leur licence les réserve aux apps qui
 * tournent sur les appareils d'Apple : aucune n'est rangée dans le dépôt ni envoyée au site, qui
 * garde les dessins libres de `ttp-icons.tsx`. Si le pont ne répond pas, ou si cet iOS ne connaît
 * pas un symbole, l'app garde aussi le dessin libre.
 */
export const DANS_APP_IPHONE = estAppNative();

/** Côté du carré demandé à iOS, en pixels : net jusqu'à 32 points sur un écran 3x. */
const COTE = 96;

type PontSymboles = { symboles(o: { noms: string[]; cote: number; poids: "regular" | "medium" }): Promise<{ images: Record<string, string> }> };

const noms = new Set<string>();
const abonnes = new Set<() => void>();
let images: Record<string, string> = {};
let demande = false;

async function charger(): Promise<void> {
  const r = await natif((p) => (p as unknown as PontSymboles).symboles({ noms: [...noms], cote: COTE, poids: "regular" }));
  if (!r?.images) return;
  images = Object.fromEntries(Object.entries(r.images).map(([nom, png]) => [nom, `url("data:image/png;base64,${png}") center / contain no-repeat`]));
  abonnes.forEach((f) => f());
}

/** Chaque icône annonce son symbole ; iOS les dessine tous en un seul appel. */
export function annoncerSymbole(nom: string | null): void {
  if (!DANS_APP_IPHONE || !nom) return;
  noms.add(nom);
  if (demande) return;
  demande = true;
  queueMicrotask(() => void charger());
}

export function abonnerSymboles(f: () => void): () => void {
  abonnes.add(f);
  return () => void abonnes.delete(f);
}

/** Le symbole en masque CSS (teinté par la couleur du texte), ou null tant qu'iOS ne l'a pas donné. */
export const masqueSymbole = (nom: string | null): string | null => (nom && images[nom]) || null;
