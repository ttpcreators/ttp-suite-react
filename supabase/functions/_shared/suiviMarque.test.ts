import { describe, expect, it } from "vitest";
import { dejaSuivie, texteDejaSuivie } from "./suiviMarque.ts";

describe("le verrou anti-doublon de contacts", () => {
  const maintenant = Date.parse("2026-12-01T12:00:00Z");
  it("voit une séquence en cours", () => {
    const d = dejaSuivie([{ id: "c1", person: "Léa Exemple", sequence: { statut: "en_cours", etape: "J+5", prochaine: "2026-12-03" } }], maintenant);
    expect(d?.raison).toContain("séquence en cours");
    expect(texteDejaSuivie(d!, "Marque Exemple")).toContain("[contact c1]");
  });
  it("voit un échange récent, pas un vieux", () => {
    expect(dejaSuivie([{ id: "c2", touches: [{ date: "2026-11-20", canal: "email" }] }], maintenant)?.raison).toContain("2026-11-20");
    expect(dejaSuivie([{ id: "c3", touches: [{ date: "2026-08-01" }] }], maintenant)).toBeNull();
    expect(dejaSuivie([{ id: "c4", sequence: { statut: "arretee" } }], maintenant)).toBeNull();
  });
});
