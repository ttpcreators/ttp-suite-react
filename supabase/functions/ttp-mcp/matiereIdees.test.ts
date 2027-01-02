// matiere_idees côté connecteur : ce qui est lu en direct, le repli quand Meta ne répond pas, et ce qui sort.
import { beforeEach, describe, expect, it, vi } from "vitest";

const meta = vi.hoisted(() => ({ discover: vi.fn(), postsAvant: vi.fn(), quotaAuDepart: vi.fn(), saveUsage: vi.fn(), lireProfils: vi.fn() }));
vi.mock("../_shared/instagram.ts", () => ({
  discover: meta.discover, postsAvant: meta.postsAvant, quotaAuDepart: meta.quotaAuDepart, saveUsage: meta.saveUsage,
  igUser: (v: string) => v.trim().replace(/^.*instagram\.com\//, "").replace(/^@/, "").replace(/[/?].*$/, ""),
}));
vi.mock("../_shared/profilInstagramDb.ts", () => ({ lireProfils: meta.lireProfils }));
import { MATIERE_IDEES_TOOLS } from "./matiereIdees.ts";

type L = Record<string, unknown>;
const ilYA = (j: number) => new Date(Date.now() - j * 86_400_000).toISOString();
const reel = (j: number, views: number, caption = "", code = `R${j}`) => ({ id: code, at: ilYA(j), type: "VIDEO", product: "REELS", url: `https://www.instagram.com/reel/${code}/`, views, caption });
const habitude = Array.from({ length: 10 }, (_, i) => reel(9 + i * 4, 1_000));
const carton = (v: number, t: string) => ({ v, m: 1_000, le: ilYA(6).slice(0, 10), u: `https://www.instagram.com/reel/C${v}/`, t });

function monter(o: { profils?: L[]; idees?: L[]; panne?: string; ig?: L } = {}) {
  const t: Record<string, L[]> = {
    creators: [{ name: "LÉA EXEMPLE", handle: "@lea.test", platform: "Instagram", ig: { followers: 20_000, ...o.ig } }, { name: "ZOÉ TEST" }, { name: "ZOÉ AUTRE" }],
    creator_base_meta: [{ username: "exclu.test" }],
    ig_profiles: o.profils ?? [],
    ideas: o.idees ?? [],
    memoire_createurs: [{ categorie: "refus", info: "pas de maillot de bain", date: null }],
    module_rows: [{ module: "__app_state__", a: JSON.stringify({ itemNotes: { i1: "2 janv. : https://www.instagram.com/reel/Sortie/" } }) }],
  };
  const table = (nom: string) => {
    const q: L = {};
    // Les deux sortes de lecture de la Base : la bibliothèque (carton présent), les vieux relevés (carton absent).
    let vieux = false;
    for (const m of ["select", "order", "limit", "gte", "lt", "eq", "in", "ilike", "or", "not", "maybeSingle"]) q[m] = () => q;
    q.is = () => ((vieux = true), q);
    let tranche = 0;
    q.gte = (_c: string, v: unknown) => (typeof v === "number" && v < 1_000_000 && !vieux && (tranche = v), q);
    const lignes = () => (nom !== "ig_profiles" ? t[nom] : t.ig_profiles.filter((l) => (vieux ? !l.carton : !!l.carton && tranche === 12_000)));
    q.then = (g: (r: unknown) => unknown) => Promise.resolve(o.panne === nom ? { data: null, error: { message: "panne" } } : { data: lignes(), error: null }).then(g);
    return q;
  };
  const sb = { from: table, schema: () => ({ from: table }) } as never;
  return (a: L) => MATIERE_IDEES_TOOLS[0].run(sb, { founder: true } as never, a);
}

beforeEach(() => {
  for (const f of Object.values(meta)) f.mockReset();
  meta.quotaAuDepart.mockResolvedValue(null);
  meta.lireProfils.mockResolvedValue({ profils: [] });
  meta.discover.mockResolvedValue({ ok: true, profile: { media: [reel(5, 21_000, "Mon grand père goûte"), reel(30, 400, "Une recette"), reel(8, 3_000, "", "Sortie"), ...habitude] } });
});

describe("matiere_idees", () => {
  const profils = [
    { username: "nino.gateaux.test", f: 30_000, nom: "Nino", bio: "Pâtisserie", carton: carton(50_000, "Je rate tout") },
    { username: "velo.test", f: 30_000, nom: "Vélo", bio: "Je roule", carton: carton(90_000, "Ma chaîne casse") },
    { username: "exclu.test", f: 30_000, nom: "", bio: "gâteau", carton: carton(99_000, "") },
  ];
  it("ses vidéos face à son habitude, ses voisins, l'ailleurs, ce qu'on sait de lui et ses idées", async () => {
    const idees = [{ id: "i1", text: "Le marché", status: "Publiée", created_at: ilYA(12) }, { id: "i2", text: "La valise", status: "À explorer", created_at: ilYA(3) }];
    const { text, isError } = await monter({ profils, idees })({ createur: "Léa", mots: ["gâteau", "pâtisserie"] }) as { text: string; isError?: boolean };
    expect(isError).toBeUndefined();
    expect(meta.discover).toHaveBeenCalledWith("lea.test", 50);
    expect(text).toMatch(/×21 · 21\s000 vues .*SUITE À TOURNER MAINTENANT .*Mon grand père goûte/);
    expect(text).toMatch(/Ce qui tombe à plat chez lui\n- ×0,4 .*Une recette/);
    expect(text).toMatch(/chez ses voisins \(gateau, patisserie\)\n- @nino\.gateaux\.test/);
    expect(text).toMatch(/ailleurs, à transposer chez lui\n- @velo\.test/);
    expect(text).not.toContain("exclu.test");
    expect(text).toContain("pas de maillot de bain");
    expect(text).toMatch(/Ce que ses idées publiées ont donné\n- ×3 · Le marché/);
    expect(text).toMatch(/déjà notées \(à ne pas redonner\)\n- La valise/);
    expect(meta.lireProfils).not.toHaveBeenCalled();
    expect(meta.saveUsage).toHaveBeenCalledOnce();
  });
  it("Meta ne répond pas : le relevé du jour, et c'est dit", async () => {
    meta.discover.mockResolvedValue({ ok: false, why: "quota" });
    const ig = { reels: [{ i: "x", d: ilYA(5), v: 9_000 }, ...habitude.map((p) => ({ i: p.id, d: p.at, v: p.views }))], feed: [] };
    const { text } = await monter({ ig })({ createur: "Léa", mots: ["gâteau"] });
    expect(text).toMatch(/×9 /);
    expect(text).toContain("Instagram pas lu à l'instant");
  });
  it("un vieux relevé sans légende est relu en direct, et disparaît s'il n'explose plus", async () => {
    const vieux = (username: string) => ({ username, f: 30_000, nom: "", bio: "gâteau", mx: 80_000, md: 2_000, n: 9, lu: ilYA(6) });
    meta.lireProfils.mockResolvedValue({ profils: [{ ok: true, username: "a.test", resume: { carton: carton(80_000, "Le gâteau tombe") } }, { ok: true, username: "b.test", resume: { carton: null } }] });
    const { text } = await monter({ profils: [vieux("a.test"), vieux("b.test")] })({ mots: ["gâteau"] });
    expect(meta.lireProfils.mock.calls[0].slice(1)).toEqual([["a.test", "b.test"], { avecPosts: true, budgetMs: 20_000 }]);
    expect(text).toMatch(/# Ce qui explose en ce moment \(gateau\)[\s\S]*@a\.test .*Le gâteau tombe/);
    expect(text).not.toContain("b.test");
    expect(meta.discover).not.toHaveBeenCalled();
  });
  it("sans mot, avec un inconnu ou un prénom partagé : il le dit ; une base en panne aussi", async () => {
    const lire = monter();
    for (const a of [{ mots: [] }, { mots: ["x"] }, { createur: "Nova", mots: ["gâteau"] }, { createur: "Zoé", mots: ["gâteau"] }]) expect(await lire(a)).toMatchObject({ isError: true });
    expect(await monter({ panne: "creators" })({ mots: ["gâteau"] })).toMatchObject({ isError: true });
    expect((await monter({ panne: "ig_profiles" })({ mots: ["gâteau"] })).text).toContain("n'a pas pu être lue : panne");
  });
});
