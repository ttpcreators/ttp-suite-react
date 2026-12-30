import { describe, expect, it } from "vitest";
import { choixDe, lienTelegram, lireTelegram, nomDuBot } from "./alfredTelegram";

describe("Demander à Alfred sur Telegram", () => {
  it("lit le nom du bot, quelle que soit la façon de l'écrire", () => {
    for (const v of ["agent_demo_bot", "@agent_demo_bot", " https://t.me/agent_demo_bot ", "t.me/agent_demo_bot?start=1"]) expect(nomDuBot(v)).toBe("agent_demo_bot");
    for (const v of ["", null, "bot", "un nom", "https://exemple.fr/bot", "javascript:alert(1)"]) expect(nomDuBot(v)).toBe("");
  });
  it("garde le choix de chaque compte", () => {
    const r = lireTelegram({ heures: {}, telegram: { bot: "@agent_demo_bot", comptes: { a: "telegram", b: "app", c: "autre" } } });
    expect(choixDe(r, "a")).toBe("telegram");
    expect(choixDe(r, "b")).toBe("app");
    expect(choixDe(r, "c")).toBeNull();
  });
  it("redemande si le nom du bot manque", () => {
    expect(choixDe(lireTelegram({ telegram: { comptes: { a: "telegram" } } }), "a")).toBeNull();
    expect(choixDe(lireTelegram(null), "a")).toBeNull();
  });
  it("ouvre la discussion avec le début du message", () => {
    expect(lienTelegram("agent_demo_bot")).toBe("https://t.me/agent_demo_bot");
    expect(lienTelegram("agent_demo_bot", "Créateur Nina & co : ")).toBe("https://t.me/agent_demo_bot?text=Cr%C3%A9ateur%20Nina%20%26%20co%20%3A");
  });
});
