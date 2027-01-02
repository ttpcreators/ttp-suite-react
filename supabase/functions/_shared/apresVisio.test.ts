import { describe, expect, it } from "vitest";
import { ACTION_VISIO, aRedemander, dealsPasOuverts, detailVisio, finiesDuJour, joursOuvres, visiosNotees, visiosSansSuite } from "./apresVisio.ts";

const ID = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const rdv = (n: number, o: Record<string, unknown> = {}) => ({ id: ID(n), date: "2026-12-22", time: "15:00", title: `Visio Marque ${n}`, type: "call", deleted: false, ...o });
const ICI = { jour: "2026-12-22", heure: "19:00" };
const note = (n: number, resultat: "deal" | "non" = "non", o: Record<string, string> = {}) => ({ action: ACTION_VISIO, detail: detailVisio({ rdv: ID(n), resultat, marque: "Nova", ...o }), cree_le: "2026-12-22T17:00:00+00:00" });

describe("les visios sans suite", () => {
  it("finie depuis 45 minutes et pas notée : elle est là ; notée : plus rien", () => {
    expect(visiosSansSuite([rdv(1)], [], ICI)).toMatchObject([{ id: ID(1), heure: "15:00", titre: "Visio Marque 1" }]);
    expect(visiosSansSuite([rdv(1)], [], { jour: "2026-12-22", heure: "15:44" })).toEqual([]);
    expect(visiosSansSuite([rdv(1)], [], { jour: "2026-12-22", heure: "15:45" })).toHaveLength(1);
    expect(visiosSansSuite([rdv(1)], [note(1)], ICI)).toEqual([]);
  });
  it("ni une échéance, ni un tournage, ni une tâche, ni un rendez-vous annulé, supprimé ou à venir", () => {
    const non = [rdv(1, { type: "deadline" }), rdv(2, { type: "shoot" }), rdv(3, { title: "Tâche : appeler Nova" }), rdv(4, { title: "Annulé : visio Nova" }), rdv(8, { title: "Visio Nova (reportée au 29)" }), rdv(5, { deleted: true }), rdv(6, { date: "2026-12-23" }), rdv(7, { time: null })];
    expect(visiosSansSuite(non, [], ICI)).toEqual([]);
  });
  it("sans heure : seulement le lendemain", () => {
    expect(visiosSansSuite([rdv(1, { time: "" })], [], { jour: "2026-12-23", heure: "08:00" })).toHaveLength(1);
  });
  it("l'invitation Google et celle de l'app à la même heure : une seule, et noter l'une suffit", () => {
    const deux = [rdv(1), rdv(2, { description: "Contact : julie@nova.test" })];
    expect(visiosSansSuite(deux, [], ICI)).toMatchObject([{ id: ID(2) }]);
    expect(visiosSansSuite(deux, [note(1)], ICI)).toEqual([]);
  });
  it("les plus récentes d'abord", () => {
    expect(visiosSansSuite([rdv(1, { date: "2026-12-15" }), rdv(2), rdv(3, { time: "09:00" })], [], ICI).map((v) => v.id)).toEqual([ID(2), ID(3), ID(1)]);
  });
});

describe("le détail au journal", () => {
  it("garde l'id entier même avec un long résumé, et se relit", () => {
    const d = detailVisio({ rdv: ID(1), resultat: "a_suivre", marque: "Nova", createur: "Léa", resume: "x".repeat(900), suite: "envoyer les stats", date: "2026-12-24" });
    expect(d.length).toBeLessThanOrEqual(500);
    expect(visiosNotees([{ action: ACTION_VISIO, detail: d, cree_le: "2026-12-22" }]).has(ID(1))).toBe(true);
    expect(visiosNotees([{ action: "autre", detail: d, cree_le: "2026-12-22" }]).size).toBe(0);
  });
});

describe("juste après", () => {
  it("les appels du jour, dans l'ordre où ils ont eu lieu ; jamais ceux d'hier ni sans heure", () => {
    const visios = visiosSansSuite([rdv(1, { time: "10:00" }), rdv(2, { time: "11:00" }), rdv(3, { date: "2026-12-21" }), rdv(4, { time: "" })], [], ICI);
    expect(finiesDuJour(visios, "2026-12-22").map((v) => v.id)).toEqual([ID(1), ID(2)]);
  });
});

describe("ce que l'iMac redemande le soir", () => {
  const v = (jour: string) => [{ id: ID(1), jour, heure: "15:00", titre: "Visio", avec: "", description: "" }];
  it("trois soirs de semaine, puis plus rien", () => {
    // 21 décembre 2026 : un lundi.
    expect(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"].map((j) => aRedemander(v("2026-12-21"), j).length)).toEqual([1, 1, 1, 0]);
  });
  it("une visio du vendredi revient le lundi et le mardi, jamais le week-end", () => {
    expect(["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"].map((j) => aRedemander(v("2026-12-18"), j).length)).toEqual([1, 0, 0, 1, 1, 0]);
    expect(joursOuvres("2026-12-18", "2026-12-21")).toBe(1);
  });
});

describe("une visio « deal » sans deal ouvert", () => {
  const ouvert = (detail: string, cree_le = "2026-12-22T18:00:00+00:00") => ({ action: "deal_ouvert", detail, cree_le });
  it("revient tant qu'ouvrir_deal n'a pas été fait pour la marque", () => {
    expect(dealsPasOuverts([note(1, "deal")])).toMatchObject([{ marque: "Nova" }]);
    expect(dealsPasOuverts([note(1, "deal")])[0].detail).not.toMatch(/rdv 0/);
    expect(dealsPasOuverts([note(1, "deal"), ouvert("Nova × Léa · Négociation · 900 € HT · fil f1")])).toEqual([]);
    expect(dealsPasOuverts([note(1, "deal"), ouvert("Autre · Contact · fil f1")])).toHaveLength(1);
    expect(dealsPasOuverts([note(1, "deal"), ouvert("Nova · Contact · fil f1", "2026-12-10T10:00:00+00:00")])).toHaveLength(1);
    expect(dealsPasOuverts([note(1, "non")])).toEqual([]);
  });
});
