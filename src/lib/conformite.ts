/**
 * Zéro conflit (lot 3 de la feuille de route, 2026-12-01). Logique PURE, testée :
 *   - `CONFORMITE` : la check-list loi influence (loi du 9 juin 2023) d'une collab, cochée
 *     dans la carte de la collab (blob agence `collabConformite`, clé = id de la collab) ;
 *   - `conformiteEtat` : ce qui manque, et le point bloquant (contrat écrit au-delà du seuil) ;
 *   - `sponsosRapproches` : un même créateur avec deux marques à moins de 2 jours d'écart
 *     (dates de rendu des briefs), pour espacer les publications.
 * Ce n'est pas un avis juridique : la check-list rappelle les points de la loi.
 */

/** Contrat écrit obligatoire au-delà de ce montant HT (décret n° 2023-1255). */
export const SEUIL_CONTRAT_HT = 1000;

export type ConformiteKey = "contrat" | "mention" | "produits" | "retouche" | "mineur";
export const CONFORMITE: { key: ConformiteKey; label: string; aide: string }[] = [
  { key: "contrat", label: "Contrat écrit signé", aide: `Obligatoire au-delà de ${SEUIL_CONTRAT_HT} € HT : objet, rémunération, droits, mention de la loi.` },
  { key: "mention", label: "Mention « Publicité » ou « Collaboration commerciale »", aide: "Claire et visible pendant toute la vidéo ou sur l'image, pas seulement dans la légende." },
  { key: "produits", label: "Produit autorisé", aide: "Interdits : chirurgie et actes esthétiques, nicotine, paris et crypto non autorisés, animaux, abstention thérapeutique." },
  { key: "retouche", label: "Image retouchée ou virtuelle signalée", aide: "Filtre qui change le visage ou le corps : « Image retouchée » ; image créée par IA : « Image virtuelle »." },
  { key: "mineur", label: "Créateur mineur : autorisation et compte bloqué", aide: "Moins de 16 ans : autorisation des parents et revenus versés sur un compte de la Caisse des dépôts. À cocher aussi si le créateur est majeur." },
];

export type ConformiteCoche = Partial<Record<ConformiteKey, boolean>>;

export function conformiteEtat(c: ConformiteCoche | null | undefined, montantHt: number): { faits: number; total: number; bloquant: string | null } {
  const coche = c ?? {};
  const faits = CONFORMITE.filter((i) => coche[i.key]).length;
  const bloquant = montantHt > SEUIL_CONTRAT_HT && !coche.contrat ? `Contrat écrit obligatoire (plus de ${SEUIL_CONTRAT_HT} € HT)` : null;
  return { faits, total: CONFORMITE.length, bloquant };
}

export type BriefLite = { id: string; brand: string | null; creator: string | null; due: string | null };
export type SponsoProche = { creator: string; brands: string[]; days: string[] };

const day = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
const gap = (a: string, b: string) => Math.abs(Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000));
const norm = (s: string | null) => String(s ?? "").trim().toLowerCase();

/** Deux marques différentes pour un même créateur à moins de `minGap` jours (dates à venir). */
export function sponsosRapproches(briefs: BriefLite[], today: string, minGap = 2): SponsoProche[] {
  const byCreator = new Map<string, { brand: string; day: string; creator: string }[]>();
  for (const b of briefs) {
    const d = day(b.due);
    if (!d || d < today || !b.creator || !b.brand) continue;
    const k = norm(b.creator);
    const list = byCreator.get(k) ?? [];
    list.push({ brand: b.brand.trim(), day: d, creator: b.creator.trim() });
    byCreator.set(k, list);
  }
  const out: SponsoProche[] = [];
  for (const [, list] of byCreator) {
    list.sort((a, b) => a.day.localeCompare(b.day));
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1];
      const b = list[i];
      if (norm(a.brand) !== norm(b.brand) && gap(a.day, b.day) < minGap) {
        out.push({ creator: b.creator, brands: [a.brand, b.brand], days: [a.day, b.day] });
      }
    }
  }
  return out.sort((a, b) => a.days[0].localeCompare(b.days[0]));
}
