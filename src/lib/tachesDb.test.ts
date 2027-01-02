import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { filtrer } from "./demo/serveur";

type L = Record<string, unknown>;
let lignes: L[] = [];
let panne = "";
/** La base de démonstration, avec la limite de la vraie : jamais plus de 1 000 lignes par requête. */
const reseau = async (u: unknown) => {
  const url = new URL(String(u));
  if (panne && url.search.includes(panne)) return new Response(JSON.stringify({ message: "panne" }), { status: 500 });
  return new Response(JSON.stringify(filtrer(lignes, url.searchParams).slice(0, 1000)), { status: 200, headers: { "content-type": "application/json" } });
};
vi.doMock("./supabase", () => ({ supabase: createClient("http://base.test", "cle", { global: { fetch: reseau as typeof fetch } }) }));
const { lireTaches } = await import("./tachesDb");

const tache = (n: number, o: L = {}): L => ({ id: `t${n}`, text: `Tâche ${n}`, descr: null, done: true, done_at: new Date(Date.UTC(2026, 11, 1) + n * 60_000).toISOString(), sort_order: -n, ...o });

describe("lire les tâches", () => {
  it("au-delà de 1 000, aucune tâche ouverte ni aucun suivi ne manque", async () => {
    lignes = Array.from({ length: 1600 }, (_, i) => tache(i));
    // Les plus anciennes, donc les dernières dans l'ordre de la To-do.
    Object.assign(lignes[3], { done: false, done_at: null });
    Object.assign(lignes[5], { descr: "[SUIVI CLAUDE] Pas encore faite." });
    Object.assign(lignes[1599], { done: false, done_at: null });
    const { data, error } = await lireTaches<{ id: string; done: boolean }>();
    expect(error).toBeNull();
    expect(data.filter((t) => !t.done).map((t) => t.id)).toEqual(["t1599", "t3"]);
    expect(data.filter((t) => t.id === "t5")).toHaveLength(1);
    // Puis les dernières terminées, la plus récente d'abord.
    expect(data[3].id).toBe("t1598");
    expect(data).toHaveLength(603);
    expect(new Set(data.map((t) => t.id)).size).toBe(data.length);
  });
  it("une lecture ratée se dit : jamais une liste à moitié vide", async () => {
    lignes = [tache(1, { done: false })];
    for (const p of ["done_at.desc", "sort_order"]) {
      panne = p;
      expect((await lireTaches()).error).toBeTruthy();
      expect((await lireTaches()).data).toEqual([]);
    }
    panne = "";
  });
});
