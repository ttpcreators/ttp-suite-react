import { describe, expect, it } from "vitest";
import { mergeOrder, orderByIds } from "./nav";

describe("ordre des favoris", () => {
  const items = ["aujourdhui", "todo", "mails", "contacts"].map((id) => ({ id }));
  it("range selon l'ordre choisi, les nouveaux à la suite", () => {
    expect(orderByIds(items, ["mails", "aujourdhui"]).map((x) => x.id)).toEqual(["mails", "aujourdhui", "todo", "contacts"]);
    expect(orderByIds(items, ["contacts", "mails", "todo", "aujourdhui"]).map((x) => x.id)).toEqual(["contacts", "mails", "todo", "aujourdhui"]);
  });
  it("sans ordre : inchangé ; ids inconnus ignorés", () => {
    expect(orderByIds(items, null)).toBe(items);
    expect(orderByIds(items, ["inconnu", "todo"]).map((x) => x.id)).toEqual(["todo", "aujourdhui", "mails", "contacts"]);
  });
});

describe("mergeOrder", () => {
  it("range ce qui est affiché, le reste garde sa place", () => {
    expect(mergeOrder(["aujourdhui", "todo", "mails", "planning", "contacts"], ["contacts", "todo", "planning"])).toEqual(["aujourdhui", "contacts", "mails", "todo", "planning"]);
  });
});
