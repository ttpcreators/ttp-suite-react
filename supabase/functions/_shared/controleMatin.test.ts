import { describe, expect, it } from "vitest";
import { depuisQuand, heureDuControle, lireControle, messageControle, pannes, poulsAlfred, sauvegardeDuMois, sur, verif, type Verif } from "./controleMatin.ts";

// 13 décembre 2026 : heure d'hiver, Paris = UTC + 1.
const a = (iso: string) => new Date(iso);

describe("contrôle du matin", () => {
  it("passe à 8 h à Paris, été comme hiver", () => {
    expect(heureDuControle(a("2026-12-13T07:00:00Z"))).toBe(true); // 8 h l'hiver
    expect(heureDuControle(a("2026-12-13T06:00:00Z"))).toBe(false); // 7 h l'hiver
    expect(heureDuControle(a("2026-07-13T06:00:00Z"))).toBe(true); // 8 h l'été
    expect(heureDuControle(a("2026-07-13T07:00:00Z"))).toBe(false); // 9 h l'été
  });

  it("une panne se vérifie deux fois : un appel raté n'alerte personne", async () => {
    const essais = async (reponses: (Verif | Error)[], max?: number) => {
      let n = 0;
      const v = await sur("telegram", async () => {
        const r = reponses[n++];
        if (r instanceof Error) throw r;
        return r;
      }, max, 0);
      return [v.etat, v.detail, n];
    };
    const ok = verif("telegram", "ok", "répond"), muet = verif("telegram", "panne", "ne répond pas");
    expect(await essais([ok])).toEqual(["ok", "répond", 1]);
    expect(await essais([muet, ok])).toEqual(["ok", "répond", 2]);
    expect(await essais([new Error("connection reset"), ok])).toEqual(["ok", "répond", 2]);
    expect(await essais([muet, muet, ok])).toEqual(["panne", "ne répond pas", 2]);
    expect(await essais([new Error("The signal has been aborted"), new Error("connection reset")])).toEqual(["panne", "injoignable", 2]);
    expect(await essais([muet, ok], 1)).toEqual(["panne", "ne répond pas", 1]); // la sauvegarde, qui relance
    expect(await essais([verif("telegram", "non_regle", "aucun bot"), ok])).toEqual(["non_regle", "aucun bot", 1]);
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

  describe("la sauvegarde du mois", () => {
    const le2 = a("2027-01-02T07:00:00Z"); // 8 h à Paris
    const juger = (etat: unknown, now = le2) => {
      const { verif: v, relancer } = sauvegardeDuMois(etat, now);
      return [v.etat, v.detail, relancer];
    };
    it("faite ce mois-ci : rien à dire, rien à relancer", () => {
      expect(juger({ at: "2027-01-01T06:00:06Z", source: "cron", ok: true })).toEqual(["ok", "faite le 01/01", false]);
      expect(juger({ at: "2027-01-02T06:50:00Z", source: "relance", running: true })).toEqual(["ok", "en cours", false]);
      expect(juger(undefined)).toEqual(["non_regle", "aucune encore", false]);
    });
    it("coupée en route : relancée sans message ; la relance rate aussi : panne, et encore une relance", () => {
      const coupee = { at: "2027-01-01T06:00:06Z", source: "cron", running: true };
      expect(juger(coupee)).toEqual(["non_regle", "pas faite en janvier (interrompue avant la fin), relance au contrôle de 8 h", true]);
      expect(messageControle([sauvegardeDuMois(coupee, le2).verif])).toBeNull();
      const v = sauvegardeDuMois({ at: "2027-01-02T07:00:10Z", source: "relance", running: true }, a("2027-01-03T07:00:00Z"));
      expect(v.relancer).toBe(true);
      expect(messageControle([v.verif])).toBe("Contrôle du matin : un service en panne, Sauvegarde du mois (pas faite en janvier malgré une relance, interrompue avant la fin). Détail dans Diagnostic.");
      expect(juger({ at: "2027-01-02T07:00:10Z", source: "relance", error: "google_non_connecte" }, a("2027-01-03T07:00:00Z"))[1]).toContain("Google n'est pas connecté");
    });
    it("celle du mois n'est jamais partie : relancée, même si celle d'avant avait été une relance", () => {
      expect(juger({ at: "2026-12-02T07:00:00Z", source: "relance", ok: true })).toEqual(["non_regle", "pas faite en janvier (pas partie le 1er), relance au contrôle de 8 h", true]);
    });
    it("réussie, puis « Envoyer maintenant » rate : le mois reste fait, rien n'est refait", () => {
      const rate = { at: "2027-01-15T10:00:00Z", source: "manuel", error: "envoi_echoue", okLe: "2027-01-01T06:00:06Z" };
      expect(juger(rate, a("2027-01-16T07:00:00Z"))).toEqual(["ok", "faite le 01/01", false]);
      expect(juger(rate, a("2027-02-02T07:00:00Z"))).toEqual(["non_regle", "pas faite en février (pas partie le 1er), relance au contrôle de 8 h", true]);
    });
    it("la relance n'a même pas démarré : le contrôle l'avait notée, Marc est prévenu le lendemain", () => {
      const notee = { at: "2027-02-01T07:00:05Z", source: "relance", running: true, okLe: "2027-01-01T06:00:06Z" };
      const { verif: v, relancer } = sauvegardeDuMois(notee, a("2027-02-02T07:00:00Z"));
      expect(messageControle([v])).toContain("pas faite en février malgré une relance, interrompue avant la fin");
      expect(relancer).toBe(true);
    });
    it("le 1er en été, elle part à la même minute que le contrôle : pas de double", () => {
      expect(juger({ at: "2027-06-01T06:00:05Z", source: "cron", ok: true }, a("2027-07-01T06:00:05Z"))).toEqual(["non_regle", "prévue ce matin", false]);
      // L'hiver, le contrôle passe une heure après : il juge.
      expect(juger({ at: "2027-01-01T06:00:05Z", source: "cron", running: true }, a("2027-01-01T07:00:05Z"))[2]).toBe(true);
    });
  });
});
