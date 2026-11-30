import { describe, expect, it } from "vitest";
import { apresMail, arreter, demarrerSequence } from "../../supabase/functions/_shared/sequence.ts";
import { etapeLabel, promptRelance, sequencesDuJour } from "./sequencesDuJour";

const NOW = new Date("2026-11-20T10:00:00Z");
const s = demarrerSequence({}, "2026-11-20", NOW, "Léa Exemple"); // J+5 prévu le 25

describe("sequencesDuJour", () => {
  const a = { id: "a", sequence: s }; // dû le 25
  const b = { id: "b", sequence: demarrerSequence({}, "2026-11-18", NOW) }; // dû le 23
  const c = { id: "c", sequence: demarrerSequence({}, "2026-11-24", NOW) }; // dû le 29 : pas encore
  const d = { id: "d", sequence: arreter(s, "réponse reçue", NOW, "a_repondu") };
  const e = { id: "e", sequence: s, email_check: { statut: "erreur", raison: "rebond", le: "x" } };
  const f = { id: "f", sequence: null }; // pas de séquence (ou colonne absente)

  it("dues aujourd'hui ou en retard, les plus en retard d'abord ; ni arrêtées, ni adresse en erreur, ni à venir", () => {
    const r = sequencesDuJour([a, b, c, d, e, f], "2026-11-25");
    expect(r.map((x) => x.r.id)).toEqual(["b", "a"]);
    expect(r.map((x) => x.retard)).toEqual([2, 0]);
    expect(r[1].seq.createur).toBe("Léa Exemple");
  });

  it("J+12 aussi, une fois le J+5 fait", () => {
    const j12 = { id: "j12", sequence: apresMail(s, {}, new Date("2026-11-25T10:00:00Z"))! }; // J+12 le 2 déc.
    expect(sequencesDuJour([j12], "2026-12-01")).toEqual([]);
    expect(sequencesDuJour([j12], "2026-12-02").map((x) => x.seq.etape)).toEqual(["J+12"]);
  });

  it("un mail déjà parti pour l'étape la marque « partie » et la range à la fin", () => {
    const parti = { id: "p", sequence: s, touches: [{ id: "gm1", date: "2026-11-25T09:00:00Z", canal: "email", kind: "relance" }] };
    const r = sequencesDuJour([parti, a], "2026-11-25");
    expect(r.map((x) => [x.r.id, x.partie])).toEqual([["a", false], ["p", true]]);
  });

  it("le premier mail, une réponse reçue ou un autre canal ne comptent pas comme relance partie", () => {
    const touches = [
      { id: "t0", date: "2026-11-20T09:59:00Z", canal: "email", kind: "contact" },
      { id: "t1", date: "2026-11-25T08:00:00Z", canal: "email", kind: "reponse" },
      { id: "t2", date: "2026-11-25T08:30:00Z", canal: "whatsapp", kind: "relance" },
    ];
    expect(sequencesDuJour([{ id: "x", sequence: s, touches }], "2026-11-25")[0].partie).toBe(false);
  });
});

describe("textes", () => {
  it("nom de l'étape", () => {
    expect(etapeLabel("J+5")).toBe("Relance J+5");
    expect(etapeLabel("J+12")).toBe("Dernière relance J+12");
  });
  it("la demande à Claude cite l'étape, le créateur proposé, le fil, et n'envoie rien", () => {
    const p = promptRelance({ brand: "Marque Test", person: "Alex", email: "alex@marque-test.fr" }, s);
    expect(p).toContain("relance J+5");
    expect(p).toContain("Marque Test (Alex)");
    expect(p).toContain("Créateur proposé dans la séquence : Léa Exemple");
    expect(p).toContain("creer_brouillon_mail");
    expect(p).toContain("N'envoie rien");
  });
});
