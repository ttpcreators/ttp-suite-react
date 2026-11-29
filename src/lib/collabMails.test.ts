import { describe, expect, it } from "vitest";
import { lienDuFil, nomBoite, tableMailsAbsente } from "./collabMails";

describe("mails reliés à une collab", () => {
  it("ouvre le fil dans l'app pour les boîtes de l'agence", () => {
    expect(lienDuFil({ boite: "partnerships", fil: "abc123" })).toContain("thread=abc123");
    expect(lienDuFil({ boite: "Talent", fil: "abc123" })).toContain("box=talent");
    expect(lienDuFil({ boite: "lea@exemple.fr", fil: "abc123" })).toBeNull();
  });
  it("écrit la boîte en clair", () => {
    expect(nomBoite("partnerships")).toBe("partnerships@");
    expect(nomBoite("lea@exemple.fr")).toBe("lea@exemple.fr");
  });
  it("reconnaît une table pas encore créée", () => {
    expect(tableMailsAbsente({ code: "PGRST205" })).toBe(true);
    expect(tableMailsAbsente({ code: "42501" })).toBe(false);
  });
});
