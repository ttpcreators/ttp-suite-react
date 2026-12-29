import { describe, expect, it } from "vitest";
import setup from "../../supabase/SETUP.sql?raw";

/*
 * supabase/SETUP.sql doit suffire à recréer la base. Tout ce qu'un fichier daté de supabase/sql
 * ajoute y est donc recopié, dans sa dernière version (règle de supabase/sql/README.md). Le
 * 29/12/2026, 61 éléments y manquaient, dont des protections, certains depuis un mois, sans que
 * rien ne le dise. Ce test lit les fichiers, sans base : il voit un oubli, pas une erreur de SQL.
 * Les droits eux-mêmes s'essaient sur une base locale (scripts/rls-freelance/droits-setup.sql).
 */
const fichiers = import.meta.glob<string>("../../supabase/sql/20*.sql", { query: "?raw", import: "default", eager: true });

/** Fichiers laissés hors de SETUP.sql exprès, avec la raison. Les tâches planifiées (cron.schedule) n'y vont jamais. */
const DEHORS: Record<string, string> = {
  "2026-11-30-contenus-500mo.sql": "attend le « oui » de Marc (vidéos jusqu'à 500 Mo)",
};

const dates = Object.entries(fichiers)
  .map(([chemin, sql]) => ({ nom: chemin.split("/").pop() ?? chemin, sql }))
  .sort((a, b) => (a.nom < b.nom ? -1 : 1));
const suivis = dates.filter((f) => !(f.nom in DEHORS));

const NOM = String.raw`((?:"[^"]+"|\w+)(?:\.(?:"[^"]+"|\w+))?)`;
const SI = String.raw`(?:if (?:not )?exists\s+)?`;
const forme = (texte: string) => new RegExp(texte, "gi");
const complet = (nom: string) => (nom.includes(".") ? nom : `public.${nom}`).replace(/"/g, "").toLowerCase();
const nu = (nom: string) => nom.replace(/"/g, "");
const sansCommentaires = (sql: string) => sql.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

type Trouve = { a: number; cle: string; cree: boolean };
const FORMES: [RegExp, boolean, (m: RegExpMatchArray) => string][] = [
  [forme(String.raw`create table\s+${SI}${NOM}\s*\(`), true, (m) => `table ${complet(m[1])}`],
  [forme(String.raw`drop table\s+${SI}${NOM}`), false, (m) => `table ${complet(m[1])}`],
  [forme(String.raw`create (?:or replace )?(?:materialized )?view\s+${SI}${NOM}`), true, (m) => `vue ${complet(m[1])}`],
  [forme(String.raw`drop (?:materialized )?view\s+${SI}${NOM}`), false, (m) => `vue ${complet(m[1])}`],
  [forme(String.raw`create (?:or replace )?function\s+${NOM}\s*\(`), true, (m) => `fonction ${complet(m[1])}`],
  [forme(String.raw`drop function\s+${SI}${NOM}`), false, (m) => `fonction ${complet(m[1])}`],
  [forme(String.raw`create (?:unique )?index\s+(?:concurrently\s+)?${SI}(\w+)\s+on`), true, (m) => `index ${m[1]}`],
  [forme(String.raw`drop index\s+(?:concurrently\s+)?${SI}(?:\w+\.)?(\w+)`), false, (m) => `index ${m[1]}`],
  [forme(String.raw`create (?:or replace )?(?:constraint )?trigger\s+(\w+)\s[^;]*?\son\s+${NOM}`), true, (m) => `déclencheur ${complet(m[2])}.${m[1]}`],
  [forme(String.raw`drop trigger\s+${SI}(\w+)\s+on\s+${NOM}`), false, (m) => `déclencheur ${complet(m[2])}.${m[1]}`],
  [forme(String.raw`create policy\s+("[^"]+"|\w+)\s+on\s+${NOM}`), true, (m) => `règle ${complet(m[2])}.${nu(m[1])}`],
  [forme(String.raw`drop policy\s+${SI}("[^"]+"|\w+)\s+on\s+${NOM}`), false, (m) => `règle ${complet(m[2])}.${nu(m[1])}`],
  [forme(String.raw`insert into storage\.buckets[^;]*?values\s*\(\s*'(\w+)'`), true, (m) => `dossier de stockage ${m[1]}`],
];

/** Les objets qu'un script crée et ceux qu'il retire, dans l'ordre du texte. */
function objets(sql: string): { cree: Set<string>; retire: Set<string> } {
  const texte = sansCommentaires(sql);
  const trouves: Trouve[] = FORMES.flatMap(([f, cree, cle]) => [...texte.matchAll(f)].map((m) => ({ a: m.index, cle: cle(m), cree })));
  for (const m of texte.matchAll(forme(String.raw`alter table\s+(?:only\s+)?${SI}${NOM}([^;]*);`))) {
    for (const c of m[2].matchAll(/\b(add|drop) column\s+(?:if (?:not )?exists\s+)?"?(\w+)"?/gi)) {
      trouves.push({ a: m.index + c.index, cle: `colonne ${complet(m[1])}.${c[2]}`, cree: c[1].toLowerCase() === "add" });
    }
  }
  const cree = new Set<string>();
  const retire = new Set<string>();
  for (const t of trouves.sort((x, y) => x.a - y.a)) {
    (t.cree ? cree : retire).add(t.cle);
    (t.cree ? retire : cree).delete(t.cle);
  }
  return { cree, retire };
}

/** La colonne (« schéma.table.colonne ») est écrite dans le « create table » de cette table. */
function dansCreateTable(sql: string, colonne: string): boolean {
  const [schema, table, nom] = colonne.split(".");
  const debut = new RegExp(String.raw`create table\s+${SI}(?:${schema}\.)?${table}\s*\(`, "i").exec(sql);
  if (!debut) return false;
  const fin = sql.indexOf("\n);", debut.index);
  return new RegExp(String.raw`(?:^|[\s,(])"?${nom}"?\s+\w`, "i").test(sql.slice(debut.index + debut[0].length, fin === -1 ? undefined : fin));
}

/** Le corps de chaque fonction, dans sa dernière définition du script, sans commentaires ni mise en page. */
function fonctions(sql: string): Map<string, string> {
  const f = forme(String.raw`create (?:or replace )?function\s+${NOM}\s*\([\s\S]*?\bas\s+(\$\w*\$)([\s\S]*?)\2`);
  return new Map([...sql.matchAll(f)].map((m) => [complet(m[1]), sansCommentaires(m[3]).replace(/\s+/g, " ").trim()]));
}

/** Le texte de chaque règle d'accès (créée, ou changée par « alter policy »), sans mise en page. */
function regles(sql: string): Map<string, string> {
  // Une règle posée par « execute '…' || '…' » se lit comme les autres.
  const texte = sansCommentaires(sql).replace(/'\s*\|\|\s*'/g, "");
  const f = forme(String.raw`(?:create|alter) policy\s+("[^"]+"|\w+)\s+on\s+${NOM}([^;]*);`);
  const net = (regle: string) =>
    regle
      .toLowerCase()
      // (select is_agency()) et is_agency() donnent les mêmes droits : la première est plus rapide.
      .replace(/\(\s*select\s+(?:public\.)?(is_agency|is_founder|my_creator)\(\)\s*\)/g, "$1()")
      .replace(/public\.|'\s*$/g, "")
      .replace(/\s+/g, " ")
      .replace(/\s*([(),=])\s*/g, "$1")
      .trim();
  return new Map([...texte.matchAll(f)].map((m) => [`${complet(m[2])}.${nu(m[1])}`, net(m[3])]));
}

/** Les tables dont le script donne (grant) ou retire (revoke) les droits à ce rôle, nommément. */
function droitsEcrits(sql: string, role: string): Set<string> {
  const f = forme(String.raw`\b(?:grant|revoke)\s[^;]*?\son\s+(?:table\s+)?([^;]*?)\s+(?:to|from)\s+([^;]*);`);
  return new Set(
    [...sansCommentaires(sql).matchAll(f)]
      .filter((m) => m[2].split(",").some((r) => r.trim().toLowerCase() === role))
      .flatMap((m) => m[1].split(",").map((table) => complet(table.trim()))),
  );
}
const tablesCreees = (sql: string) => [...objets(sql).cree].filter((cle) => cle.startsWith("table public.")).map((cle) => cle.slice(6));

/** Ce qui est présent dans SETUP.sql, mais plus ancien que dans le dernier fichier daté qui le définit. */
function depasses(lire: (sql: string) => Map<string, string>): string[] {
  const derniers = new Map<string, { jour: string; versions: string[]; nom: string }>();
  for (const { nom, sql } of suivis) {
    const jour = nom.slice(0, 10);
    for (const [cle, texte] of lire(sql)) {
      const deja = derniers.get(cle);
      // Deux fichiers du même jour : l'ordre ne se lit pas dans leur nom, les deux versions sont admises.
      if (deja?.jour === jour) deja.versions.push(texte);
      else derniers.set(cle, { jour, versions: [texte], nom });
    }
  }
  const ici = lire(setup);
  // La fin suffit : « alter policy » ne redonne que les conditions, pas le début de la règle.
  return [...derniers].filter(([cle, { versions }]) => ici.has(cle) && !versions.some((v) => ici.get(cle)?.endsWith(v))).map(([cle, { nom }]) => `${nom} : ${cle}`);
}

const A_RECOPIER = "Une version plus récente existe dans ce fichier daté : la recopier dans supabase/SETUP.sql";

describe("SETUP.sql : tout ce qui est dans les fichiers datés y est", () => {
  it("aucun oubli : table, colonne, fonction, déclencheur, règle, index, vue, dossier de stockage", () => {
    const attendus = new Map<string, string>();
    for (const { nom, sql } of suivis) {
      const { cree, retire } = objets(sql);
      for (const cle of retire) attendus.delete(cle);
      for (const cle of cree) attendus.set(cle, nom);
    }
    expect(attendus.size).toBeGreaterThan(300);
    const { cree: presents } = objets(setup);
    const texte = sansCommentaires(setup);
    const oublies = [...attendus]
      .filter(([cle]) => !presents.has(cle))
      // Une colonne ajoutée après coup peut être écrite dans le « create table » de SETUP.sql.
      .filter(([cle]) => !(cle.startsWith("colonne ") && dansCreateTable(texte, cle.slice(8))))
      // Règle des freelances : le bloc de fin de SETUP.sql la pose sur chaque table (vérifié par scripts/rls-freelance/lancer.sh).
      .filter(([cle]) => !cle.endsWith(".sans_freelance"))
      .map(([cle, nom]) => `${nom} : ${cle}`);
    expect(oublies, "À recopier dans supabase/SETUP.sql, près de son sujet (ou à noter dans DEHORS, avec la raison)").toEqual([]);
  });

  it("chaque fonction y est dans sa dernière version", () => {
    expect(fonctions(setup).size).toBeGreaterThan(100);
    expect(depasses(fonctions), A_RECOPIER).toEqual([]);
  });

  it("chaque règle d'accès y est dans sa dernière version", () => {
    expect(regles(setup).size).toBeGreaterThan(100);
    expect(depasses(regles), A_RECOPIER).toEqual([]);
  });

  /*
   * Un projet Supabase créé depuis le 30/05/2026 ne donne plus aucun droit d'office : une table
   * sans droit écrit y serait illisible pour l'app (il en manquait 54 le 29/12/2026).
   */
  it("chaque table écrit les droits d'un compte connecté", () => {
    const ecrits = droitsEcrits(setup, "authenticated");
    expect(tablesCreees(setup).length).toBeGreaterThan(80);
    expect(tablesCreees(setup).filter((table) => !ecrits.has(table)), "Écrire « grant … to authenticated » ou « revoke … from authenticated » à côté de la table").toEqual([]);
  });

  it("le bloc « DROITS DE L'API » reste le dernier : il couvre tout ce qui est créé avant lui", () => {
    const texte = sansCommentaires(setup);
    const bloc = texte.lastIndexOf("grant all on all tables in schema public to service_role;");
    expect(bloc).toBeGreaterThan(0);
    expect([...objets(texte.slice(bloc)).cree], "À remonter au-dessus de ce bloc").toEqual([]);
  });

  it("une nouvelle table arrive complète : ses droits, et la règle des freelances", () => {
    // Depuis le 29/12/2026. La base en ligne ne lit que les fichiers datés, jamais SETUP.sql.
    const recents = dates.filter((f) => f.nom >= "2026-12-29").map((f) => f.sql).join("\n");
    const compte = droitsEcrits(recents, "authenticated");
    const serveur = droitsEcrits(recents, "service_role");
    const { cree } = objets(recents);
    const manques = tablesCreees(recents).flatMap((table) => [
      ...(compte.has(table) ? [] : [`${table} : droits d'un compte connecté`]),
      ...(serveur.has(table) ? [] : [`${table} : droits du serveur (service_role)`]),
      ...(cree.has(`règle ${table}.sans_freelance`) ? [] : [`${table} : règle sans_freelance`]),
    ]);
    expect(manques, "À ajouter dans le fichier daté qui crée la table (modèle : 2026-12-29-signatures.sql)").toEqual([]);
  });

  it("les fichiers laissés dehors existent encore", () => {
    expect(Object.keys(DEHORS).filter((nom) => !dates.some((f) => f.nom === nom))).toEqual([]);
  });
});
