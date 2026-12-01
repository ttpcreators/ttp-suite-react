import { describe, expect, it } from "vitest";
import { curseurAgenda, rdvAOuvrir } from "./agendaFocus";

const ymd = (d: Date | null) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null);

describe("curseurAgenda", () => {
  it("vue Mois et Liste : le 1er du mois du rendez-vous", () => {
    expect(ymd(curseurAgenda("2026-12-17", "month"))).toBe("2026-12-01");
    expect(ymd(curseurAgenda("2027-01-03", "list"))).toBe("2027-01-01");
  });

  it("vue Semaine : le lundi de sa semaine (dimanche compris, changement de mois)", () => {
    expect(ymd(curseurAgenda("2026-12-17", "week"))).toBe("2026-12-14"); // jeudi
    expect(ymd(curseurAgenda("2026-12-14", "week"))).toBe("2026-12-14"); // lundi
    expect(ymd(curseurAgenda("2027-01-03", "week"))).toBe("2026-12-28"); // dimanche
  });

  it("date absente ou illisible : null (l'agenda reste où il est)", () => {
    expect(curseurAgenda("", "month")).toBeNull();
    expect(curseurAgenda(null, "week")).toBeNull();
    expect(curseurAgenda("2026-02-31", "month")).toBeNull();
    expect(curseurAgenda("17/12/2026", "month")).toBeNull();
  });
});

describe("rdvAOuvrir", () => {
  const evs = [
    { id: "e1", title: "Call" },
    { id: "brief:b1", kind: "brief" },
    { id: "e2", kind: "event" },
  ];
  it("trouve le vrai rendez-vous par son id", () => {
    expect(rdvAOuvrir(evs, "e1")?.id).toBe("e1");
    expect(rdvAOuvrir(evs, "e2")?.id).toBe("e2");
  });
  it("jamais une échéance superposée, ni un id inconnu ou vide", () => {
    expect(rdvAOuvrir(evs, "brief:b1")).toBeNull();
    expect(rdvAOuvrir(evs, "zz")).toBeNull();
    expect(rdvAOuvrir(evs, null)).toBeNull();
  });
});
