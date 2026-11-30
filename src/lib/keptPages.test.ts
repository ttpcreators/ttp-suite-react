import { describe, expect, it } from "vitest";
import { PHONE_KEPT_MAX, RECENT_CAP, keptPages, subToRestore, touchRecent } from "./keptPages";

const TABS = ["aujourdhui", "todo", "mails", "collabs"];

describe("touchRecent", () => {
  it("met la page vue en tête, sans doublon", () => {
    expect(touchRecent(["todo", "mails", "aujourdhui"], "mails")).toEqual(["mails", "todo", "aujourdhui"]);
    expect(touchRecent([], "todo")).toEqual(["todo"]);
  });

  it("borne l'historique", () => {
    const long = Array.from({ length: 30 }, (_, i) => `p${i}`);
    expect(touchRecent(long, "x")).toHaveLength(RECENT_CAP);
    expect(touchRecent(["a", "b", "c"], "d", 2)).toEqual(["d", "a"]);
    expect(touchRecent(["a", "b"], "c", 0)).toEqual(["c"]);
  });
});

describe("keptPages", () => {
  it("garde toujours la page en cours, même jamais vue avant", () => {
    expect(keptPages({ recent: [], active: "todo", tabs: TABS })).toEqual(["todo"]);
  });

  it("garde les onglets du bas déjà visités", () => {
    const recent = ["mails", "todo", "aujourdhui"];
    expect(keptPages({ recent, active: "mails", tabs: TABS })).toEqual(["aujourdhui", "mails", "todo"]);
  });

  it("ne garde qu'une page ouverte depuis « Plus » : la plus récente", () => {
    const recent = ["todo", "contacts", "roster", "aujourdhui"];
    expect(keptPages({ recent, active: "todo", tabs: TABS })).toEqual(["aujourdhui", "contacts", "todo"]);
  });

  it("la page en cours ouverte depuis « Plus » prend la place de la précédente", () => {
    const recent = ["roster", "briefs", "todo"];
    expect(keptPages({ recent, active: "roster", tabs: TABS })).toEqual(["roster", "todo"]);
  });

  it("au plus 5 pages : les 4 du bas et celle de « Plus »", () => {
    const recent = ["roster", "collabs", "mails", "todo", "aujourdhui", "contacts"];
    const kept = keptPages({ recent, active: "roster", tabs: TABS });
    expect(kept).toHaveLength(PHONE_KEPT_MAX);
    expect(kept).toEqual(["aujourdhui", "collabs", "mails", "roster", "todo"]);
  });

  it("au-delà de la limite, les plus anciennes partent", () => {
    const tabs = ["a", "b", "c", "d", "e", "f"];
    expect(keptPages({ recent: ["f", "e", "d", "c", "b", "a"], active: "f", tabs, max: 3 })).toEqual(["d", "e", "f"]);
  });

  it("jamais une page non permise, même en cours", () => {
    const allowed = (id: string) => id !== "facturation";
    expect(keptPages({ recent: ["facturation", "todo"], active: "facturation", tabs: TABS, allowed })).toEqual(["todo"]);
    expect(keptPages({ recent: ["todo", "facturation"], active: "todo", tabs: TABS, allowed })).toEqual(["todo"]);
  });

  it("ignore les doublons de l'historique", () => {
    expect(keptPages({ recent: ["todo", "todo", "mails"], active: "todo", tabs: TABS })).toEqual(["mails", "todo"]);
  });

  it("ordre fixe : une page déjà gardée ne change pas de place quand une autre arrive", () => {
    const before = keptPages({ recent: ["todo", "mails"], active: "todo", tabs: TABS });
    const after = keptPages({ recent: ["aujourdhui", "todo", "mails"], active: "aujourdhui", tabs: TABS });
    const order = (list: string[]) => list.filter((x) => before.includes(x));
    expect(order(after)).toEqual(before);
  });

  it("limite nulle : aucune page gardée", () => {
    expect(keptPages({ recent: ["todo"], active: "todo", tabs: TABS, max: 0 })).toEqual([]);
  });
});

describe("subToRestore", () => {
  const mem = new Map<string, string | null>([["mails", "messages"], ["todo", null]]);

  it("rouvre le sous-onglet d'une page restée ouverte", () => {
    expect(subToRestore("mails", ["mails", "todo"], mem)).toBe("messages");
  });

  it("aucun sous-onglet pour une page fermée entre-temps ou sans sous-onglet", () => {
    expect(subToRestore("mails", ["todo"], mem)).toBeUndefined();
    expect(subToRestore("todo", ["todo"], mem)).toBeUndefined();
    expect(subToRestore("collabs", ["collabs"], mem)).toBeUndefined();
  });
});
