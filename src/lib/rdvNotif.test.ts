import { describe, expect, it } from "vitest";
import { avisRdv, texteAvisRdv } from "./rdvNotif";

const today = "2026-12-29";
const rdv = { title: "Appel avec Nordik", date: "2027-01-04", time: "15:00", who: "Nina Valois, Théo Marchal" };

describe("prévenir d'un rendez-vous changé", () => {
  it("déplacé : ceux qui y étaient déjà", () => {
    expect(avisRdv(rdv, { ...rdv, time: "16:00" }, today)).toEqual([
      { createur: "Nina Valois", genre: "deplace" },
      { createur: "Théo Marchal", genre: "deplace" },
    ]);
  });
  it("un titre ou des notes changés ne préviennent personne", () => {
    expect(avisRdv(rdv, { ...rdv, title: "Appel Nordik" }, today)).toEqual([]);
    expect(avisRdv({ ...rdv, time: "—" }, { ...rdv, time: "" }, today)).toEqual([]);
  });
  it("ajouté ou retiré d'un rendez-vous", () => {
    expect(avisRdv(rdv, { ...rdv, who: "Nina Valois, Inès Coste" }, today)).toEqual([
      { createur: "Inès Coste", genre: "nouveau" },
      { createur: "Théo Marchal", genre: "annule" },
    ]);
  });
  it("supprimé : seulement s'il est à venir", () => {
    expect(avisRdv(rdv, null, today).map((a) => a.genre)).toEqual(["annule", "annule"]);
    expect(avisRdv({ ...rdv, date: "2026-12-20" }, null, today)).toEqual([]);
    expect(avisRdv({ ...rdv, date: "2026-12-20" }, { ...rdv, date: "2026-12-21" }, today)).toEqual([]);
  });
  it("les mots, en français et en anglais, 140 caractères au plus", () => {
    expect(texteAvisRdv("deplace", rdv, "fr")).toBe("Rendez-vous déplacé : Appel avec Nordik, lun. 4 janv. à 15:00");
    expect(texteAvisRdv("annule", rdv, "en")).toBe("Appointment cancelled: Appel avec Nordik, Mon 4 Jan");
    const long = texteAvisRdv("deplace", { ...rdv, title: "Tournage ".repeat(30) }, "fr");
    expect(long.length).toBeLessThanOrEqual(140);
    expect(long.endsWith("lun. 4 janv. à 15:00")).toBe(true);
  });
});
