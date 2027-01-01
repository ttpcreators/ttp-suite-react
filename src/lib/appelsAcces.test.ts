import { describe, expect, it } from "vitest";
import setup from "../../supabase/SETUP.sql?raw";

/*
 * Les appels de Marc ne sont lus que par deux comptes (sql/2027-01-01-appels.sql). Le serveur passe outre les règles
 * de la base : un fichier de plus qui lit ces tables est un chemin de plus. Ajouter un nom ici se décide avec Marc.
 */
const OUVERTS = [
  "src/lib/appelsDb.ts", // l'app : la base juge le compte connecté
  "supabase/functions/ttp-mcp/appels.ts", // le connecteur : refusAppels
  "supabase/functions/ttp-mcp/visio.ts", // noter_visio y range le compte rendu, après refusAppels
  "supabase/functions/alfred-pont/index.ts", // l'iMac y dépose le texte, rien n'en ressort
  "supabase/functions/_shared/backupTables.ts", // exclus des sauvegardes lisibles
];
const sources = {
  ...import.meta.glob<string>(["../**/*.{ts,tsx}", "!../**/*.test.{ts,tsx}"], { query: "?raw", import: "default", eager: true }),
  ...import.meta.glob<string>(["../../supabase/functions/**/*.ts", "!../../supabase/functions/**/*.test.ts"], { query: "?raw", import: "default", eager: true }),
};
const chemin = (f: string) => f.replace(/^\.\.\/\.\.\//, "").replace(/^\.\.\//, "src/").replace(/^\.\//, "src/lib/");

describe("les appels de Marc : aucun autre chemin", () => {
  it("recherche générale, notifications, exports et rapports ne touchent pas à ces tables", () => {
    const qui = Object.entries(sources).filter(([, code]) => /appels_(resumes|textes|lecteurs)|chercher_appels/.test(code.replace(/^\s*(\/\/|\*|\/\*).*$/gm, ""))).map(([f]) => chemin(f));
    expect(Object.keys(sources).length).toBeGreaterThan(300);
    expect(qui.filter((f) => f !== "src/lib/lectures.ts").sort()).toEqual([...OUVERTS].sort());
  });
  it("aucun déclencheur de la base ne recopie un appel dans un journal ou un évènement", () => {
    const poses = [...setup.matchAll(/create trigger (\w+)[^;]*? on public\.appels_\w+/g)].map((m) => m[1]);
    expect([...new Set(poses)]).toEqual(["zz_compter_tout_de_suite"]);
  });
});
