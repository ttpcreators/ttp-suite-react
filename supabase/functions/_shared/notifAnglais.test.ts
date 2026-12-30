import { describe, expect, it } from "vitest";
import { MAIL_STATUS } from "../../../src/lib/creatorMail.ts";
import { texteMarqueAPaye } from "../../../src/lib/factureStatut.ts";
import { EN_CREATORPAGES } from "../../../src/lib/i18n/en-creatorPages.ts";
import { enAnglais, STATUTS_EN } from "./notifAnglais.ts";

describe("notifications d'un créateur à l'espace en anglais", () => {
  it("traduit les textes que les pages de l'agence écrivent en français", () => {
    expect([
      "Concept validé · Maison Alba",
      "PDF joint au brief Maison Alba",
      "Nouvelle idée : un Reel au marché",
      "Tâche terminée : « Envoyer tes stats »",
      "« Envoyer tes stats »",
      "Ta feuille de route a été mise à jour, jette un œil.",
      "Statut de l'agence · Nova : Validé",
      "Statut de l'agence · Nova : été : À vérifier · « on attend le brief »",
      "Nouvelle remarque de ton agence · Nova : call them back",
      texteMarqueAPaye("Nova"),
      "Ta part pour Nova est versée",
    ].map(enAnglais)).toEqual([
      "Concept approved · Maison Alba",
      "PDF added to the Maison Alba brief",
      "New idea: un Reel au marché",
      "Task done: “Envoyer tes stats”",
      "“Envoyer tes stats”",
      "Your roadmap was updated, take a look.",
      "Agency status · Nova: Approved",
      "Agency status · Nova : été: To check · “on attend le brief”",
      "New note from your agency · Nova: call them back",
      "Nova paid · your payout is on its way",
      "Your share for Nova has been paid",
    ]);
  });

  it("traduit aussi un texte coupé avant son guillemet de fin", () => {
    expect(enAnglais("Statut de l'agence · Nova : Refusé · « le budget est trop")).toBe("Agency status · Nova: Declined · “le budget est trop”");
    expect(enAnglais("« Envoyer tes st")).toBe("“Envoyer tes st”");
  });

  it("laisse tel quel un texte libre", () => {
    for (const t of ["Envoyer tes stats", "Send your stats", "Validé", "", "Shooting « été » jeudi"]) expect(enAnglais(t)).toBe(t);
  });

  it("connaît tous les statuts d'un échange, avec les mots de l'espace en anglais", () => {
    for (const { label } of MAIL_STATUS) expect(STATUTS_EN[label], label).toBe(EN_CREATORPAGES[label]);
    expect(STATUTS_EN["En cours"]).toBe(EN_CREATORPAGES["En cours"]);
  });
});
