import { describe, expect, it } from "vitest";
import { attenteGains, jourProche, parJour, phraseCollab, rdvRestants } from "./creatorIphone";
import type { OwedLine } from "./creatorOwed";

const T = "2026-12-29"; // mardi
const l = (brand: string, status: OwedLine["status"], date: string | null): OwedLine => ({ key: brand, collabId: null, brand, amount: 100, status, date });

describe("parJour", () => {
  const vu = (g: ReturnType<typeof parJour<{ id: string; date: string | null; urgent?: boolean }>>) => g.map((x) => `${x.quand}: ${x.items.map((i) => i.id).join()}`);
  it("aujourd'hui, demain, puis la suite par date, même en changeant d'année", () => {
    expect(vu(parJour([{ id: "a", date: "2027-01-01" }, { id: "b", date: "2026-12-30" }, { id: "c", date: T }, { id: "d", date: "2026-12-31" }], T))).toEqual(["aujourdhui: c", "demain: b", "ensuite: d,a"]);
  });
  it("en retard : aujourd'hui ; sans date : en dernier, sauf urgent", () => {
    expect(vu(parJour([{ id: "libre", date: null }, { id: "retard", date: "2026-12-20" }, { id: "libre2", date: null }, { id: "loin", date: "2027-02-10" }, { id: "mail", date: null, urgent: true }], T))).toEqual(["aujourdhui: retard,mail", "ensuite: loin,libre,libre2"]);
  });
});

it("jourProche : le nom du jour, puis la date dès que le nom prêterait à confusion", () => {
  expect(["2026-12-31", "2027-01-04", "2027-01-05"].map((d) => jourProche(d, T, "fr-FR"))).toEqual(["jeudi", "lundi", "5 janv."]);
  expect(jourProche("2026-12-31", T, "en-GB")).toBe("Thursday");
});

it("rdvRestants : retire ce qui a commencé depuis plus d'une heure, garde les autres jours et les journées entières", () => {
  const rdv = [{ id: 1, date: T, time: "11:00" }, { id: 2, date: T, time: "18h30" }, { id: 3, date: T, time: null }, { id: 4, date: "2026-12-31", time: "09:00" }, { id: 5, date: T, time: "17 h" }];
  expect(rdvRestants(rdv, T, 17 * 60 + 50).map((x) => x.id)).toEqual([2, 3, 4, 5]);
});

describe("attenteGains", () => {
  it("ce qui est en route d'abord, puis l'échéance la plus proche", () => {
    expect(attenteGains([l("A", "marque", "2027-01-07"), l("B", "arrive", "2026-12-20"), l("C", "verse", "2026-11-01")], T)).toEqual({ n: 2, retards: 0, marque: "B", etat: "arrive", date: "2026-12-20" });
    expect(attenteGains([l("A", "marque", null), l("B", "marque", "2027-01-07")], T)).toMatchObject({ marque: "B", etat: "echeance" });
    expect(attenteGains([l("A", "marque", "2026-12-01"), l("B", "marque", "2027-01-07")], T)).toMatchObject({ etat: "retard", n: 2, retards: 1 });
  });
  it("rien d'attendu", () => {
    expect(attenteGains([l("C", "verse", "2026-11-01")], T)).toBeNull();
    expect(attenteGains(null, T)).toBeNull();
  });
});

it("phraseCollab : une phrase par étape, le paiement seulement s'il y en a un", () => {
  const p = (e: number, payante = true) => phraseCollab(e, { finie: false, payante });
  expect([-1, 0, 1, 2, 3, 4].map((e) => p(e))).toEqual(["Brief bientôt", "Contenu à envoyer", "Contenu envoyé, à valider", "Validé, à publier", "Publié, paiement attendu", "Payé"]);
  expect(p(3, false)).toBe("Publié");
  expect(phraseCollab(3, { finie: true, payante: true })).toBe("Terminée");
});
