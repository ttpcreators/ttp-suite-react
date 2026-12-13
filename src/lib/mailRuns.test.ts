import { describe, expect, it } from "vitest";
import { mailRuns } from "./mailRuns";

type M = { id: number; from: string; notif: boolean };
const key = (m: M) => (m.notif ? m.from : null);

describe("mailRuns", () => {
  it("regroupe les notifications d'affilée du même expéditeur", () => {
    const r = mailRuns<M>(
      [
        { id: 1, from: "a", notif: true },
        { id: 2, from: "a", notif: true },
        { id: 3, from: "a", notif: true },
        { id: 4, from: "b", notif: true },
      ],
      key,
    );
    expect(r.map((x) => [x.head.id, x.rest.map((y) => y.id)])).toEqual([[1, [2, 3]], [4, []]]);
  });
  it("ne regroupe jamais un mail qui attend une réponse", () => {
    const r = mailRuns<M>(
      [
        { id: 1, from: "a", notif: false },
        { id: 2, from: "a", notif: false },
        { id: 3, from: "a", notif: true },
        { id: 4, from: "a", notif: true },
      ],
      key,
    );
    expect(r.map((x) => x.rest.length)).toEqual([0, 0, 1]);
  });
  it("coupe la série quand un autre expéditeur s'intercale", () => {
    const r = mailRuns<M>(
      [
        { id: 1, from: "a", notif: true },
        { id: 2, from: "b", notif: true },
        { id: 3, from: "a", notif: true },
      ],
      key,
    );
    expect(r).toHaveLength(3);
  });
});
