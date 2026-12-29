import { describe, expect, it } from "vitest";
import { issueBalayage, passeSeuil } from "./balayage";

const m = { boutons: 156, ligne: 370, avant: true };

describe("balayage d'une ligne", () => {
  it("dit où en est le doigt", () => {
    expect(passeSeuil(-10, m)).toBe("rien");
    expect(passeSeuil(-90, m)).toBe("ouvre");
    expect(passeSeuil(-260, m)).toBe("grand");
    expect(passeSeuil(40, m)).toBe("rien");
    expect(passeSeuil(90, m)).toBe("avant");
  });

  it("garde de la place entre les boutons ouverts et le grand balayage", () => {
    expect(passeSeuil(-240, { ...m, boutons: 234 })).toBe("ouvre");
    expect(passeSeuil(-290, { ...m, boutons: 234 })).toBe("grand");
  });

  it("ouvre, ferme ou agit au doigt levé", () => {
    const f = { ...m, ouverte: false };
    expect(issueBalayage(-20, 0, f)).toBe("fermer");
    expect(issueBalayage(-20, -600, f)).toBe("ouvrir");
    expect(issueBalayage(-80, 0, f)).toBe("ouvrir");
    expect(issueBalayage(-300, 0, f)).toBe("grand");
    expect(issueBalayage(80, 0, f)).toBe("avant");
    expect(issueBalayage(80, 0, { ...f, avant: false })).toBe("fermer");
  });

  it("referme une ligne ouverte qu'on repousse", () => {
    const o = { ...m, avant: false, ouverte: true };
    expect(issueBalayage(-150, 0, o)).toBe("ouvrir");
    expect(issueBalayage(-100, 0, o)).toBe("fermer");
    expect(issueBalayage(-150, 500, o)).toBe("fermer");
  });

  it("sans action à gauche, ne s'ouvre jamais", () => {
    expect(issueBalayage(-300, -900, { boutons: 0, ligne: 370, avant: true, ouverte: false })).toBe("fermer");
  });
});
