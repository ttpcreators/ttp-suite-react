import { describe, expect, it } from "vitest";
import { curseurAgenda, curseurPourVue, rdvAOuvrir, type VueAgenda } from "./agendaFocus";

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

describe("curseurPourVue", () => {
  const maintenant = new Date(2026, 11, 31, 14, 30); // jeudi 31 décembre 2026
  const passe = (depuis: VueAgenda, curseur: string, vers: VueAgenda) => {
    const [y, m, d] = curseur.split("-").map(Number);
    return ymd(curseurPourVue(vers, depuis, new Date(y, m - 1, d), maintenant));
  };

  it("depuis le mois en cours : aujourd'hui, pas le 1er du mois", () => {
    expect(passe("month", "2026-12-01", "day")).toBe("2026-12-31");
    expect(passe("month", "2026-12-01", "week")).toBe("2026-12-28");
  });

  it("depuis un autre mois : son 1er jour, ou la semaine de ce jour", () => {
    expect(passe("month", "2027-04-01", "day")).toBe("2027-04-01");
    expect(passe("month", "2027-04-01", "week")).toBe("2027-03-29"); // le 1er avril est un jeudi
    expect(passe("month", "2025-12-01", "day")).toBe("2025-12-01"); // décembre, mais d'une autre année
  });

  it("depuis une semaine : aujourd'hui si elle le contient, sinon son lundi", () => {
    expect(passe("week", "2026-12-28", "day")).toBe("2026-12-31");
    expect(passe("week", "2026-12-07", "day")).toBe("2026-12-07"); // même mois, autre semaine
  });

  it("depuis un jour : sa semaine, son mois", () => {
    expect(passe("day", "2026-12-03", "week")).toBe("2026-11-30");
    expect(passe("day", "2026-12-03", "month")).toBe("2026-12-01");
  });

  it("depuis la liste : aujourd'hui, même si on y était arrivé d'un autre mois", () => {
    expect(passe("list", "2026-12-01", "day")).toBe("2026-12-31");
    expect(passe("list", "2027-04-01", "week")).toBe("2026-12-28");
  });

  it("une semaine à cheval sur deux mois : le mois de son jeudi", () => {
    expect(passe("week", "2026-12-28", "month")).toBe("2026-12-01");
    expect(passe("week", "2027-03-29", "month")).toBe("2027-04-01");
  });

  it("vers la liste : la date ne bouge pas ; aujourd'hui arrive à minuit, comme les autres jours", () => {
    expect(passe("month", "2027-04-01", "list")).toBe("2027-04-01");
    expect(curseurPourVue("day", "month", new Date(2026, 11, 1), maintenant).getHours()).toBe(0);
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
