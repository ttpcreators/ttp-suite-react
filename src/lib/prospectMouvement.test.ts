import { describe, expect, it } from "vitest";
import { marquesDormantes } from "../../supabase/functions/_shared/marquesDormantes.ts";
import {
  IMMOBILE_JOURS, clientesQuiDorment, dernierEchange, dernierMouvement, joursImmobile, pisteOuverte,
  plusAnciennesDabord, quelMouvement, updatedAtAbsente,
} from "./prospectMouvement";

const NOW = Date.parse("2026-11-30T10:00:00Z");
const contacts = [
  { id: "c1", brand: "Marque Nova", touches: [{ date: "2026-11-02", canal: "email" }, { date: "2026-11-10T09:00:00Z", canal: "email" }], last_contacted: "2026-11-08T08:00:00Z" },
  { id: "c2", brand: "MARQUE NOVA", touches: [], last_contacted: "2026-11-12T08:00:00Z" },
  { id: "c3", brand: "Autre", touches: [{ date: "2026-11-29", canal: "whatsapp" }], last_contacted: null },
];

describe("dernier mouvement", () => {
  it("dernier échange noté : fiche liée ou fiches du même nom de marque (casse et accents ignorés)", () => {
    expect(dernierEchange({ brand: "Marque Nova" }, contacts)).toBe("2026-11-12T08:00:00.000Z");
    expect(dernierEchange({ brand: "Inconnue", contact_id: "c3" }, contacts)).toBe("2026-11-29T12:00:00.000Z");
    expect(dernierEchange({ brand: "Inconnue" }, contacts)).toBeNull();
  });
  it("le plus récent entre l'échange et le changement de fiche, et dit lequel", () => {
    const m1 = dernierMouvement({ brand: "Marque Nova", updated_at: "2026-11-01T10:00:00Z" }, contacts)!;
    expect(m1).toEqual({ date: "2026-11-12T08:00:00.000Z", source: "echange" });
    expect(quelMouvement(m1)).toBe("Échange noté");
    const m2 = dernierMouvement({ brand: "Marque Nova", updated_at: "2026-11-20T10:00:00Z" }, contacts)!;
    expect(m2).toEqual({ date: "2026-11-20T10:00:00.000Z", source: "fiche" });
    expect(quelMouvement(m2)).toBe("Fiche modifiée");
    expect(dernierMouvement({ brand: "Inconnue" }, contacts)).toBeNull();
  });
});

describe("immobile", () => {
  it(`piste ouverte sans mouvement depuis ${IMMOBILE_JOURS} jours ou plus`, () => {
    expect(joursImmobile({ brand: "Marque Nova", stage: "Contact", updated_at: "2026-11-01T10:00:00Z" }, contacts, NOW)).toBe(18);
    expect(joursImmobile({ brand: "Marque Nova", stage: "Négociation", updated_at: "2026-11-20T10:00:00Z" }, contacts, NOW)).toBeNull();
    expect(joursImmobile({ brand: "Inconnue", stage: "Contact" }, contacts, NOW)).toBeNull();
  });
  it("ni signée, ni perdue (libellés du connecteur compris)", () => {
    expect(joursImmobile({ brand: "Marque Nova", stage: "Signé", updated_at: "2026-01-01" }, contacts, NOW)).toBeNull();
    expect(pisteOuverte("Perdue")).toBe(false);
    expect(pisteOuverte("Repérée")).toBe(true);
    expect(pisteOuverte(null)).toBe(true);
  });
  it("les plus anciennes d'abord, sans date à la fin, ordre d'origine à égalité", () => {
    const rows = [{ id: "a", d: "2026-11-20" }, { id: "b", d: null }, { id: "c", d: "2026-11-01T10:00:00Z" }, { id: "d", d: "2026-11-20" }];
    expect(plusAnciennesDabord(rows, (r) => r.d).map((r) => r.id)).toEqual(["c", "a", "d", "b"]);
  });
  it("colonne updated_at absente : reconnue pour recharger sans elle", () => {
    expect(updatedAtAbsente({ code: "42703", message: "column prospects.updated_at does not exist" })).toBe(true);
    expect(updatedAtAbsente({ code: "PGRST116", message: "autre" })).toBe(false);
    expect(updatedAtAbsente(null)).toBe(false);
  });
});

describe("clientes qui dorment (règle d'Alfred, outil marques_dormantes)", () => {
  const collabs = [
    { brand: "Marque Nova", creator: "Léa Exemple", step: 11, status: "active", updated_at: "2026-06-10T10:00:00Z" },
    { brand: "marque nova", creator: "Sam Exemple", step: 8, status: "gagnee", updated_at: "2026-05-02T10:00:00Z" },
    { brand: "Kora Test", creator: "Léa Exemple", step: 11, status: "active", updated_at: "2026-07-01T10:00:00Z" },
    { brand: "Vive Test", creator: "Sam Exemple", step: 11, status: "active", updated_at: "2026-04-01T10:00:00Z" },
    { brand: "Vive Test", creator: "Sam Exemple", step: 3, status: "active", updated_at: "2026-11-20T10:00:00Z" }, // en cours
    { brand: "Lune Test", creator: "Léa Exemple", step: 4, status: "archivee", updated_at: "2026-03-01T10:00:00Z" }, // jamais publiée
  ];
  const prospects = [{ brand: "Kora Test", stage: "Négociation" }, { brand: "Marque Nova", stage: "Signé" }];
  const carnet = [{ brand: "Marque Nova", touches: [{ date: "2026-09-01" }] }];

  it("même résultat que l'outil d'Alfred, mêmes entrées", () => {
    const app = clientesQuiDorment(collabs, prospects, carnet, "2026-11-30");
    expect(app).toEqual(marquesDormantes(collabs, { prospects, contacts: carnet, aujourdhui: "2026-11-30", mois: 4 }));
    expect(app).toEqual([{ marque: "Marque Nova", collabs: 2, createurs: ["Léa Exemple", "Sam Exemple"], derniere: "2026-06-10", mois: 5, pipeline: "Signé" }]);
  });
  it("un échange noté depuis moins de 30 jours : elle ne dort plus", () => {
    expect(clientesQuiDorment(collabs, prospects, [{ brand: "Marque Nova", touches: [{ date: "2026-11-15" }] }], "2026-11-30")).toEqual([]);
  });
});
