import { describe, expect, it } from "vitest";
import { doublonPlanning, motsCles } from "./planningDoublon.ts";

const ev = (id: string, date: string, time: string | null, title: string, extra: Record<string, string> = {}) => ({ id, date, time, title, ...extra });

describe("planning : doublons et chevauchements", () => {
  it("garde les mots qui portent le sujet", () => {
    expect([...motsCles("Call Visio avec Inès (Kora) · rdv")]).toEqual(["ines", "kora"]);
  });

  it("repère le même rendez-vous écrit autrement", () => {
    const list = [ev("a", "2026-11-12", "15:00", "Call Kora × Zoé")];
    expect(doublonPlanning(list, { date: "2026-11-12", time: "15:30", title: "Visio Kora" }).doublon?.id).toBe("a");
    // Par l'adresse de l'invité notée dans l'évènement
    const avecMail = [ev("b", "2026-11-12", "10:00", "Point marque", { description: "Invités : ines@agence-exemple.fr" })];
    expect(doublonPlanning(avecMail, { date: "2026-11-12", time: "10:00", title: "Rendez-vous Inès Conseil", emails: ["Ines@agence-exemple.fr"] }).doublon?.id).toBe("b");
    // Le même créateur, sans mot en commun
    const meme = [ev("c", "2026-11-12", "18:00", "Tournage", { who: "Léna Morel" })];
    expect(doublonPlanning(meme, { date: "2026-11-12", time: "18:30", title: "Shoot Nova", who: "Lena Morel" }).doublon?.id).toBe("c");
  });

  it("ne confond pas deux rendez-vous différents, et signale un chevauchement", () => {
    const list = [ev("a", "2026-11-12", "15:00", "Call Kora"), ev("b", "2026-11-13", "15:00", "Call Solvi")];
    const r = doublonPlanning(list, { date: "2026-11-12", time: "15:30", title: "Visio Nike" });
    expect(r.doublon).toBeNull();
    expect(r.chevauche?.id).toBe("a");
    expect(doublonPlanning(list, { date: "2026-11-12", time: "18:00", title: "Call Kora" }).doublon).toBeNull();
    expect(doublonPlanning(list, { date: "2026-11-14", time: "15:00", title: "Call Kora" })).toEqual({ doublon: null, chevauche: null });
  });

  it("un rappel « Tâche : … » ne se compare qu'aux autres rappels, sur son sujet", () => {
    const list = [ev("t", "2026-12-28", null, "Tâche : relancer Kora", { who: "Léna Morel" }), ev("p", "2026-12-28", "15:00", "Call Kora", { who: "Léna Morel" })];
    const c = (title: string, time: string | null = null) => ({ date: "2026-12-28", time, title, who: "Léna Morel" });
    expect(doublonPlanning(list, c("Tâche : relancer Solvi"))).toEqual({ doublon: null, chevauche: null });
    expect(doublonPlanning(list, c("Tâche : relance Kora")).doublon?.id).toBe("t");
    expect(doublonPlanning(list, c("Visio Kora", "15:00")).doublon?.id).toBe("p");
    expect(doublonPlanning([list[0]], c("Visio Kora", "15:00")).doublon).toBeNull();
  });

  it("sans heure, le même créateur ou un autre genre ne suffit pas", () => {
    const list = [ev("p", "2026-12-28", null, "Publication Nova Léna", { who: "Léna Morel" })];
    expect(doublonPlanning(list, { date: "2026-12-28", time: "15:00", title: "Call Léna", who: "Léna Morel" }).doublon).toBeNull();
    expect(doublonPlanning(list, { date: "2026-12-28", time: "15:00", title: "Call Nova", who: "Léna Morel" }).doublon).toBeNull();
    expect(doublonPlanning(list, { date: "2026-12-28", title: "Post Nova", who: "Léna Morel" }).doublon?.id).toBe("p");
  });
});
