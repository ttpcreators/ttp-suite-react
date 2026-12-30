import { describe, expect, it } from "vitest";
import { etatAppIphone, gesteRelais, recuesDansApp, surIphone, uaAppIphone, type AppIphone } from "./ancienneIcone";
import { appareilDe } from "./appareilsCreateurs";
import { etapesDepart } from "./creatorDemarrage";
import { aRemontrer, etapeNotif, feuilleNotif } from "./notifIncitation";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
const IPAD = "Mozilla/5.0 (iPad; CPU OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";

describe("l'app iPhone du compte", () => {
  it("absente, inscrite, ou inscrite avec ses notifications affichées", () => {
    expect(etatAppIphone([])).toBe("absente");
    expect(etatAppIphone([{ ua: uaAppIphone(false) }])).toBe("inscrite");
    expect(etatAppIphone([{ ua: uaAppIphone(false) }, { ua: uaAppIphone(true) }])).toBe("affiche");
  });

  it("la version 1.0 écrit le nom seul : on ne sait pas si elle affiche, donc « inscrite »", () => {
    expect(etatAppIphone([{ ua: "TTP Suite iPhone" }])).toBe("inscrite");
    expect(etatAppIphone([{ ua: null }])).toBe("inscrite");
  });

  it("reste un « iPhone » dans la liste des appareils de l'agence", () => {
    expect(appareilDe(uaAppIphone(true))).toBe("iPhone");
    expect(appareilDe(uaAppIphone(false))).toBe("iPhone");
  });

  it("l'iPad garde sa version web", () => {
    expect(surIphone(IPHONE)).toBe(true);
    expect(surIphone(IPAD)).toBe(false);
  });
});

describe("ce que fait l'ancienne icône de ses notifications", () => {
  const geste = (app: AppIphone | null, relais: boolean, abonnee: boolean) => gesteRelais({ app, relais, abonnee });

  it("se tait seulement si l'app les affiche vraiment", () => {
    expect(geste("affiche", false, true)).toBe("taire");
    expect(geste("inscrite", false, true)).toBeNull();
    expect(geste("affiche", true, false)).toBeNull();
  });

  it("reprend si l'app n'y est plus, sinon plus rien n'arriverait", () => {
    expect(geste("absente", true, false)).toBe("reprendre");
    expect(geste("absente", false, false)).toBeNull();
    expect(geste("absente", false, true)).toBeNull();
  });

  it("ne touche à rien quand la lecture a échoué", () => {
    for (const relais of [true, false]) for (const abonnee of [true, false]) expect(geste(null, relais, abonnee)).toBeNull();
  });
});

describe("reçues dans l'app : le site n'en parle plus", () => {
  it("dès que le compte a l'app ; sans réseau, on garde le dernier état connu", () => {
    expect(recuesDansApp("inscrite", false)).toBe(true);
    expect(recuesDansApp("affiche", true)).toBe(true);
    expect(recuesDansApp("absente", true)).toBe(false);
    expect(recuesDansApp(null, true)).toBe(true);
    expect(recuesDansApp(null, false)).toBe(false);
  });

  it("ni carte ni fenêtre pour les activer en double", () => {
    const etape = etapeNotif({ etat: "dans-app", apercu: false, plusTardJusqua: null });
    expect(etape).toBeNull();
    expect(feuilleNotif(etape, null)).toBe(false);
  });

  it("« Pour bien démarrer » compte l'étape comme faite", () => {
    const etapes = etapesDepart({ fiche: {}, ig: { ouvert: false, lie: false, essais: [] }, push: "dans-app", pushCoupees: false, mediakitEnLigne: false });
    expect(etapes.find((e) => e.id === "notifications")?.etat).toBe("fait");
  });

  it("l'explication s'ouvre à la première visite, puis tous les 3 jours", () => {
    const now = 1_800_000_000_000;
    const jour = 86_400_000;
    expect(aRemontrer(null, now)).toBe(true);
    expect(aRemontrer(String(now - 2 * jour), now)).toBe(false);
    expect(aRemontrer(String(now - 3 * jour), now)).toBe(true);
    expect(aRemontrer("abîmé", now)).toBe(true);
  });
});
