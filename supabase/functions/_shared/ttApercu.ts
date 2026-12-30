// ============================================================================
// _shared/ttApercu.ts : images de l'aperçu TikTok des media kits.
// ----------------------------------------------------------------------------
// Logique PURE (testée par ttApercu.test.ts). Les adresses d'image de TikTok
// (photo de profil, couverture des vidéos) expirent au bout de quelques heures :
// tt-sync copie la photo et la couverture des APERCU_SIZE dernières vidéos dans le
// bucket public `avatars` (dossier tt/<créateur>/), et range le chemin dans
// creators.tt (`avatarThumb`, `recent[].thumb`). La vue public_mediakit les montre
// sur la page « Ses comptes » du media kit (sql/2026-12-18-mediakit-apercus-comptes).
// ============================================================================

export const APERCU_SIZE = 6;

const safe = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "");

/** Dossier des images TikTok d'un créateur dans le bucket `avatars`. */
export function ttDir(creatorId: string): string {
  return `tt/${safe(creatorId)}`;
}
/** Chemin de la couverture copiée d'une vidéo. */
export function ttThumbPath(creatorId: string, videoId: string): string {
  return `${ttDir(creatorId)}/${safe(videoId)}.jpg`;
}
/** Chemin de la photo de profil copiée. */
export function ttAvatarPath(creatorId: string): string {
  return `${ttDir(creatorId)}/avatar.jpg`;
}

type Video = { id?: unknown; cover?: unknown; thumb?: unknown };

/**
 * Reprend les images déjà copiées (par id de vidéo) et dit lesquelles copier :
 * seulement les APERCU_SIZE premières vidéos, avec une couverture en https.
 */
export function thumbsToCopy(recent: Video[], prev: unknown): { known: Map<string, string>; todo: { id: string; cover: string }[] } {
  const known = new Map<string, string>();
  if (Array.isArray(prev)) {
    for (const p of prev as Video[]) {
      if (p && typeof p.id === "string" && typeof p.thumb === "string") known.set(p.id, p.thumb);
    }
  }
  const todo: { id: string; cover: string }[] = [];
  for (const v of recent.slice(0, APERCU_SIZE)) {
    const id = typeof v?.id === "string" ? v.id : "";
    const cover = typeof v?.cover === "string" ? v.cover : "";
    if (!id || known.has(id) || !/^https:\/\//.test(cover)) continue;
    todo.push({ id, cover });
  }
  return { known, todo };
}

/** Pose `thumb` sur les APERCU_SIZE premières vidéos qui ont une image copiée. */
export function withThumbs<T extends Video>(recent: T[], thumbs: Map<string, string>): (T & { thumb?: string })[] {
  return recent.map((v, i) => {
    const id = typeof v?.id === "string" ? v.id : "";
    const { thumb: _old, ...rest } = v as T & { thumb?: unknown };
    const t = i < APERCU_SIZE ? thumbs.get(id) : undefined;
    return (t ? { ...rest, thumb: t } : rest) as T & { thumb?: string };
  });
}

/** Fichiers du dossier à effacer : ni la photo de profil, ni une image encore montrée. */
export function staleTtThumbs(creatorId: string, files: string[], recent: { thumb?: unknown }[]): string[] {
  const dir = ttDir(creatorId);
  const keep = new Set(recent.map((v) => (typeof v.thumb === "string" ? v.thumb : "")).filter(Boolean));
  keep.add(ttAvatarPath(creatorId));
  return files.map((f) => `${dir}/${f}`).filter((p) => !keep.has(p));
}
