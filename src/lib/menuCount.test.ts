import { expect, it } from "vitest";
import { menuCount } from "./menuCount";

it("additionne la page et ses sous-pages, sans compter deux fois la page", () => {
  const page = { id: "mails", children: [{ id: "boite" }, { id: "messages" }, { id: "mails" }] };
  expect(menuCount(page, { mails: 3, messages: 2, todo: 9 })).toBe(5);
  expect(menuCount({ id: "todo" }, {})).toBe(0);
});
