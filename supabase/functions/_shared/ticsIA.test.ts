import { describe, expect, it } from "vitest";
import { FORMULES_IA, refusIA, ticsIAMail } from "./ticsIA.ts";
import { DEFAULT_MAIL_MODELS } from "./mailModels.ts";
import { DEFAULT_TEMPLATES } from "../../../src/lib/mailTemplates.ts";
import { docMailText } from "../../../src/lib/docMail.ts";
import { relanceEmail, rappelEcheanceEmail } from "../../../src/lib/relance.ts";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { FORMULES_IA as formulesAlfred } from "../../../agents/alfred/texte.mjs";

const IA = [
  "Bonjour Agathe,\n\nJ'espère que ce message vous trouve bien !",
  "Je me permets de revenir vers vous concernant le devis.",
  "Je me permets de revenir vers vous suite à notre échange.",
  "Je reste à votre entière disposition.",
  "Dans l’attente de votre retour, belle journée.",
  "Merci de régler dans les meilleurs délais.",
  "Un créateur parfaitement aligné avec votre marque.",
  "**Proposition** : un Reel",
  "Le format — un Reel — vous irait ?",
  "Top ✨🚀🙌",
];
const MARC = [
  "Bonjour Agathe,\n\nVous lancez votre gamme running en janvier, et Sami prépare un semi pour mars.\nSon media kit : https://ttpcreators.pro/mediakit/sami__2026\nOn en parle 15 min cette semaine ?\n\nMarc",
  "Bonjour,\n\nVoici la facture 2026-185 : 1 273,00 €, à régler avant le 30/12/2026.\n\nMerci,\nTTP Creators",
  "Je me permets de vous écrire de la part de Julie.",
  "Hello Léa, merci ! :)",
  "Écrivez à julie__pro@exemple.fr",
];

describe("ticsIAMail", () => {
  it("les tics de chatbot sont arrêtés", () => {
    for (const t of IA) expect(ticsIAMail(t), t).not.toBeNull();
  });
  it("un mail écrit comme Marc passe", () => {
    for (const t of MARC) expect(ticsIAMail(t), t).toBeNull();
  });
  it("le refus dit quoi faire", () => {
    expect(refusIA(IA[1])).toMatch(/^Brouillon non créé : ça fait IA, « Je me permets de revenir vers vous »/);
    expect(refusIA(MARC[0])).toBeNull();
  });
  it("même liste de formules que le contrôle des WhatsApp d'Alfred", () => {
    expect(FORMULES_IA).toEqual(formulesAlfred);
  });
  it("les modèles de mails de l'app passent le contrôle", () => {
    const inv = { ref: "2026-185", party: "Nova", amount: "1273", amountLabel: "1 273,00 €" };
    const doc = { issuerName: "TTP Creators", ref: "D-1", amount: "900,00 €", date: "15/12/2026" };
    const textes = [
      ...DEFAULT_MAIL_MODELS.map((m) => m.body),
      ...DEFAULT_TEMPLATES.map((m) => `${m.subject}\n${m.body}`),
      ...[0, 1, 2].map((n) => relanceEmail(inv, n).body),
      rappelEcheanceEmail(inv, "21 déc.").body,
      ...(["J+2", "J+5", "J+10", undefined] as const).map((r) => docMailText({ ...doc, kind: "devis", relance: r, sentOn: "01/12/2026" } as never).body),
      docMailText({ ...doc, kind: "facture" } as never).body,
    ];
    for (const t of textes) expect(ticsIAMail(t), t).toBeNull();
  });
});

import { refusMessage } from "./ticsIA.ts";
import { tonFamilier } from "./tonPro.ts";

describe("les WhatsApp, DM et messages LinkedIn d'Alfred", () => {
  it("arrête le ton familier et les tics d'IA", () => {
    expect(refusMessage("Hellooo Ambre, comment tu vas ?", tonFamilier)).toContain("ton trop familier");
    expect(refusMessage("Hello Ambre — je te glisse deux profils", tonFamilier)).toContain("tiret long");
    expect(refusMessage("Hello Ambre, n'hésitez pas à revenir vers moi", tonFamilier)).toContain("ça fait IA");
  });

  it("laisse passer un message de Marc, et une liste de DM avec des emojis", () => {
    expect(refusMessage("Hello Ambre, comment tu vas ? Je te glisse deux profils dispos pour janvier. Tu as des briefs food qui arrivent ?", tonFamilier)).toBeNull();
    expect(refusMessage("1. Hello ! 🎄 Léa ferait un joli cocon d'hiver 🔥 Je t'envoie l'idée par mail ? 😊\n2. Hello ! ✨ Adelina…", tonFamilier)).toBeNull();
  });
});
