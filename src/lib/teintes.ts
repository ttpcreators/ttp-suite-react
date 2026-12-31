/**
 * Les couleurs vives de l'app (Marc, 31 déc. 2026 : « faut que ce soit pétant, propre, pas un truc fade »), celles
 * d'iOS. Elles servent aux initiales d'une marque ou d'une personne sans logo ni photo et aux rendez-vous du
 * planning. Jamais derrière l'icône d'une page ou d'une ligne : Marc trouve que « ça fait IA » (`IconeLigne`).
 * Un statut garde les siennes (`statusTone.ts`).
 */
export type Teinte = "bleu" | "vert" | "orange" | "rouge" | "violet" | "rose" | "indigo" | "cyan" | "gris";

const NOMS: Teinte[] = ["bleu", "orange", "violet", "vert", "rose", "indigo", "cyan"];

/** Toujours la même couleur pour un même nom, quel que soit l'écran. Classe à poser avec `initiales-vives`. */
export function teinteDuNom(nom: string): Teinte {
  const n = nom.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();
  let h = 7;
  for (const c of n) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return NOMS[h % NOMS.length];
}
