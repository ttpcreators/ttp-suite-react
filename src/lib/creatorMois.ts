import { cents } from "./invoice";
import type { OwedLine } from "./creatorOwed";

/**
 * « Ce mois-ci » (espace créateur, page Gains, demande de Marc 2026-12-01) : ce qu'elle peut
 * toucher d'ici la fin du mois, à partir des lignes « Ce qu'on te doit » (creatorOwed.ts),
 * en NET. Logique PURE, testée.
 *   - `arrive`  : la marque a payé, le versement de l'agence arrive ;
 *   - `marques` : la marque doit payer d'ici la fin du mois (échéance du mois ou déjà passée) ;
 *   - `verse`   : déjà versé ce mois-ci.
 * Une facture sans échéance connue n'est pas comptée dans `marques` (on ne promet rien).
 */
export type MoisLigne = { key: string; brand: string; amount: number; status: "arrive" | "marque"; date: string | null };
export type Mois = {
  /** AAAA-MM du mois. */
  mois: string;
  arrive: number;
  marques: number;
  verse: number;
  /** arrive + marques : ce qui peut encore tomber ce mois-ci. */
  total: number;
  lignes: MoisLigne[];
};

export function ceMois(lines: OwedLine[] | null | undefined, today: string): Mois {
  const mois = today.slice(0, 7);
  const fin = `${mois}-31`;
  let arrive = 0;
  let marques = 0;
  let verse = 0;
  const lignes: MoisLigne[] = [];
  for (const l of lines ?? []) {
    if (l.status === "verse") {
      if (l.date && l.date.slice(0, 7) === mois) verse += l.amount;
      continue;
    }
    if (l.status === "arrive") {
      arrive += l.amount;
      lignes.push({ key: l.key, brand: l.brand, amount: l.amount, status: "arrive", date: l.date });
      continue;
    }
    if (l.date && l.date <= fin) {
      marques += l.amount;
      lignes.push({ key: l.key, brand: l.brand, amount: l.amount, status: "marque", date: l.date });
    }
  }
  // Le versement qui arrive d'abord, puis les échéances les plus proches.
  lignes.sort((a, b) => (a.status === b.status ? String(a.date ?? "").localeCompare(String(b.date ?? "")) : a.status === "arrive" ? -1 : 1));
  arrive = cents(arrive);
  marques = cents(marques);
  return { mois, arrive, marques, verse: cents(verse), total: cents(arrive + marques), lignes };
}
