import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mergeBlobRows, parseBlobRow, readAppState } from "./appState.ts";
import { CLES_A_PART } from "./clesAPart.ts";

describe("blob agence côté serveur", () => {
  it("la ligne finance recouvre la ligne commune", () => {
    const app = { a: JSON.stringify({ notifPrefs: { x: true }, creatorPayouts: { vieux: [] } }) };
    const fin = { a: JSON.stringify({ creatorPayouts: { lea: [{ amount: 100 }] } }) };
    expect(mergeBlobRows(app, fin)).toEqual({ notifPrefs: { x: true }, creatorPayouts: { lea: [{ amount: 100 }] } });
  });
  it("sans ligne finance (avant le SQL) : la ligne commune telle quelle", () => {
    expect(mergeBlobRows({ a: JSON.stringify({ k: 1 }) }, undefined)).toEqual({ k: 1 });
  });
  it("ligne vide, illisible ou tableau : objet vide", () => {
    expect(parseBlobRow({ a: "" })).toEqual({});
    expect(parseBlobRow({ a: "{pas du json" })).toEqual({});
    expect(parseBlobRow({ a: "[1]" })).toEqual({});
    expect(parseBlobRow(undefined)).toEqual({});
  });
});

// Faux client : les lignes vont de la plus récente à la plus ancienne (order created_at desc).
type Ligne = { module: string; a: string };
function fauxSb(lignes: Ligne[], panneLignesAPart = false) {
  const demandes: string[][] = [];
  return {
    demandes,
    from: () => {
      let garde: (l: Ligne) => boolean = () => true;
      let max = Infinity;
      let aPart = false;
      const q = {
        select: () => q,
        eq: (_c: string, v: string) => ((garde = (l) => l.module === v), q),
        in: (_c: string, vs: string[]) => (demandes.push(vs), (aPart = true), (garde = (l) => vs.includes(l.module)), q),
        order: () => q,
        limit: (n: number) => ((max = n), q),
        then: (ok: (r: unknown) => unknown) =>
          Promise.resolve(aPart && panneLignesAPart ? { data: null, error: { message: "panne" } } : { data: lignes.filter(garde).slice(0, max), error: null }).then(ok),
      };
      return q;
    },
  };
}

describe("readAppState et les clés rangées à part (idée 2 du 13/12)", () => {
  const bloc = (o: unknown): Ligne => ({ module: "__app_state__", a: JSON.stringify(o) });
  it("sans ligne à part (avant le SQL) : la clé se lit dans le bloc commun", async () => {
    expect(await readAppState(fauxSb([bloc({ poolTracking: { p1: 1 }, notes: 2 })]), ["poolTracking"])).toEqual({ poolTracking: { p1: 1 }, notes: 2 });
  });
  it("la ligne à part fait foi, même sans la clé (la vieille copie du bloc ne revient pas)", async () => {
    const sb = fauxSb([
      bloc({ poolTracking: { vieux: 1 }, feHistory: { vieux: 1 } }),
      { module: "__app_state__:poolTracking", a: JSON.stringify({ poolTracking: { p1: 2 } }) },
      { module: "__app_state__:feHistory", a: "{}" },
    ]);
    expect(await readAppState(sb, "tout")).toEqual({ poolTracking: { p1: 2 } });
  });
  it("le coffre des mots de passe n'est jamais lu ni rendu, même demandé", async () => {
    const lignes = [bloc({ credVault: [{ id: "x" }], notes: 1 }), { module: "__app_state__:credVault", a: JSON.stringify({ credVault: [{ id: "y" }] }) }];
    for (const quoi of ["tout", ["credVault"], undefined] as const) {
      const sb = fauxSb(lignes);
      const etat = await readAppState(sb, quoi);
      expect(etat.credVault).toBeUndefined();
      expect(etat.notes).toBe(1);
      expect(sb.demandes.flat()).not.toContain("__app_state__:credVault");
    }
  });
  it("lecture ratée des lignes à part : erreur, jamais un état incomplet", async () => {
    await expect(readAppState(fauxSb([bloc({ notes: 1 })], true), ["poolTracking"])).rejects.toThrow(/lecture du blob impossible/);
  });
});

describe("les clés lourdes ne sont lues que sur demande (2 janvier 2027)", () => {
  const lignes: Ligne[] = [
    { module: "__app_state__", a: JSON.stringify({ notes: 1, poolTracking: { vieux: 1 } }) },
    { module: "__app_state__:poolTracking", a: JSON.stringify({ poolTracking: { p1: 2 } }) },
  ];
  it("sans demande : aucune lecture des lignes à part", async () => {
    const sb = fauxSb(lignes);
    expect((await readAppState(sb)).notes).toBe(1);
    expect(sb.demandes).toEqual([]);
  });
  it("seulement celles demandées", async () => {
    const sb = fauxSb(lignes);
    expect((await readAppState(sb, ["poolTracking", "notes"])).poolTracking).toEqual({ p1: 2 });
    expect(sb.demandes).toEqual([["__app_state__:poolTracking"]]);
  });
  it("une clé pas demandée refuse d'être prise pour vide, et ne se voit pas en parcourant l'état", async () => {
    const etat = await readAppState(fauxSb(lignes));
    expect(() => etat.poolTracking ?? {}).toThrow(/poolTracking.*pas été lue/);
    expect(Object.keys(etat)).toEqual(["notes"]);
    expect(JSON.parse(JSON.stringify(etat))).toEqual({ notes: 1 });
    expect({ ...etat }).toEqual({ notes: 1 });
  });
  it("dans les fonctions, qui lit une clé à part la demande", () => {
    const racine = join(__dirname, "..");
    const fichiers = readdirSync(racine, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"));
    const oublis = fichiers.flatMap((f) => {
      const lignesDuCode = readFileSync(join(racine, f), "utf8").split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"));
      return CLES_A_PART.filter((c) => c !== "credVault").flatMap((c) => lignesDuCode
        .filter((l) => new RegExp(`(readAppState|appState)\\((ctx\\.)?sb\\)\\)+(\\.${c}|\\[.*${c})`).test(l)).map((l) => `${f} : ${l.trim()}`));
    });
    expect(oublis).toEqual([]);
  });
});
