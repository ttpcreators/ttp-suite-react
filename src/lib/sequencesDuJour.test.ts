import { describe, expect, it } from "vitest";
import { apresMail, arreter, avancerParJournal, demarrerSequence, etapeFaite } from "../../supabase/functions/_shared/sequence.ts";
import { ATTENTE_RELEVE_MS, etapeLabel, faitPossible, promptRelance, sequencesDuJour } from "./sequencesDuJour";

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

  it("un mail où la marque n'était qu'en copie ne compte pas ; un échange noté à la main, oui", () => {
    const cc = [{ id: "gm2", date: "2026-11-25T09:00:00Z", canal: "email", kind: "relance", cc: true }];
    expect(sequencesDuJour([{ id: "x", sequence: s, touches: cc }], "2026-11-25")[0]).toMatchObject({ partie: false, partieLe: null });
    const main = [{ id: "cl1", date: "2026-11-25", canal: "email", kind: "relance" }];
    expect(sequencesDuJour([{ id: "x", sequence: s, touches: main }], "2026-11-25")[0]).toMatchObject({ partie: true, partieLe: Date.parse("2026-11-25") });
  });

  it("même règle que la relève : une ligne « Envoyé » avance au passage suivant, une ligne à faire n'avance pas", () => {
    const journaux = [
      [],
      [{ id: "gm0", date: "2026-11-20T09:59:00Z", canal: "email", kind: "contact" }],
      [{ id: "gm1", date: "2026-11-25T09:00:00Z", canal: "email", kind: "relance" }],
      [{ id: "gm1", date: "2026-11-23T09:00:00Z", canal: "email", kind: "relance" }],
      [{ id: "gm1", date: "2026-11-21T09:00:00Z", canal: "email", kind: "relance" }],
      [{ id: "gm2", date: "2026-11-25T09:00:00Z", canal: "email", kind: "relance", cc: true }],
      [{ id: "r1", date: "2026-11-25T09:00:00Z", canal: "email", kind: "reponse" }],
      [{ id: "cl1", date: "2026-11-24", canal: "email", kind: "relance" }],
    ];
    for (const touches of journaux) {
      const [x] = sequencesDuJour([{ id: "x", sequence: s, touches }], "2026-11-25");
      expect(avancerParJournal(s, touches) !== null).toBe(x.partie);
    }
  });
});

describe("Fait", () => {
  const now = Date.parse("2026-11-25T12:00:00Z");
  it("seulement sur une ligne « Envoyé » restée telle après un passage de la relève", () => {
    expect(faitPossible({ partie: true, partieLe: now - ATTENTE_RELEVE_MS }, now)).toBe(true);
    expect(faitPossible({ partie: true, partieLe: now - 10 * 60_000 }, now)).toBe(false);
    expect(faitPossible({ partie: false, partieLe: null }, now)).toBe(false);
  });

  const j5 = { id: "gm1", date: "2026-11-30T09:00:00Z", canal: "email", kind: "relance" };
  const j12 = { id: "gm2", date: "2026-12-02T10:00:00Z", canal: "email", kind: "relance" };

  it("J+5 le 30/11, « Fait » le 1/12, J+12 le 2/12 : la ligne passe « Envoyé » et la séquence finit", () => {
    const [x] = sequencesDuJour([{ id: "x", sequence: s, touches: [j5] }], "2026-11-30");
    expect(x).toMatchObject({ partie: true, partieLe: Date.parse(j5.date) });
    // « Fait » daté du clic (etape_faite d'Alfred, ou l'app avant cette correction) et « Fait » de l'app, daté du mail noté.
    const clic = etapeFaite(s, {}, new Date("2026-12-01T09:00:00Z"))!;
    const app = etapeFaite(s, {}, new Date(x.partieLe!))!;
    for (const fait of [clic, app]) {
      for (const jour of ["2026-12-02", "2026-12-05"]) {
        const [y] = sequencesDuJour([{ id: "x", sequence: fait, touches: [j5, j12] }], jour);
        expect(y.seq.etape).toBe("J+12");
        expect(y).toMatchObject({ partie: true, partieLe: Date.parse(j12.date) });
      }
      expect(avancerParJournal(fait, [j5, j12])).toMatchObject({ statut: "finie", faites: ["J0", "J+5", "J+12"] });
    }
  });

  it("« Fait » daté du mail noté : même cliqué après le départ de la J+12, la séquence finit", () => {
    const [x] = sequencesDuJour([{ id: "x", sequence: s, touches: [j5, j12] }], "2026-12-03");
    expect(x.seq.etape).toBe("J+5");
    expect(x.partieLe).toBe(Date.parse(j5.date));
    const fait = etapeFaite(s, {}, new Date(x.partieLe!))!;
    expect(sequencesDuJour([{ id: "x", sequence: fait, touches: [j5, j12] }], "2026-12-03")[0]).toMatchObject({ partie: true, partieLe: Date.parse(j12.date) });
    expect(avancerParJournal(fait, [j5, j12])).toMatchObject({ statut: "finie" });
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
