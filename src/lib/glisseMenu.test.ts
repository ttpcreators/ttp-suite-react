import { describe, expect, it } from "vitest";
import { PAS_PX, sensDuGlisse } from "./glisseMenu";

describe("sensDuGlisse", () => {
  const d = { x: 200, y: 400 };
  it("franc et de côté : gauche ou droite", () => {
    expect(sensDuGlisse(d, { x: 200 - PAS_PX, y: 410 })).toBe("gauche");
    expect(sensDuGlisse(d, { x: 200 + PAS_PX, y: 380 })).toBe("droite");
  });
  it("trop court ou en biais : rien", () => {
    expect(sensDuGlisse(d, { x: 160, y: 400 })).toBeNull();
    expect(sensDuGlisse(d, { x: 130, y: 460 })).toBeNull();
  });
});
