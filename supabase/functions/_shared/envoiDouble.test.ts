import { describe, expect, it } from "vitest";
import { envoiEnDouble } from "./envoiDouble.ts";

const T = Date.parse("2026-12-11T19:49:55Z");
const premier = { contact_email: "contact@nova.example", subject: "Léa et Nova pour janvier", created_at: "2026-12-11T19:49:43Z" };

describe("un même mail ne part pas deux fois", () => {
  it("refuse le même objet à la même adresse 12 secondes après", () => {
    expect(envoiEnDouble([premier], "Contact@Nova.example", "Léa et Nova  pour janvier", T)).toBe(true);
  });
  it("laisse partir un autre objet, une autre adresse, ou le même mail 3 minutes après", () => {
    expect(envoiEnDouble([premier], "contact@nova.example", "Autre sujet", T)).toBe(false);
    expect(envoiEnDouble([premier], "julie@nova.example", "Léa et Nova pour janvier", T)).toBe(false);
    expect(envoiEnDouble([premier], "contact@nova.example", "Léa et Nova pour janvier", T + 4 * 60_000)).toBe(false);
  });
});
