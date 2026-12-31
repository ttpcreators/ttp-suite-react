/**
 * La recherche de l'espace créateur (Marc, 31 déc. 2026 : « ça peut toujours servir »). Elle ne demande rien au
 * serveur : elle cherche dans ce que l'espace a déjà lu, donc seulement dans ce que le créateur a le droit de voir.
 * Logique pure : chaque ligne porte le lien qui ouvre l'objet lui-même (src/lib/deepLink.ts).
 */
import { buildDeepLink } from "./deepLink";
import { fmtDay } from "./dates";
import { normSearch } from "./pageAliases";

export type SorteTrouvee = "collab" | "tache" | "rdv" | "document" | "facture" | "idee" | "cadeau";
export type Trouve = { sorte: SorteTrouvee; id: string; titre: string; detail: string; lien: string };

type Texte = string | null | undefined;
export type SourcesRecherche = {
  collabs: readonly { id: string; brand: string; title: Texte; deliverables: Texte; done: boolean; objet: string }[];
  taches: readonly { id: string; text: string; descr?: Texte; due?: Texte; done: boolean }[];
  rdvs: readonly { id: string; title: Texte; date: Texte; time?: Texte; description?: Texte }[];
  documents: readonly { id: string; name: string; created_at?: Texte }[];
  /** Sans montant : la recherche dit où aller, les gains se lisent dans « Gains ». */
  factures: readonly { ref: Texte; party: Texte; date?: Texte }[];
  idees: readonly { id: string; text: string }[];
  cadeaux: readonly { id: string; brand?: Texte; product?: Texte }[];
};

/** Au plus autant de lignes par sorte : au-delà, on précise sa recherche. */
const PAR_SORTE = 5;

/** Chaque mot tapé se retrouve quelque part, accents et majuscules mis à part. */
export function correspond(q: string, ...textes: Texte[]): boolean {
  const mots = normSearch(q).split(/\s+/).filter(Boolean);
  const ou = normSearch(textes.filter(Boolean).join(" "));
  return mots.length > 0 && mots.every((m) => ou.includes(m));
}

const lien = (tab: string, item?: string) => buildDeepLink({ open: "cs-tab", tab, ...(item ? { item } : {}) });
const suite = (...x: Texte[]) => x.filter((y) => y && y !== "—").join(" · ");

export function rechercheCreateur(q: string, s: SourcesRecherche, locale?: string): Trouve[] {
  if (q.trim().length < 2) return [];
  const jour = (x: Texte) => (x ? fmtDay(x, locale) : "");
  const prendre = <X>(l: readonly X[], textes: (x: X) => Texte[], rendre: (x: X) => Trouve) => l.filter((x) => correspond(q, ...textes(x))).slice(0, PAR_SORTE).map(rendre);
  // Ce qui est en cours passe devant ce qui est fini.
  const enCoursDabord = <X extends { done: boolean }>(l: readonly X[]) => [...l].sort((a, b) => +a.done - +b.done);
  return [
    ...prendre(enCoursDabord(s.collabs), (c) => [c.brand, c.title, c.deliverables], (c) => ({ sorte: "collab", id: c.id, titre: c.brand, detail: suite(c.title ?? c.deliverables), lien: lien("missions", c.objet) })),
    ...prendre(enCoursDabord(s.taches), (x) => [x.text, x.descr], (x) => ({ sorte: "tache", id: x.id, titre: x.text, detail: jour(x.due), lien: lien("todo", x.id) })),
    ...prendre([...s.rdvs].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")), (e) => [e.title, e.description], (e) => ({ sorte: "rdv", id: e.id, titre: e.title ?? "", detail: suite(jour(e.date), e.time), lien: lien("planning", e.id) })),
    ...prendre(s.documents, (d) => [d.name], (d) => ({ sorte: "document", id: d.id, titre: d.name, detail: jour(d.created_at), lien: lien("documents", d.id) })),
    ...prendre(s.factures, (f) => [f.party, f.ref], (f) => ({ sorte: "facture", id: f.ref ?? f.party ?? "", titre: f.party || f.ref || "", detail: suite(f.ref !== f.party ? f.ref : "", jour(f.date)), lien: lien("gains") })),
    ...prendre(s.idees, (i) => [i.text], (i) => ({ sorte: "idee", id: i.id, titre: i.text, detail: "", lien: lien("ideas", i.id) })),
    ...prendre(s.cadeaux, (g) => [g.brand, g.product], (g) => ({ sorte: "cadeau", id: g.id, titre: g.brand || g.product || "", detail: suite(g.brand ? g.product : ""), lien: lien("gifting", g.id) })),
  ];
}
