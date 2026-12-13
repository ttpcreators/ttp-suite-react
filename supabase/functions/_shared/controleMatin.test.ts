import { describe, expect, it } from "vitest";
import { depuisQuand, heureDuControle, lireControle, messageControle, pannes, poulsAlfred, verif } from "./controleMatin.ts";

// 13 décembre 2026 : heure d'hiver, Paris = UTC + 1.
const a = (iso: string) => new Date(iso);

describe("contrôle du matin", () => {
  it("passe à 8 h à Paris, été comme hiver", () => {
    expect(heureDuControle(a("2026-12-13T07:00:00Z"))).toBe(true); // 8 h l'hiver
    expect(heureDuControle(a("2026-12-13T06:00:00Z"))).toBe(false); // 7 h l'hiver
    expect(heureDuControle(a("2026-07-13T06:00:00Z"))).toBe(true); // 8 h l'été
    expect(heureDuControle(a("2026-07-13T07:00:00Z"))).toBe(false); // 9 h l'été
  });

  it("aucun message quand tout répond ou n'est pas réglé", () => {
    expect(messageControle([verif("app", "ok", "version abc"), verif("gmail_talent", "non_regle", "pas installé")])).toBeNull();
  });

  it("un message d'une ligne qui nomme chaque panne", () => {
    const m = messageControle([
      verif("app", "ok", ""),
      verif("gmail_talent", "panne", "Google refuse l'accès"),
      verif("instagram", "panne", "jeton refusé par Meta"),
    ]);
    expect(m).toBe("Contrôle du matin : 2 services en panne, Instagram (jeton refusé par Meta) ; Gmail talent@ (Google refuse l'accès). Le reste répond. Détail dans Diagnostic.");
    expect(m).not.toContain("\n");
  });

  it("un détail ne casse pas le titre de l'alerte", () => {
    expect(verif("app", "panne", "erreur : 500\nencore").detail).toBe("erreur, 500 encore");
    expect(pannes([verif("telegram", "panne", "x"), verif("app", "panne", "y")]).map((v) => v.service)).toEqual(["app", "telegram"]);
  });

  it("le pouls d'Alfred", () => {
    const now = a("2026-12-13T07:00:00Z");
    expect(poulsAlfred("2026-12-13T06:55:00Z", now).ok).toBe(true);
    expect(poulsAlfred("2026-12-13T05:10:00Z", now)).toEqual({ ok: false, detail: "l'iMac ne répond plus depuis 6 h 10" });
    expect(poulsAlfred("2026-12-12T21:00:00Z", now).detail).toBe("l'iMac ne répond plus depuis hier 22 h 00");
    expect(poulsAlfred(null, now).ok).toBe(false);
    expect(depuisQuand("2026-12-10T21:00:00Z", now)).toBe("depuis le 10/12");
  });

  it("relit la clé du blob sans se fier à son contenu", () => {
    expect(lireControle(null)).toBeNull();
    expect(lireControle({ at: "x" })).toBeNull();
    const c = lireControle({ at: "2026-12-13T07:00:00Z", source: "cron", verifs: [{ service: "app", etat: "ok", detail: "" }, { service: "inconnu", etat: "ok" }, { service: "alfred", etat: "bizarre" }] });
    expect(c?.verifs).toHaveLength(1);
  });
});
