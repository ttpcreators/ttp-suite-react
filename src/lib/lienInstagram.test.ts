import { describe, expect, it } from "vitest";
import { lienInstagram, numeroDuCode } from "./lienInstagram";

/** Le chemin inverse, pour vérifier le calcul sur des numéros de la taille des vrais. */
function codeDuNumero(n: bigint): string {
  const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let s = "";
  for (let x = n; x > 0n; x /= 64n) s = a[Number(x % 64n)] + s;
  return s;
}

describe("lienInstagram", () => {
  it("retrouve le numéro d'une publication dans son code", () => {
    for (const n of [3_000_000_000_000_000_001n, 3_456_789_012_345_678_901n, 1_950_000_000_000_000_063n]) {
      expect(codeDuNumero(n)).toHaveLength(11);
      expect(numeroDuCode(codeDuNumero(n))).toBe(n.toString());
      // Compte privé : 28 signes de clé derrière le code.
      expect(numeroDuCode(codeDuNumero(n) + "x".repeat(28))).toBe(n.toString());
    }
    for (const c of ["", "abc", "CODE AVEC", "C8é_aaaaaaa"]) expect(numeroDuCode(c)).toBeNull();
  });

  it("une publication ou un réel s'ouvre dans l'app Instagram", () => {
    const n = 3_456_789_012_345_678_901n;
    const code = codeDuNumero(n);
    for (const chemin of [`p/${code}/`, `reel/${code}`, `reels/${code}/`, `tv/${code}/`, `lena.test/reel/${code}/`]) {
      const l = lienInstagram(`https://www.instagram.com/${chemin}`);
      expect(l?.app).toBe(`instagram://media?id=${n}`);
      expect(l?.lien).toBe(`https://www.instagram.com/${chemin.replace(/\/$/, "")}/`);
    }
    expect(lienInstagram(`https://instagram.com/p/${code}/?img_index=2`)?.lien).toBe(`https://www.instagram.com/p/${code}/?img_index=2`);
  });

  it("un compte s'ouvre dans l'app Instagram", () => {
    expect(lienInstagram("https://instagram.com/Lena.Test")).toEqual({ lien: "https://www.instagram.com/Lena.Test/", app: "instagram://user?username=lena.test" });
  });

  it("une story ou un partage garde son lien, sans adresse inventée", () => {
    expect(lienInstagram("https://www.instagram.com/stories/lena.test/123/")).toEqual({ lien: "https://www.instagram.com/stories/lena.test/123/", app: null });
    expect(lienInstagram("https://www.instagram.com/share/abc")?.app).toBeNull();
  });

  it("laisse tranquilles les autres adresses", () => {
    for (const u of ["", "/planning", "https://www.instagram.com/", "https://www.instagram.com/accounts/login/", "https://www.instagram.com/oauth/authorize?x=1", "https://www.instagram.com/direct/inbox/", "https://instagram.com.exemple.test/p/abcdefghijk/", "https://www.tiktok.com/@lena/video/1", "javascript:alert(1)", "instagram://user?username=lena"]) expect(lienInstagram(u)).toBeNull();
  });
});
