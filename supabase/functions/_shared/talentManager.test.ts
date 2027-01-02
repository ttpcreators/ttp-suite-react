import { describe, expect, it } from "vitest";
import { presenteEnAgence, PRESENTATION_AGENCE, refusAgence } from "./talentManager.ts";
import { refusMessage } from "./ticsIA.ts";
import { DEFAULT_MAIL_MODELS } from "./mailModels.ts";
import { INVITATION_RDV, INVITATION_RDV_EN } from "./rdv.ts";
import { DEFAULT_TEMPLATES } from "../../../src/lib/mailTemplates.ts";
import { collabCaption, signatureCaption } from "../../../src/lib/igPlanner.ts";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { PRESENTATION_AGENCE as listeAlfred, presenteEnAgence as vuParAlfred, tonAReprendre } from "../../../agents/alfred/texte.mjs";

const EN_AGENCE = [
  "Marc, de TTP Creators, une agence de créateurs sport à Lyon.",
  "TTP Creators est une agence qui gère en direct des créateurs.",
  "Léa est accompagnée par TTP Creators, l’agence qui gère ses collaborations.",
  "Ses partenariats passent par notre agence.",
  "TTP Creators, c'est mon agence lyonnaise.",
  "Moi c'est Marc, j'ai une agence à Lyon.",
  "J'ai monté une petite agence avec Sami.",
  "Nous sommes une agence spécialisée dans le sport.",
  "L'agence TTP s'occupe de tout.",
  "TTP Creators is a French agency that manages sport creators.",
  "Happy to present our agency in a call.",
  "We're a small talent agency based in Lyon.",
  "J'ai une agence qui accompagne des créateurs sport.",
  "« Hello Léa, notre agence te propose un call jeudi »",
];
const PERMIS = [
  "Je suis Marc, talent manager chez TTP Creators, et j'accompagne Léa.",
  "Vous êtes une agence ou une marque ?",
  "Votre agence s'occupe de Nova, c'est bien ça ?",
  "L'agence Kora m'a donné votre contact.",
  "J'ai une agence qui cherche trois profils running, ça te dit ?",
  "On est une petite structure de talent management, à deux.",
  "TTP Creators n'est pas une agence.",
  "Un échange entre TTP Creators et votre agence jeudi ?",
  "Mes autres créateurs : https://ttpcreators.pro/mediakit/agence/",
  "Pour le contrat : TTP CREATORS BY TTP AGENCY, entrepreneur individuel.",
  "Tu bosses déjà avec une agence ?",
  "Your agency asked for three profiles.",
  "J'ai une agence partenaire qui cherche des profils running.",
  "J'ai une agence, Kora, qui cherche trois profils pour mars.",
  "Je passe à mon agence immobilière et je te rappelle.",
  "Our agency contact at Kora asked for three profiles.",
  "Vous m'écriviez « notre agence gère aussi Nova » : c'est toujours le cas ?",
];

describe("TTP présenté en talent manager, jamais en agence", () => {
  it("arrête ce qui présente TTP comme une agence", () => {
    for (const t of EN_AGENCE) expect(presenteEnAgence(t), t).not.toBeNull();
  });
  it("laisse l'agence de quelqu'un d'autre, les liens et le nom commercial déclaré", () => {
    for (const t of PERMIS) expect(presenteEnAgence(t), t).toBeNull();
  });
  it("même liste et même avis sur l'iMac, pour les WhatsApp", () => {
    expect(PRESENTATION_AGENCE).toEqual(listeAlfred);
    for (const t of [...EN_AGENCE, ...PERMIS]) expect(vuParAlfred(t), t).toBe(presenteEnAgence(t));
    expect(tonAReprendre("Hello Léa, notre agence te propose un call jeudi ?")).toContain("talent manager");
  });
  it("le refus donne la phrase à la place, en mail comme en message", () => {
    expect(refusAgence(EN_AGENCE[3])).toMatch(/^Brouillon non créé : .*« notre agence »\).*talent manager chez TTP Creators/);
    expect(refusMessage(EN_AGENCE[5], () => null)).toMatch(/^Proposition non déposée : ça présente TTP comme une agence/);
    expect(refusMessage(PERMIS[0], () => null)).toBeNull();
  });
  it("les textes de l'app suivent la même règle : modèles de mails, invitation à une visio, légendes Instagram", () => {
    const textes = [
      ...DEFAULT_MAIL_MODELS.map((m) => m.body), ...DEFAULT_TEMPLATES.map((m) => `${m.subject}\n${m.body}`),
      ...Object.values(INVITATION_RDV), ...Object.values(INVITATION_RDV_EN),
      signatureCaption("Léa Modèle", "lea.exemple"), collabCaption("Léa Modèle", "lea.exemple", "Nova", "nova"),
    ];
    // L'adresse du media kit de tous les créateurs garde son ancien nom : un lien n'est pas une présentation.
    for (const t of textes) expect(t.replace(/\S*ttpcreators\.pro\S*/g, " "), t).not.toMatch(/(^|[^\p{L}])(agences?|agency|agencies|roster)(?=$|[^\p{L}])/iu);
  });
});
