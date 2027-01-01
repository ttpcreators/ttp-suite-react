import { describe, expect, it } from "vitest";
import { genreAppel, pannesOutils, type AppelJournal } from "./pannesOutils.ts";

const TIMEOUT = "Marques chaudes illisibles : canceling statement due to statement timeout";
const appel = (at: string, ok: boolean, p: Partial<AppelJournal> = {}): AppelJournal =>
  ({ tool: "sourcing", summary: '{"jours":30,"chaudes":true}', ok, error: ok ? null : TIMEOUT, at, ...p });

describe("les outils en panne (1er janvier 2027)", () => {
  it("dit la panne qui dure, même si le même outil répond à une autre question", () => {
    const p = pannesOutils([
      appel("2026-12-29T10:01:00Z", true),
      appel("2026-12-30T09:00:00Z", false),
      appel("2027-01-01T09:01:00Z", false),
      appel("2027-01-01T09:02:00Z", true, { summary: '{"limite":60}' }),
    ]);
    expect(p).toEqual([{ cle: "sourcing:chaudes", nom: expect.stringContaining("marques"), depuis: "2026-12-30T09:00:00Z", fois: 2 }]);
  });
  it("se tait quand l'outil est revenu, ou après un seul raté", () => {
    expect(pannesOutils([appel("2026-12-29T09:00:00Z", false), appel("2026-12-30T09:00:00Z", false), appel("2026-12-30T10:00:00Z", true)])).toEqual([]);
    expect(pannesOutils([appel("2026-12-30T09:00:00Z", false)])).toEqual([]);
  });
  it("ne prend pas une question mal posée pour une panne", () => {
    const mal = { tool: "lire_mail", summary: "{}", error: "Lecture impossible : gmail_404: Requested entity was not found." };
    expect(pannesOutils([appel("2026-12-30T09:00:00Z", false, mal), appel("2026-12-31T09:00:00Z", false, mal)])).toEqual([]);
  });
  it("lit l'ordre des dates, pas celui de la liste", () => {
    expect(pannesOutils([appel("2027-01-01T09:00:00Z", true), appel("2026-12-30T09:00:00Z", false), appel("2026-12-31T09:00:00Z", false)])).toEqual([]);
    expect(genreAppel({ tool: "contacts", summary: null })).toBe("contacts");
  });
});
