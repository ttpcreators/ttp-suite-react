import { describe, expect, it } from "vitest";
import { APERCU_SIZE, staleTtThumbs, thumbsToCopy, ttAvatarPath, ttThumbPath, withThumbs } from "./ttApercu.ts";

const vid = (id: string, extra: Record<string, unknown> = {}) => ({ id, cover: `https://p16.example/${id}.webp?x-expires=1`, ...extra });

describe("aperçu TikTok des media kits", () => {
  it("chemins propres, sans caractère dangereux", () => {
    expect(ttThumbPath("c-1", "7/../9")).toBe("tt/c-1/79.jpg");
    expect(ttAvatarPath("c-1")).toBe("tt/c-1/avatar.jpg");
  });
  it("copie seulement les premières vidéos pas encore copiées", () => {
    const recent = Array.from({ length: 10 }, (_, i) => vid(`v${i}`));
    const { known, todo } = thumbsToCopy(recent, [{ id: "v0", thumb: "tt/c/v0.jpg" }, { id: "zz", thumb: "tt/c/zz.jpg" }]);
    expect(known.get("v0")).toBe("tt/c/v0.jpg");
    expect(todo.map((t) => t.id)).toEqual(["v1", "v2", "v3", "v4", "v5"]);
    expect(todo).toHaveLength(APERCU_SIZE - 1);
  });
  it("ignore une couverture absente ou pas en https, et un ancien feed bizarre", () => {
    const { todo } = thumbsToCopy([vid("a", { cover: "" }), vid("b", { cover: "http://x" }), vid("c")], "pas une liste");
    expect(todo.map((t) => t.id)).toEqual(["c"]);
  });
  it("pose les images sur les premières vidéos seulement et retire les anciennes", () => {
    const recent = Array.from({ length: 8 }, (_, i) => vid(`v${i}`, i === 7 ? { thumb: "tt/c/v7.jpg" } : {}));
    const out = withThumbs(recent, new Map([["v0", "tt/c/v0.jpg"], ["v7", "tt/c/v7.jpg"]]));
    expect(out[0].thumb).toBe("tt/c/v0.jpg");
    expect(out[1].thumb).toBeUndefined();
    expect(out[7].thumb).toBeUndefined();
  });
  it("efface les images qui ne sont plus montrées, garde la photo", () => {
    const drop = staleTtThumbs("c", ["avatar.jpg", "v0.jpg", "v9.jpg"], [{ thumb: "tt/c/v0.jpg" }, {}]);
    expect(drop).toEqual(["tt/c/v9.jpg"]);
  });
});
