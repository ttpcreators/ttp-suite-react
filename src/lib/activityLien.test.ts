import { describe, expect, it } from "vitest";
import { lienActivite, pageActivite, recherchesActivite, type LigneActivite } from "../../supabase/functions/_shared/activityLien.ts";
import { parseDeepLink } from "./deepLink";

const l = (entity: string, label = "Marque Test", over: Partial<LigneActivite> = {}): LigneActivite => ({ verb: "add", entity, label, ...over });

/** Faux client : rend la première ligne qui a toutes les valeurs demandées. */
const base = (tables: Record<string, Record<string, string>[]>, vues: string[] = []) => ({
  from: (table: string) => {
    const filtres: [string, string][] = [];
    const q = {
      select: () => q,
      eq: (c: string, v: string) => (filtres.push([c, v]), q),
      order: () => q,
      limit: async () => {
        vues.push(table);
        return { data: (tables[table] ?? []).filter((r) => filtres.every(([c, v]) => r[c] === v)).slice(0, 1) };
      },
    };
    return q;
  },
});

describe("notification de l'équipe : ouvre l'objet annoncé", () => {
  it("une action : la page et l'objet", async () => {
    const sb = base({ collabs: [{ id: "c1", brand: "Marque Test", creator: "ana test" }, { id: "c2", brand: "Marque Test", creator: "lou test" }] });
    const url = await lienActivite(sb, [l("collabs", "Marque Test", { creator: "lou test" })]);
    expect(parseDeepLink(url)).toEqual({ open: "view", view: "collabs", item: "c2" });
  });

  it("une facture est retrouvée par son numéro", async () => {
    const sb = base({ invoices: [{ id: "f1", ref: "TTP-1", party: "Marque × Ana" }] });
    expect(parseDeepLink(await lienActivite(sb, [l("invoices", "TTP-1 · Marque × Ana")]))).toEqual({ open: "view", view: "facturation", item: "f1" });
  });

  it("un contact sans marque est retrouvé par son nom", async () => {
    const sb = base({ contacts: [{ id: "k1", brand: "", person: "Zoé Test" }] });
    expect(parseDeepLink(await lienActivite(sb, [l("contacts", "Zoé Test")]))).toEqual({ open: "view", view: "contacts", item: "k1" });
  });

  it("supprimé, sans titre ou introuvable : la page seule, sans lecture inutile", async () => {
    const vues: string[] = [];
    const sb = base({}, vues);
    expect(parseDeepLink(await lienActivite(sb, [l("todos", "Relancer", { verb: "delete" })]))).toEqual({ open: "view", view: "todo" });
    expect(vues).toEqual([]);
    expect(recherchesActivite(l("ideas", "(sans titre)"))).toEqual([]);
    expect(parseDeepLink(await lienActivite(sb, [l("ideas", "Une idée")]))).toEqual({ open: "view", view: "ideas" });
  });

  it("plusieurs actions : leur page commune, sinon Activité", () => {
    expect(pageActivite([l("todos", "A"), l("todo_routines", "B")])).toBe("todo");
    expect(pageActivite([l("todos", "A"), l("collabs", "B")])).toBe("activite");
    expect(pageActivite([l("inconnu")])).toBe("activite");
    expect(pageActivite([])).toBe("activite");
  });
});
