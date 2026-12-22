import { describe, expect, it } from "vitest";
import { estAvatar } from "./alfredMark";

describe("Alfred : icône ou avatar", () => {
  it("reste une icône sans taille demandée ou en petit", () => {
    expect(estAvatar(undefined)).toBe(false);
    expect(estAvatar("h-4 w-4 rounded-[4px]")).toBe(false);
    expect(estAvatar("mt-0.5 h-5 w-5 rounded-[5px]")).toBe(false);
  });

  it("devient un avatar à partir de 28 px de haut", () => {
    expect(estAvatar("h-7 w-7")).toBe(true);
    expect(estAvatar("h-8 w-8 rounded-[12px] text-[14px]")).toBe(true);
    expect(estAvatar("h-10 w-10 rounded-[14px]")).toBe(true);
    expect(estAvatar("h-11 w-11 rounded-[14px] text-[18px]")).toBe(true);
  });

  it("ne lit pas une hauteur réservée à une taille d'écran", () => {
    expect(estAvatar("max-sm:h-11 w-5")).toBe(false);
  });
});
