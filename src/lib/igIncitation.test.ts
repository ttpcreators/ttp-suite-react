import { describe, expect, it } from "vitest";
import { EN } from "./i18n/en";
import {
  CLE_PLUS_TARD_IG,
  AIDE_PAGE_FB,
  ETAPES_IG,
  TITRE_AIDE_PAGE_FB,
  etatIgRoster,
  finPlusTard,
  lirePlusTard,
  messageRelanceIg,
  montrerIncitationIg,
  PLUS_TARD_MS,
  prenomRelance,
} from "./igIncitation";

const now = Date.parse("2026-11-29T10:00:00Z");
const JOUR = 86_400_000;
const iso = (decalage: number) => new Date(now + decalage).toISOString();

/** Créateur jamais connecté, tout chargé, bouton ouvert : la carte s'affiche. */
const base = {
  active: true,
  apercu: false,
  ficheChargee: true,
  link: null,
  essais: [],
  echecRecent: false,
  plusTardJusqua: null,
} satisfies Parameters<typeof montrerIncitationIg>[0];

describe("carte « Connecte ton Instagram » de l'espace créateur", () => {
  it("s'affiche pour un créateur qui n'a jamais connecté son Instagram", () => {
    expect(montrerIncitationIg(base, now)).toBe(true);
  });

  it("ne s'affiche pas tant que la fiche ou les essais ne sont pas lus (pas de clignotement)", () => {
    expect(montrerIncitationIg({ ...base, ficheChargee: false }, now)).toBe(false);
    expect(montrerIncitationIg({ ...base, essais: null }, now)).toBe(false);
  });

  it("suit l'interrupteur du bouton et reste cachée dans l'aperçu de l'agence", () => {
    expect(montrerIncitationIg({ ...base, active: false }, now)).toBe(false);
    expect(montrerIncitationIg({ ...base, apercu: true }, now)).toBe(false);
  });

  it("ne s'affiche pas avec une connexion, active ou à reconnecter", () => {
    expect(montrerIncitationIg({ ...base, link: { username: "compte_test", at: iso(-JOUR), expires: iso(30 * JOUR) } }, now)).toBe(false);
    expect(montrerIncitationIg({ ...base, link: { username: "compte_test", at: iso(-90 * JOUR), expires: iso(-JOUR) } }, now)).toBe(false);
  });

  it("ne relance pas un créateur déjà connecté une fois, puis déconnecté", () => {
    const essais = [{ at: iso(-2 * JOUR), ok: true }];
    expect(montrerIncitationIg({ ...base, essais }, now)).toBe(false);
  });

  it("laisse la place au bandeau des échecs, prioritaire", () => {
    expect(montrerIncitationIg({ ...base, essais: [{ at: iso(-JOUR), ok: false, raison: "refus" }], echecRecent: true }, now)).toBe(false);
  });

  it("revient après un ancien échec que le créateur peut régler (refus, compte perso, délai)", () => {
    for (const raison of ["refus", "pas_pro", "expire"]) {
      expect(montrerIncitationIg({ ...base, essais: [{ at: iso(-10 * JOUR), ok: false, raison }] }, now)).toBe(true);
    }
  });

  it("se tait quand l'agence ou Meta doit agir d'abord", () => {
    for (const raison of ["pas_autorise", "agence"]) {
      expect(montrerIncitationIg({ ...base, essais: [{ at: iso(-10 * JOUR), ok: false, raison }] }, now)).toBe(false);
    }
  });

  it("« Plus tard » la masque 7 jours, puis elle revient", () => {
    const fin = finPlusTard(now);
    expect(fin - now).toBe(PLUS_TARD_MS);
    expect(PLUS_TARD_MS).toBe(7 * JOUR);
    expect(montrerIncitationIg({ ...base, plusTardJusqua: lirePlusTard(String(fin), now) }, now)).toBe(false);
    const plusTard = now + 6 * JOUR;
    expect(montrerIncitationIg({ ...base, plusTardJusqua: lirePlusTard(String(fin), plusTard) }, plusTard)).toBe(false);
    const apres = now + 7 * JOUR + 1;
    expect(montrerIncitationIg({ ...base, plusTardJusqua: lirePlusTard(String(fin), apres) }, apres)).toBe(true);
  });

  it("lit prudemment la valeur gardée : absente, illisible ou trop lointaine = pas de masquage", () => {
    expect(CLE_PLUS_TARD_IG.startsWith("ttp:")).toBe(true);
    expect(lirePlusTard(null, now)).toBeNull();
    expect(lirePlusTard("", now)).toBeNull();
    expect(lirePlusTard("abc", now)).toBeNull();
    expect(lirePlusTard(String(now - 1), now)).toBeNull();
    expect(lirePlusTard(String(now + 30 * JOUR), now)).toBeNull();
    expect(lirePlusTard(String(now + JOUR), now)).toBe(now + JOUR);
  });

  it("chaque étape de la carte est traduite en anglais", () => {
    expect(ETAPES_IG).toHaveLength(3);
    for (const e of ETAPES_IG) expect(EN[e], e).toBeTruthy();
    expect(EN[TITRE_AIDE_PAGE_FB]).toBeTruthy();
    expect(EN[AIDE_PAGE_FB]).toBeTruthy();
  });
});

describe("état Instagram dans le Roster", () => {
  it("à connecter sans lien, à reconnecter si expiré, connecté sinon", () => {
    expect(etatIgRoster(null, now)).toBe("a_connecter");
    expect(etatIgRoster({}, now)).toBe("a_connecter");
    expect(etatIgRoster({ link: null }, now)).toBe("a_connecter");
    expect(etatIgRoster({ link: { expires: iso(-JOUR) } }, now)).toBe("a_reconnecter");
    expect(etatIgRoster({ link: { expires: iso(30 * JOUR) }, insightsWhy: "jeton" }, now)).toBe("a_reconnecter");
    expect(etatIgRoster({ link: { expires: iso(30 * JOUR) } }, now)).toBe("connecte");
    expect(etatIgRoster({ link: { expires: iso(3 * JOUR) } }, now)).toBe("connecte");
    expect(etatIgRoster({ link: { expires: null } }, now)).toBe("connecte");
  });
});

describe("message de relance WhatsApp", () => {
  const url = "https://exemple.test/ig-callback?lien=abc.def";

  it("prénom, ce qu'il y gagne, les 3 étapes et le lien, en français", () => {
    const m = messageRelanceIg({ nom: "ZOÉ TEST", url });
    expect(m.startsWith("Hello Zoé ! Connecte ton Instagram à TTP")).toBe(true);
    expect(m).toContain("tes stats arrivent toutes seules");
    expect(m).toContain("ton media kit reste à jour");
    expect(m).toContain("ton rapport du mois");
    expect(m).toContain("1. Ton compte Instagram doit être professionnel (Créateur) et relié à une page Facebook");
    expect(m).toContain("2. Ouvre le lien ci-dessous");
    expect(m).toContain("3. Connecte-toi avec Facebook, choisis cette page et accepte tout");
    expect(m).not.toContain("Choisis « Instagram »");
    expect(m.split("\n")).toContain(url); // le lien seul sur sa ligne (aperçu WhatsApp)
    expect(m).toContain("(lien valable 7 jours)");
  });

  it("en anglais pour un créateur dont l'espace est en anglais", () => {
    const m = messageRelanceIg({ nom: "zoé test", url, lang: "en" });
    expect(m.startsWith("Hi Zoé! Connect your Instagram to TTP")).toBe(true);
    expect(m.split("\n")).toContain(url);
    expect(m).toContain("3. Log in with Facebook, choose that Page and accept everything");
    expect(m).toContain("(link valid for 7 days)");
  });

  it("sans nom : pas de prénom vide ni d'espace en trop", () => {
    expect(messageRelanceIg({ nom: "  ", url }).startsWith("Hello ! ")).toBe(true);
    expect(messageRelanceIg({ nom: null, url, lang: "en" }).startsWith("Hi! ")).toBe(true);
  });

  it("court, sans tiret long ni demi-tiret", () => {
    const m = messageRelanceIg({ nom: "Zoé Test", url });
    expect(m.length).toBeLessThan(500);
    expect(m).not.toMatch(/[—–]/);
  });

  it("prénom : premier mot, première lettre en majuscule", () => {
    expect(prenomRelance("LÉNA TEST")).toBe("Léna");
    expect(prenomRelance("  noa  ")).toBe("Noa");
    expect(prenomRelance(undefined)).toBe("");
  });

  it("prénom composé : majuscule après le tiret, comme dans l'espace créateur", () => {
    expect(prenomRelance("MARIE-LOU TEST")).toBe("Marie-Lou");
    expect(prenomRelance("Jean-Marc Dupont")).toBe("Jean-Marc");
    expect(prenomRelance("ÉLISE TEST")).toBe("Élise");
    expect(messageRelanceIg({ nom: "MARIE-LOU TEST", url: "https://exemple.test/l" })).toMatch(/^Hello Marie-Lou !/);
  });
});

describe("messages de connexion Instagram traduits", () => {
  it("chaque raison d'échec (titre et texte) a sa traduction anglaise", async () => {
    const { MESSAGES_RAISON } = await import("../../supabase/functions/_shared/igConnexion.ts");
    for (const m of Object.values(MESSAGES_RAISON)) {
      expect(EN[m.titre], m.titre).toBeTruthy();
      expect(EN[m.texte], m.texte).toBeTruthy();
    }
  });
});
