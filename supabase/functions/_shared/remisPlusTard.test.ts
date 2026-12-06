import { describe, expect, it } from "vitest";
import { heureDeReport, reportEchu, reportPasEnPlace } from "./remisPlusTard.ts";

describe("remis à plus tard (statut reporte)", () => {
  const maintenant = new Date("2026-12-06T15:30:00Z"); // 16 h 30 à Paris (heure d'hiver)

  it("lit une heure de Paris", () => {
    expect(heureDeReport("2026-12-06 17:00", maintenant)).toEqual({ iso: "2026-12-06T16:00:00.000Z" });
    expect(heureDeReport("2026-12-07", maintenant)).toEqual({ iso: "2026-12-07T08:00:00.000Z" });
    expect(heureDeReport("2026-12-07 9h30", maintenant)).toEqual({ iso: "2026-12-07T08:30:00.000Z" });
    expect(heureDeReport("2026-12-07T10:00:00+01:00", maintenant)).toEqual({ iso: "2026-12-07T09:00:00.000Z" });
  });

  it("tient compte de l'heure d'été", () => {
    expect(heureDeReport("2027-04-02 09:00", new Date("2027-03-20T10:00:00Z"))).toEqual({ iso: "2027-04-02T07:00:00.000Z" });
  });

  it("met demain 9 h sans heure donnée", () => {
    expect(heureDeReport("", maintenant)).toEqual({ iso: "2026-12-07T08:00:00.000Z" });
    expect(heureDeReport(undefined, maintenant)).toEqual({ iso: "2026-12-07T08:00:00.000Z" });
  });

  it("refuse une heure passée, trop lointaine ou illisible", () => {
    expect(heureDeReport("2026-12-06 09:00", maintenant)).toHaveProperty("erreur");
    expect(heureDeReport("2027-03-01", maintenant)).toHaveProperty("erreur");
    expect(heureDeReport("lundi prochain", maintenant)).toHaveProperty("erreur");
  });

  it("dit quand la remise est arrivée à son heure", () => {
    expect(reportEchu("2026-12-06T16:00:00.000Z", maintenant)).toBe(false);
    expect(reportEchu("2026-12-06T15:00:00.000Z", maintenant)).toBe(true);
    expect(reportEchu(null, maintenant)).toBe(true);
  });

  it("reconnaît le statut pas encore en place en base", () => {
    expect(reportPasEnPlace({ code: "23514", message: "violates check constraint \"actions_statut_check\"" })).toBe(true);
    expect(reportPasEnPlace({ code: "PGRST204", message: "Could not find the 'reporte_jusqu' column" })).toBe(true);
    expect(reportPasEnPlace({ code: "42501", message: "permission denied" })).toBe(false);
    expect(reportPasEnPlace(null)).toBe(false);
  });
});
