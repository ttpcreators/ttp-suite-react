import { expect, it } from "vitest";
import { emojiDuJour } from "./salut";

it("le soleil en journée, la lune le soir et la nuit", () => {
  expect([5, 6, 12, 19].map(emojiDuJour)).toEqual(["🌙", "☀️", "☀️", "☀️"]);
  expect([20, 23, 0].map(emojiDuJour)).toEqual(["🌙", "🌙", "🌙"]);
});
