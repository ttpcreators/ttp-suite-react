/**
 * Mémoire d'un créateur (table `agent.memoire_createurs`) : ce que l'agence sait de lui au-delà
 * des chiffres (refus, envies, disponibilités, préférences de tournage, anniversaire…). Alfred
 * l'écrit avec l'outil `memoire_createur` ; la fiche créateur la montre dans le bloc « À savoir »
 * (components/suivi-createur.tsx) et permet d'y ajouter ou d'en retirer une note.
 * La base ne la donne qu'aux FONDATEURS (règle `is_founder()`), comme la page Agents.
 * Logique PURE, testée par memoireCreateur.test.ts.
 */
import { norm } from "./creatorTracking";

// Le repli d'écriture tant que la base refuse « refus » et « envie » (règle partagée avec Alfred).
export { categorieRefusee, repliAncien } from "../../supabase/functions/_shared/memoireCategories.ts";

export type NoteMemoire = {
  id: string;
  /** Nom du créateur, en minuscules (tel qu'Alfred l'a écrit). */
  creatrice: string;
  categorie: string;
  info: string;
  /** Jour dont parle la note (anniversaire, voyage…), AAAA-MM-JJ. */
  date: string | null;
  /** Qui l'a notée. */
  source: string | null;
  cree_le: string;
};

const prenom = (nom: string) => norm(nom).split(/\s+/)[0] ?? "";

/**
 * Les notes qui vont sur la fiche de `name` : celles écrites à son nom entier. Une note écrite
 * au prénom seul lui revient quand personne d'autre au roster ne porte ce prénom (et que
 * personne ne s'appelle exactement comme ça) ; dans le doute elle n'est montrée sur aucune
 * fiche, plutôt que sur la mauvaise. `roster` à null : pas encore lu, le prénom seul attend.
 */
export function notesDe<N extends { creatrice: string }>(notes: readonly N[] | null | undefined, name: string, roster: readonly { name: string }[] | null): N[] {
  const k = norm(name);
  if (!k) return [];
  const p = prenom(name);
  const autres = (roster ?? []).map((c) => norm(c.name)).filter((n) => n && n !== k);
  const prenomAMoi = roster !== null && p !== k && !autres.some((n) => n === p || prenom(n) === p);
  return (notes ?? []).filter((n) => {
    const qui = norm(n.creatrice);
    return qui === k || (prenomAMoi && qui === p);
  });
}

// ── Rangement pour la fiche ─────────────────────────────────────────────────────

/**
 * L'ordre de lecture sur la fiche : d'abord ce qui évite une erreur (ce qu'il refuse), puis ce
 * qui aide à lui proposer quelque chose, puis le reste. Mêmes libellés que la page Agents.
 */
export const MEMOIRE_CATEGORIES: readonly { value: string; label: string }[] = [
  { value: "refus", label: "Refus" },
  { value: "envie", label: "Envie" },
  { value: "disponibilite", label: "Disponibilité" },
  { value: "preference_tournage", label: "Préférence de tournage" },
  { value: "objectif", label: "Objectif" },
  { value: "projet", label: "Projet" },
  { value: "voyage", label: "Voyage" },
  { value: "examen", label: "Examen" },
  { value: "anniversaire", label: "Anniversaire" },
];

/**
 * Avant le 9 déc. 2026, un refus était rangé en « préférence de tournage » et une envie en
 * « objectif », reconnus à un préfixe dans le texte (supabase/functions/_shared/memoireCategories.ts).
 */
const ANCIENS: readonly { de: string; prefixe: RegExp; vers: string }[] = [
  { de: "preference_tournage", prefixe: /^\s*REFUS\s*:\s*/i, vers: "refus" },
  { de: "objectif", prefixe: /^\s*ENVIE\s*:\s*/i, vers: "envie" },
];
const PREFIXE: Record<string, RegExp> = { refus: /^\s*REFUS\s*:\s*/i, envie: /^\s*ENVIE\s*:\s*/i };

/** La catégorie et le texte à montrer (le préfixe d'une ancienne note est retiré : la fiche le dit déjà). */
function lire(n: Pick<NoteMemoire, "categorie" | "info">): { categorie: string; texte: string } {
  const info = String(n.info ?? "").trim();
  const ancien = ANCIENS.find((a) => a.de === n.categorie && a.prefixe.test(info));
  const categorie = ancien ? ancien.vers : n.categorie;
  const p = PREFIXE[categorie];
  if (!p || !p.test(info)) return { categorie, texte: info };
  const sans = info.replace(p, "").trim();
  return { categorie, texte: sans.charAt(0).toUpperCase() + sans.slice(1) };
}

export type GroupeMemoire<N> = { categorie: string; libelle: string; notes: (N & { texte: string })[] };

/** Les notes rangées par catégorie, refus d'abord ; dans une catégorie, la plus récente d'abord. */
export function rangerMemoire<N extends NoteMemoire>(notes: readonly N[]): GroupeMemoire<N>[] {
  const groupes = new Map<string, (N & { texte: string })[]>();
  for (const n of [...notes].sort((a, b) => String(b.cree_le ?? "").localeCompare(String(a.cree_le ?? "")))) {
    const { categorie, texte } = lire(n);
    if (!groupes.has(categorie)) groupes.set(categorie, []);
    groupes.get(categorie)!.push({ ...n, texte });
  }
  const rang = (c: string) => {
    const i = MEMOIRE_CATEGORIES.findIndex((x) => x.value === c);
    return i < 0 ? MEMOIRE_CATEGORIES.length : i;
  };
  return [...groupes.entries()]
    .sort((a, b) => rang(a[0]) - rang(b[0]) || a[0].localeCompare(b[0]))
    .map(([categorie, liste]) => ({ categorie, libelle: MEMOIRE_CATEGORIES.find((x) => x.value === categorie)?.label ?? categorie, notes: liste }));
}

// ── Écriture depuis la fiche ────────────────────────────────────────────────────

/**
 * La note `n` en tête de la liste, jamais deux fois : une note qu'on vient d'ajouter, ou le retour
 * arrière d'une suppression qui a échoué. Si une relecture l'a déjà rendue entre-temps, la liste
 * reste telle quelle.
 */
export function noteEnTete<N extends { id: string }>(notes: readonly N[], n: N): N[] {
  return notes.some((x) => x.id === n.id) ? [...notes] : [n, ...notes];
}

/** Longueur maximale d'une note (la même que l'outil d'Alfred). */
export const MEMOIRE_INFO_MAX = 1000;

/**
 * La ligne à enregistrer, écrite comme Alfred l'écrit (nom en minuscules, texte nettoyé, date
 * AAAA-MM-JJ ou rien) ; null si la note n'est pas complète : pas de texte, pas de créateur,
 * catégorie inconnue.
 */
export function noteAEcrire(saisie: { createur: string; categorie: string; info: string; date?: string | null; source: string }): {
  creatrice: string; categorie: string; info: string; date: string | null; source: string;
} | null {
  const creatrice = norm(saisie.createur);
  const info = String(saisie.info ?? "").trim().slice(0, MEMOIRE_INFO_MAX);
  if (!creatrice || !info || !MEMOIRE_CATEGORIES.some((c) => c.value === saisie.categorie)) return null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(saisie.date ?? "")) ? String(saisie.date) : null;
  return { creatrice, categorie: saisie.categorie, info, date, source: saisie.source.trim() };
}
