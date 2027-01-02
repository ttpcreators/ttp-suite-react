import { describe, expect, it } from "vitest";
import { TAG_ALFRED } from "../../supabase/functions/_shared/tacheResponsable.ts";
import { ALFRED, choixResponsable, erreurResponsable, filtrerQui, libelleResponsable, LIBRE, mesTaches, optionsResponsable, type Personne } from "./todoResponsable";

const A = "u-a";
const B = "u-b";
const F = "u-f";
const equipe: Personne[] = [
  { user_id: A, nom: "Alex", genre: "agence" },
  { user_id: B, nom: "Bea", genre: "agence" },
  { user_id: F, nom: "Fanny", genre: "freelance" },
];
type T = { id?: number; source?: string; done?: boolean; assignee?: string | null; assigned_by?: string | null; tag?: string | null };
const t = (o: T): T => ({ source: "agency", done: false, assignee: null, assigned_by: null, ...o });

describe("libelleResponsable", () => {
  it("dit Libre quand personne ne s'en charge", () => {
    expect(libelleResponsable(t({}), equipe)).toEqual({ qui: "Libre", de: null, libre: true });
  });
  it("donne le nom, et « de » quand quelqu'un d'autre l'a donnée", () => {
    expect(libelleResponsable(t({ assignee: B, assigned_by: A }), equipe)).toEqual({ qui: "Bea", de: "Alex", libre: false });
  });
  it("pas de « de » quand on l'a créée ou prise soi-même", () => {
    expect(libelleResponsable(t({ assignee: B, assigned_by: B }), equipe)?.de).toBeNull();
    expect(libelleResponsable(t({ assignee: B }), equipe)?.de).toBeNull();
  });
  it("rien pour une tâche écrite par un créateur", () => {
    expect(libelleResponsable(t({ source: "creator" }), equipe)).toBeNull();
  });
  it("un compte qui n'est plus dans la liste reste affiché", () => {
    expect(libelleResponsable(t({ assignee: "parti" }), equipe)?.qui).toBe("Quelqu'un");
  });
});

describe("filtrerQui et mesTaches", () => {
  const rows = [
    t({ id: 1, assignee: A, assigned_by: A }),
    t({ id: 2, assignee: B, assigned_by: A }),
    t({ id: 3 }),
    t({ id: 4, assignee: A, assigned_by: B }),
    t({ id: 5, source: "creator" }),
    t({ id: 6, assignee: F, assigned_by: A, done: true }),
  ];
  const ids = (l: T[]) => l.map((r) => r.id);
  it("filtre par personne", () => {
    expect(ids(filtrerQui(rows, "moi", A))).toEqual([1, 4]);
    expect(ids(filtrerQui(rows, "libres", A))).toEqual([3]);
    expect(ids(filtrerQui(rows, "donnees", A))).toEqual([2, 6]);
    expect(ids(filtrerQui(rows, `u:${B}`, A))).toEqual([2]);
    expect(filtrerQui(rows, "tous", A)).toHaveLength(6);
    expect(filtrerQui(rows, "moi", null)).toEqual([]);
  });
  it("mon espace : à faire, données, libres, sans les tâches faites", () => {
    const m = mesTaches(rows, A);
    expect(ids(m.aFaire)).toEqual([1, 4]);
    expect(ids(m.donnees)).toEqual([2]);
    expect(ids(m.libres)).toEqual([3]);
  });
});

describe("Alfred s'en charge", () => {
  const row = t({ id: 7, tag: TAG_ALFRED });
  it("son nom sur la ligne, dans le choix et dans le filtre ; ni libre ni dans mes tâches", () => {
    expect(libelleResponsable(row, equipe)).toEqual({ qui: "Alfred", de: null, libre: false });
    expect(choixResponsable(row)).toBe(ALFRED);
    expect(choixResponsable(t({ assignee: B }))).toBe(B);
    expect(choixResponsable(t({}))).toBe(LIBRE);
    expect(filtrerQui([row, t({ id: 8 })], "alfred", A)).toEqual([row]);
    expect(filtrerQui([row], "libres", A)).toEqual([]);
    expect(mesTaches([row], A)).toEqual({ aFaire: [], donnees: [], libres: [] });
  });
});

describe("optionsResponsable", () => {
  it("moi d'abord, l'équipe, les freelances, Alfred, puis Libre", () => {
    expect(optionsResponsable(equipe, B).map((o) => o.label)).toEqual(["Moi (Bea)", "Alex", "Fanny (freelance)", "Alfred : il suit ou prépare", "Libre : celui qui a le temps"]);
    expect(optionsResponsable(equipe, B).at(-1)?.value).toBe(LIBRE);
  });
});

describe("erreurResponsable", () => {
  it("traduit les refus de la base", () => {
    expect(erreurResponsable("createur_non_assigne")).toMatch(/ne suit pas ce créateur/);
    expect(erreurResponsable("deja_prise")).toMatch(/vient de la prendre/);
    expect(erreurResponsable("autre")).toBe("Erreur, réessaie");
  });
});
