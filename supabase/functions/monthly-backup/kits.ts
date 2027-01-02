// ============================================================================
// monthly-backup/kits.ts : les PDF des media kits publiés, copiés un par un dans Google Drive,
// « TTP Suite · Sauvegardes › Media kits » (un fichier par kit, remplacé chaque mois).
// ----------------------------------------------------------------------------
// Ils étaient dans l'archive de la sauvegarde : 197 Mo tenus en mémoire d'un coup, et plus aucune
// sauvegarde ne passait (1er décembre 2026, 1er janvier 2027). Ici, un seul PDF en mémoire à la
// fois, après la sauvegarde elle même : s'il y a un souci, les données sont déjà à l'abri.
// ============================================================================

import { mediakitPages, mediakitSlug, pdfLinksIn } from "../_shared/backup.ts";
import { ensureFolder, putFile } from "../_shared/drive.ts";

export type Kits = { copies: number; total: number };
export type Kit = { nom: string; url: string };

/** Un PDF plus lourd n'est pas copié (la mémoire d'une fonction est comptée). */
export const KIT_MAX = 40 * 1024 * 1024;
/** Temps donné à toute la copie : après, elle s'arrête proprement et l'état dit ce qui manque. */
export const KITS_DELAI = 180_000;

/** Les PDF à copier : un par page de media kit (français, anglais, agence), sans deux fois la même adresse. */
export async function kitsPublies(site: string): Promise<Kit[]> {
  const plan = await fetch(`${site}/sitemap.xml`, { signal: AbortSignal.timeout(15_000) });
  if (!plan.ok) throw new Error(`plan du site : ${plan.status}`);
  const pages = mediakitPages(await plan.text(), site);
  if (!pages.some((p) => p.includes("/mediakit/agence"))) pages.push(`${site}/mediakit/agence/`);
  const kits: Kit[] = [];
  for (const page of pages) {
    const html = await fetch(page, { signal: AbortSignal.timeout(15_000) }).then((r) => (r.ok ? r.text() : r.status >= 500 ? null : "")).catch(() => null);
    const slug = mediakitSlug(page);
    if (html === null) {
      kits.push({ nom: `${slug}.pdf`, url: "" }); // page injoignable : comptée, pas copiée
      continue;
    }
    for (const [i, url] of pdfLinksIn(html, page).entries()) {
      if (!kits.some((k) => k.url === url)) kits.push({ nom: `${slug}${i ? `-${i + 1}` : ""}.pdf`, url });
    }
  }
  return kits;
}

/** Copie les kits dans Drive, l'un après l'autre. Un kit qui rate n'arrête pas les suivants. */
export async function copierKits(token: string, racine: string, kits: readonly Kit[], o: { delai?: number; maintenant?: () => number } = {}): Promise<Kits> {
  const maintenant = o.maintenant ?? Date.now;
  const fin = maintenant() + (o.delai ?? KITS_DELAI);
  const bilan: Kits = { copies: 0, total: kits.length };
  if (!kits.length) return bilan;
  const dossier = await ensureFolder(token, "Media kits", racine);
  for (const k of kits) {
    if (maintenant() > fin) break;
    if (!k.url) continue;
    try {
      const r = await fetch(k.url, { signal: AbortSignal.timeout(30_000) });
      if (!r.ok || Number(r.headers.get("content-length") ?? 0) > KIT_MAX) {
        await r.body?.cancel();
        continue;
      }
      await putFile(token, dossier, k.nom, "application/pdf", new Uint8Array(await r.arrayBuffer()));
      bilan.copies++;
    } catch (e) {
      console.error("monthly-backup media kit", k.nom, String(e).slice(0, 200));
    }
  }
  return bilan;
}
