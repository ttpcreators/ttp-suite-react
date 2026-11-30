import { describe, expect, it } from "vitest";
import { shareMode } from "./shareLink";

describe("shareMode", () => {
  it("téléphone avec menu de partage : le menu", () => {
    expect(shareMode({ coarse: true, canShare: true })).toBe("share");
  });
  it("ordinateur : la copie, même si le navigateur sait partager", () => {
    expect(shareMode({ coarse: false, canShare: true })).toBe("copy");
  });
  it("téléphone sans menu de partage : la copie", () => {
    expect(shareMode({ coarse: true, canShare: false })).toBe("copy");
  });
});
