import { describe, expect, it } from "vitest";
import { lireRdv } from "./phraseRdv";

const now = new Date(2026, 11, 29, 10, 0); // mardi 29 décembre 2026
const roster = [{ name: "Léna Morel" }, { name: "Nina Valois" }, { name: "Nina Roux" }, { name: "Théo Blanc" }];
const lire = (s: string) => lireRdv(s, roster, now);

describe("rendez-vous écrit comme on parle", () => {
  it("date, heure, créateur et type en une phrase", () => {
    expect(lire("Appel Maison Alba demain 15h avec Léna")).toEqual({ title: "Appel Maison Alba avec Léna", date: "2026-12-30", time: "15:00", who: "Léna Morel", type: "call" });
  });
  it("les façons de dire une date", () => {
    const d = (s: string) => lire(`Point ${s}`).date;
    expect(d("aujourd’hui")).toBe("2026-12-29");
    expect(d("après-demain")).toBe("2026-12-31");
    expect(d("jeudi")).toBe("2026-12-31");
    expect(d("mardi prochain")).toBe("2027-01-05");
    expect(d("le 5 janvier")).toBe("2027-01-05");
    expect(d("mardi 5 janv.")).toBe("2027-01-05");
    expect(d("25/10")).toBe("2027-10-25");
    expect(d("dans 2 semaines")).toBe("2027-01-12");
    expect(d("31/02")).toBeNull();
  });
  it("les façons de dire une heure", () => {
    const h = (s: string) => lire(`Point ${s}`).time;
    expect(h("à 9h30")).toBe("09:30");
    expect(h("9 h")).toBe("09:00");
    expect(h("14:45")).toBe("14:45");
    expect(h("à midi")).toBe("12:00");
    expect(h("3pm")).toBe("15:00");
    expect(h("27h")).toBeNull();
  });
  it("le titre perd seulement la date et l'heure", () => {
    expect(lire("Tournage, le 5 janvier à 9h, studio 12").title).toBe("Tournage, studio 12");
    expect(lire("Envoyer 3 Reels à Cime").title).toBe("Envoyer 3 Reels à Cime");
    expect(lire("demain 15h").title).toBe("demain 15h");
  });
  it("ne devine pas entre deux créateurs du même prénom", () => {
    expect(lire("Call avec Nina").who).toBeNull();
    expect(lire("Call avec Nina Roux").who).toBe("Nina Roux");
  });
  it("anglais, pour l'espace créateur", () => {
    expect(lire("Call the brand tomorrow at 3pm")).toMatchObject({ title: "Call the brand", date: "2026-12-30", time: "15:00", type: "call" });
    expect(lire("Shoot on friday").date).toBe("2027-01-01");
  });
});
