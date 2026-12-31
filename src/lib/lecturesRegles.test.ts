import { describe, expect, it } from "vitest";
import setup from "../../supabase/SETUP.sql?raw";
import { DEPEND_DE } from "./lectures";

/*
 * Une liste gardée se relit quand sa table bouge. Si sa règle d'accès regarde AUSSI une autre table,
 * il faut suivre les deux (`DEPEND_DE`) : sinon un téléphone garderait des étapes, des tâches ou des
 * nouvelles qui ne sont plus les siennes. Ce test lit toutes les règles de lecture de SETUP.sql.
 */
const sql = setup.replace(/--[^\n]*/g, "");
const regles = [...sql.matchAll(/create policy\s+"?([\w ]+?)"?\s+on\s+(?:public\.)?(\w+)\s+([^;]*?);/gi)]
  .map((m) => ({ nom: m[1], table: `public.${m[2].toLowerCase()}`, corps: m[3] }))
  .filter((r) => !/for\s+(insert|update|delete)\b/i.test(r.corps))
  .map((r) => ({ ...r, corps: r.corps.split(/with\s+check/i)[0] }));

const autres = (r: (typeof regles)[number]) =>
  [...r.corps.matchAll(/\b(?:from|join)\s+(?:public\.)?(\w+)/gi)].map((m) => `public.${m[1].toLowerCase()}`).filter((t) => t !== r.table);

describe("les règles d'accès et les listes gardées", () => {
  it("lit bien les règles", () => {
    expect(regles.length).toBeGreaterThan(60);
    expect(regles.some((r) => r.table === "public.collab_steps" && autres(r).includes("public.collabs"))).toBe(true);
  });
  it("chaque table regardée par une règle est suivie avec la liste", () => {
    const oublis = regles.flatMap((r) => autres(r).filter((t) => !DEPEND_DE[r.table]?.includes(t)).map((t) => `${r.table} dépend de ${t} (${r.nom})`));
    expect([...new Set(oublis)]).toEqual([]);
  });
});
