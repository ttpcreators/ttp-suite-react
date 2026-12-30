/**
 * Une photo prête à entrer dans un document PDF : réduite, et portée par le document lui-même.
 * Une adresse d'image se charge parfois après l'impression ; là, elle est déjà dedans. Une photo
 * qui ne vient pas (hors connexion, supprimée, trop lente) rend null : le document se fait sans elle.
 */
export async function photoDocument(url: string | null | undefined, largeur = 560, hauteur = 724): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const image = await createImageBitmap(await res.blob());
    const echelle = Math.max(largeur / image.width, hauteur / image.height);
    const toile = document.createElement("canvas");
    toile.width = largeur;
    toile.height = hauteur;
    const w = image.width * echelle;
    const h = image.height * echelle;
    // Un visage est plutôt en haut de la photo : on coupe surtout le bas.
    toile.getContext("2d")!.drawImage(image, (largeur - w) / 2, (hauteur - h) * 0.22, w, h);
    return toile.toDataURL("image/jpeg", 0.86);
  } catch {
    return null;
  }
}
