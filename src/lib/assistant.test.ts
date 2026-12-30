import { describe, expect, it } from "vitest";
import { alfredEstAMoi, assistantDe, prenomAssistant, reglagesAvecAssistant, SANS_ASSISTANT, texteAccords, vientDeLui } from "./assistant";

const ALFRED = { id: "alfred", nom: "Alfred", reglages: {} as unknown };
const deMarc = [{ id: "g-alfred", client_name: "Claude Code (ttp_alfred)", agent: true }, { id: "g-marc", client_name: "Claude", agent: false }];
const deGianni = [{ id: "g-gianni", client_name: "Claude", agent: false }];

describe("chaque fondateur a son assistant", () => {
  it("Alfred est à celui qui a sa connexion, pas à l'autre", () => {
    expect(alfredEstAMoi(deMarc)).toBe(true);
    expect(alfredEstAMoi(deGianni)).toBe(false);
    // Un autre agent autonome n'est pas Alfred.
    expect(alfredEstAMoi([{ id: "x", client_name: "Claude", agent: true }])).toBe(false);
    expect(assistantDe("marc", ALFRED, deMarc)).toMatchObject({ nom: "Alfred", Nom: "Alfred", nomme: true, alfred: true });
  });

  it("sans prénom écrit, l'autre ne voit jamais « Alfred »", () => {
    expect(assistantDe("gianni", ALFRED, deGianni)).toMatchObject({ nom: "ton assistant", Nom: "Ton assistant", nomme: false, alfred: false });
  });

  it("le prénom et le bot de chacun, sans toucher à ceux de l'autre ni au reste", () => {
    const avant = { heures: { matin: 9 }, telegram: { bot: "bot_marc", comptes: { marc: "telegram" } } };
    const apres = reglagesAvecAssistant(avant, "gianni", { nom: " Bruno ", bot: "@bot_gianni", choix: "telegram" });
    expect(apres.heures).toEqual({ matin: 9 });
    const ligne = { nom: "Alfred", reglages: apres };
    expect(assistantDe("gianni", ligne, deGianni)).toMatchObject({ nom: "Bruno", bot: "bot_gianni", choix: "telegram" });
    expect(assistantDe("marc", ligne, deMarc)).toMatchObject({ nom: "Alfred", bot: "bot_marc", choix: "telegram" });
  });

  it("changer de choix garde le prénom et le bot déjà écrits", () => {
    const un = reglagesAvecAssistant({}, "gianni", { nom: "Bruno", bot: "bot_gianni", choix: "telegram" });
    const deux = reglagesAvecAssistant(un, "gianni", { nom: "", bot: "", choix: "app" });
    expect(assistantDe("gianni", { reglages: deux }, deGianni)).toMatchObject({ nom: "Bruno", bot: "bot_gianni", choix: "app" });
  });

  it("le bot de l'ancien réglage ne sert pas au compte qui ne l'a pas choisi", () => {
    const ligne = { nom: "Alfred", reglages: { telegram: { bot: "bot_marc", comptes: { marc: "telegram" } } } };
    expect(assistantDe("gianni", ligne, deGianni)).toMatchObject({ bot: "", choix: null });
  });

  it("ce que propose un second agent (Muse) n'est pas mis sur le compte d'Alfred", () => {
    const marc = assistantDe("marc", ALFRED, [...deMarc, { id: "g-muse", client_name: "Muse", agent: true }]);
    expect(marc).toMatchObject({ nom: "Alfred", connexions: ["g-alfred", "g-marc"] });
    expect(vientDeLui({ grant_id: "g-muse", agent_id: "muse" }, marc)).toBe(false);
    expect(vientDeLui({ grant_id: "g-alfred" }, marc)).toBe(true);
  });

  it("refuse un prénom qui n'en est pas un", () => {
    expect(prenomAssistant("Bruno")).toBe("Bruno");
    expect(prenomAssistant("@bot")).toBe("");
    expect(prenomAssistant("<b>x</b>")).toBe("");
    expect(prenomAssistant("a".repeat(30))).toBe("");
  });

  it("la carte « À valider » ne cite que celui qui attend", () => {
    const marc = assistantDe("marc", ALFRED, deMarc);
    const gianni = assistantDe("gianni", ALFRED, deGianni);
    const dAlfred = { agent_id: "alfred", grant_id: "g-alfred" };
    expect(vientDeLui(dAlfred, marc)).toBe(true);
    expect(vientDeLui({ agent_id: "alfred", grant_id: null }, marc)).toBe(true);
    expect(vientDeLui(dAlfred, gianni)).toBe(false);
    expect(vientDeLui({ grant_id: "g-gianni" }, gianni)).toBe(true);
    expect(texteAccords(3, true, marc)).toBe("Alfred attend ton accord");
    expect(texteAccords(3, false, gianni)).toBe("Attendent un accord");
    expect(texteAccords(0, false, SANS_ASSISTANT)).toBe("Rien n'attend");
  });
});
