import { describe, expect, it } from "vitest";
import { destinatairesCarte, familleDebut, type MailPrepare, premierePhrase, refusDebut } from "./repetition.ts";

const merci = (qui: string, parti = true): MailPrepare => ({ texte: `Bonjour,\n\nMerci pour votre réponse.\n\nLéa est libre jeudi.`, a: [qui], parti });
const fait = (qui: string, parti = true): MailPrepare => ({ texte: "Bonjour Agathe,\n\nLéa est partante.", a: [qui], parti });
const NOUVEAU = "Bonjour Nora,\n\nMerci beaucoup pour votre message, c'est très clair.\n\nJeudi 14 h ?";

describe("la première phrase", () => {
  it("sans le salut, sur sa ligne ou dans la même, ni les vœux", () => {
    expect(premierePhrase("Bonjour Agathe,\n\nLéa est partante. Elle est libre jeudi.")).toBe("Léa est partante.");
    expect(premierePhrase("Hello Léa, ton reel Nova c'est jeudi 18 h.\nPense au code.")).toBe("ton reel Nova c'est jeudi 18 h.");
    expect(premierePhrase("Bonjour Agathe,\n\nBonne année ! Merci pour votre retour.")).toBe("Merci pour votre retour.");
    expect(premierePhrase("Bonjour Agathe, bonne année :)\n\nJeudi me va.")).toBe("Jeudi me va.");
    expect(premierePhrase("")).toBe("");
  });
  it("les formules qui reviennent sont reconnues, le reste non", () => {
    for (const t of ["Bonjour,\n\nMerci pour votre retour !", "Hello Léa,\n\nAucun souci, et merci pour ta réponse !", "Bonjour,\n\nUn grand merci pour la vidéo."]) expect(familleDebut(t), t).toBe("un merci");
    expect(familleDebut("Bonjour,\n\nJe reviens vers vous pour Léa.")).toContain("reviens");
    expect(familleDebut("Bonjour,\n\nJ’espère que vous allez bien.")).toContain("espère");
    expect(familleDebut("Hello Nadia,\n\nThank you for your reply.")).toContain("Thank");
    for (const t of ["Bonjour,\n\nLéa est partante.", "Bonjour,\n\nJeudi 14 h, c'est bon pour nous.", "Bonjour,\n\nSuperbe vidéo, on valide.", "Bonjour,\n\nNova a réglé la facture."]) expect(familleDebut(t), t).toBeNull();
  });
});

describe("un début déjà pris est refusé", () => {
  const autres = (n: number, m = merci) => Array.from({ length: n }, (_, i) => m(`c${i}@exemple.fr`));
  it("quatre des dix derniers mails commencent pareil : la première phrase est à réécrire", () => {
    const r = refusDebut(NOUVEAU, ["nora@exemple.fr"], [...autres(4), ...autres(6, fait)]);
    expect(r).toMatch(/^Brouillon non créé : 4 de tes 10 derniers mails commencent par un merci/);
    expect(r).toContain("Réécris seulement la première phrase");
    expect(refusDebut(NOUVEAU, ["nora@exemple.fr"], [...autres(3), ...autres(7, fait)])).toBeNull();
  });
  it("seuls les dix derniers comptent", () => {
    expect(refusDebut(NOUVEAU, ["nora@exemple.fr"], [...autres(10, fait), ...autres(8)])).toBeNull();
  });
  it("son dernier mail à cette personne commençait pareil", () => {
    expect(refusDebut(NOUVEAU, ["Nora@exemple.fr"], [merci("nora@exemple.fr")])).toContain("à cette personne");
    expect(refusDebut(NOUVEAU, ["nora@exemple.fr"], [fait("nora@exemple.fr"), merci("nora@exemple.fr")])).toBeNull();
  });
  it("refaire un brouillon qui attend encore n'est pas se répéter", () => {
    expect(refusDebut(NOUVEAU, ["nora@exemple.fr"], [merci("nora@exemple.fr", false)])).toBeNull();
  });
  it("un début qui ne ressemble à aucune formule passe toujours : jamais deux refus de suite", () => {
    expect(refusDebut("Bonjour Nora,\n\nJeudi 14 h, c'est bon pour nous.", ["nora@exemple.fr"], autres(10))).toBeNull();
  });
});

it("les destinataires d'une carte, sans les copies", () => {
  expect(destinatairesCarte("À : Nora <Nora.pro@exemple.fr>, sami@exemple.fr · Cc : agathe@exemple.fr")).toEqual(["nora.pro@exemple.fr", "sami@exemple.fr"]);
  expect(destinatairesCarte(null)).toEqual([]);
});
