import { describe, expect, it } from "vitest";
import { fetchAllRows } from "./fetchAllRows";

function fakeTable(n: number, cap = 1000) {
  const rows = Array.from({ length: n }, (_, i) => ({ id: i }));
  const calls: [number, number][] = [];
  const page = (from: number, to: number) => {
    calls.push([from, to]);
    const end = Math.min(to + 1, from + cap);
    return Promise.resolve({ data: rows.slice(from, end), error: null });
  };
  return { page, calls };
}

describe("fetchAllRows", () => {
  it("lit au-delà de 1 000 lignes", async () => {
    const t = fakeTable(1195);
    const r = await fetchAllRows(t.page);
    expect(r.error).toBeNull();
    expect(r.data).toHaveLength(1195);
    expect(t.calls).toEqual([[0, 999], [1000, 1999]]);
  });

  it("une table pile à 1 000 lignes demande une page de plus, vide", async () => {
    const t = fakeTable(1000);
    const r = await fetchAllRows(t.page);
    expect(r.data).toHaveLength(1000);
    expect(t.calls).toHaveLength(2);
  });

  it("table vide", async () => {
    const r = await fetchAllRows(fakeTable(0).page);
    expect(r.data).toEqual([]);
  });

  it("une page en erreur rend l'erreur", async () => {
    let n = 0;
    const r = await fetchAllRows((from) => {
      n++;
      return Promise.resolve(n === 2 ? { data: null, error: { message: "boom" } } : { data: Array.from({ length: 1000 }, (_, i) => ({ id: from + i })), error: null });
    });
    expect(r.error).toBeTruthy();
    expect(r.data).toHaveLength(1000);
  });

  it("taille de page réglable", async () => {
    const t = fakeTable(25, 10);
    const r = await fetchAllRows(t.page, { pageSize: 10 });
    expect(r.data).toHaveLength(25);
    expect(t.calls).toHaveLength(3);
  });
});
