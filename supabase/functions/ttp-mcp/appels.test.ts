import { describe, expect, it } from "vitest";
import { ligneJournal } from "../_shared/mcpJournal.ts";
import { appelsDeLaMarque, chercherAppels, lireAppel } from "../_shared/appels.ts";
import { APPELS_TOOLS } from "./appels.ts";

type L = Record<string, unknown>;
const ID = "aaaaaaaa-0000-4000-8000-000000000001";
const RDV = "eeeeeeee-0000-4000-8000-000000000001";
const MARC = { userId: "u-marc", founder: true, agent: true, nomAgent: null };
const appel = { id: ID.toUpperCase(), contact: "ZZZ Nova", type: "marque", date: "2026-12-30", heure: "14:00", duree_min: 10, resume: "ZZZ garde la date de mars.", moments: [{ a: "02:10", texte: "La date" }], promesses: [{ qui: "Marc", quoi: "Le brief", pour: "lundi" }], marque: "ZZZ Nova" };

function base(panne?: string) {
  const t: Record<string, L[]> = {
    appels_lecteurs: [{ user_id: "u-marc" }, { user_id: "u-gianni" }], appels_resumes: [], journal: [],
    creators: [{ id: "c1", name: "ZZZ ORION" }], contacts: [{ id: "k1", brand: "ZZZ Nova" }], events: [{ id: RDV, date: "2026-12-30" }],
  };
  const from = (nom: string) => {
    const f: ((l: L) => boolean)[] = [];
    let neuve: L | null = null, un = false, effacer = false, max = Infinity;
    const q: L = {};
    for (const m of ["select", "order"]) q[m] = () => q;
    Object.assign(q, {
      limit: (n: number) => ((max = n), q), eq: (c: string, v: unknown) => (f.push((l) => l[c] === v), q),
      ilike: (c: string, v: string) => (f.push((l) => String(l[c] ?? "").toLowerCase() === v.replace(/\\/g, "").toLowerCase()), q),
      insert: (l: L) => ((neuve = l), q), upsert: (l: L) => ((t[nom] = t[nom].filter((x) => x.id !== l.id)), (neuve = l), q), delete: () => ((effacer = true), q), maybeSingle: () => ((un = true), q),
      then: (g: (r: unknown) => unknown, k?: (e: unknown) => unknown) => {
        if (panne && nom.startsWith("appels")) return Promise.resolve({ data: null, error: { code: panne } }).then(g, k);
        if (neuve) t[nom].push(neuve);
        const r = t[nom].filter((l) => f.every((x) => x(l))).slice(0, max);
        if (effacer) t[nom] = t[nom].filter((l) => !r.includes(l));
        return Promise.resolve({ data: un ? (r[0] ?? null) : r, error: null }).then(g, k);
      },
    });
    return q;
  };
  return { t, lance: (nom: string, a: L = {}, ctx: L = MARC) => APPELS_TOOLS.find((x) => x.name === nom)!.run({ from, schema: () => ({ from }) } as never, ctx as never, a) };
}

describe("les appels de Marc (connecteur)", () => {
  it("fermés au troisième fondateur, à un membre et au second agent ; ouverts à Gianni", async () => {
    const b = base();
    await b.lance("deposer_appel", appel);
    for (const ctx of [{ ...MARC, userId: "u-trois" }, { ...MARC, founder: false }, { ...MARC, nomAgent: "ZZZ Muse" }]) {
      for (const [nom, a] of [["lire_appels", {}], ["deposer_appel", appel], ["retirer_appel", { id: ID }]] as const) {
        const r = await b.lance(nom, a, ctx);
        expect([r.isError, r.text]).toEqual([true, "Les appels sont réservés à Marc et Gianni."]);
      }
    }
    expect(b.t.appels_resumes).toHaveLength(1);
    expect((await b.lance("lire_appels", { nom: "nova" }, { userId: "u-gianni", founder: true, agent: false })).text).toContain("02:10 : La date");
  });
  it("dépose, remplace sans doublon, relie la fiche, et n'écrit rien de l'appel au journal", async () => {
    const b = base();
    await b.lance("deposer_appel", { ...appel, fiche: "ZZZ Nova", rdv: RDV, resultat: "a_suivre" });
    await b.lance("deposer_appel", { ...appel, resume: "ZZZ change d'avis.", fiche: "ZZZ Nova" });
    expect(b.t.appels_resumes).toHaveLength(1);
    expect(b.t.appels_resumes[0]).toMatchObject({ id: ID, resume: "ZZZ change d'avis.", contact_id: "k1", creator_id: null });
    expect(b.t.journal.map((l) => l.action).filter((x) => x === "Appel traité")).toHaveLength(1);
    expect(JSON.stringify(b.t.journal)).not.toMatch(/mars|brief|La date/);
    expect(b.t.journal).toHaveLength(2);
  });
  it("relie un créateur du roster, jamais un nom inconnu", async () => {
    const b = base();
    await b.lance("deposer_appel", { ...appel, type: "createur", contact: "ZZZ Orion", marque: "" });
    expect(b.t.appels_resumes[0].creator_id).toBe("c1");
    expect((await b.lance("deposer_appel", { ...appel, type: "createur", contact: "ZZZ Inconnu" })).text).toContain("Pas relié");
    expect(b.t.appels_resumes[0].creator_id).toBeNull();
  });
  it("refuse un appel interne, pas nommé, futur ou sans résumé", async () => {
    const b = base();
    for (const mauvais of [{ type: "interne" }, { contact: "" }, { type: "" }, { date: "2099-01-01" }, { resume: " " }, { id: "x" }, { heure: "25:00" }]) expect((await b.lance("deposer_appel", { ...appel, ...mauvais })).isError, JSON.stringify(mauvais)).toBe(true);
    expect(b.t.appels_resumes).toHaveLength(0);
  });
  it("retire, et le redit sans erreur", async () => {
    const b = base();
    await b.lance("deposer_appel", appel);
    expect((await b.lance("retirer_appel", { id: ID.toUpperCase() })).text).toContain("retiré");
    expect((await b.lance("retirer_appel", { id: ID })).isError).toBeFalsy();
    expect(b.t.appels_resumes).toHaveLength(0);
  });
  it("avant le SQL : une phrase claire, rien ne casse", async () => {
    expect((await base("42P01").lance("lire_appels")).text).toContain("pas encore ouverts");
  });
  it("la fiche d'une marque montre ses appels, et seulement les siens", () => {
    const l = [lireAppel({ ...appel, jour: "2026-12-30" }), lireAppel({ id: "2", contact: "ZZZ Lou", type: "marque", contact_id: "k9", resume: "x" }), lireAppel({ id: "3", contact: "ZZZ Nova", type: "createur", resume: "x" })];
    expect(appelsDeLaMarque(l, "zzz nova", []).map((a) => a.id)).toEqual([appel.id]);
    expect(appelsDeLaMarque(l, "", ["k9"]).map((a) => a.id)).toEqual(["2"]);
    expect(appelsDeLaMarque(l, null, [])).toEqual([]);
    expect(chercherAppels(l, "date MARS").map((a) => a.id)).toEqual([appel.id]);
  });
  it("le journal du connecteur ne garde que l'identifiant", () => {
    const l = (tool: string, args: unknown, res = {}) => ligneJournal({ userId: "u", grantId: "g", tool, args, res });
    expect(l("deposer_appel", appel).summary).toBe(JSON.stringify({ id: appel.id }));
    expect(l("lire_appels", { nom: "ZZZ Nova" }).summary).toBe("{}");
    expect(l("deposer_appel", { id: "ZZZ Nova a dit" }, { isError: true, text: "ZZZ Nova" })).toMatchObject({ summary: "{}", ok: false });
    expect(l("deposer_appel", appel, { isError: true, text: "ZZZ Nova" }).error).not.toContain("ZZZ");
  });
});
