import { describe, it, expect } from "vitest";
import { filledValue, firstPhone, telHref, whatsappHref, instagramUrl, tiktokUrl } from "./contactLinks";

describe("filledValue", () => {
  it("vide, espaces ou tiret de remplissage → rien", () => {
    expect(filledValue(undefined)).toBe("");
    expect(filledValue(null)).toBe("");
    expect(filledValue("   ")).toBe("");
    expect(filledValue("—")).toBe("");
    expect(filledValue(" - ")).toBe("");
  });
  it("garde la valeur sans les espaces autour", () => {
    expect(filledValue("  06 12 34 56 78 ")).toBe("06 12 34 56 78");
  });
});

describe("firstPhone", () => {
  it("garde le premier de plusieurs numéros", () => {
    expect(firstPhone("06 12 34 56 78 / 01 23 45 67 89")).toBe("06 12 34 56 78");
    expect(firstPhone("06 12 34 56 78, 01 23 45 67 89")).toBe("06 12 34 56 78");
    expect(firstPhone("06 12 34 56 78 ou 07 11 22 33 44")).toBe("06 12 34 56 78");
  });
  it("un seul numéro reste tel quel", () => {
    expect(firstPhone("+33 6 12 34 56 78")).toBe("+33 6 12 34 56 78");
  });
  it("ne coupe pas un numéro écrit avec des « / » ni une précision sans chiffres", () => {
    expect(firstPhone("06/12/34/56/78")).toBe("06/12/34/56/78");
    expect(firstPhone("06 12 34 56 78 / bureau")).toBe("06 12 34 56 78 / bureau");
  });
  it("coupe sur le bon séparateur quand les numéros ont des « / »", () => {
    expect(firstPhone("06/12/34/56/78 ou 07/11/22/33/44")).toBe("06/12/34/56/78");
    expect(firstPhone("06/12/34/56/78, 07/11/22/33/44")).toBe("06/12/34/56/78");
  });
});

describe("telHref", () => {
  it("numéro français saisi avec espaces ou points", () => {
    expect(telHref("06 12 34 56 78")).toBe("tel:0612345678");
    expect(telHref("06.12.34.56.78")).toBe("tel:0612345678");
  });
  it("indicatif + gardé, (0) retiré", () => {
    expect(telHref("+33 6 12 34 56 78")).toBe("tel:+33612345678");
    expect(telHref("+33 (0)6 12 34 56 78")).toBe("tel:+33612345678");
  });
  it("00 international → +", () => {
    expect(telHref("0032 470 12 34 56")).toBe("tel:+32470123456");
  });
  it("premier numéro seulement", () => {
    expect(telHref("06 12 34 56 78 / 01 23 45 67 89")).toBe("tel:0612345678");
  });
  it("numéro écrit avec des « / »", () => {
    expect(telHref("06/12/34/56/78")).toBe("tel:0612345678");
  });
  it("indicatif lu après nettoyage : parenthèses ou « Tél : » devant", () => {
    expect(telHref("(+33) 6 12 34 56 78")).toBe("tel:+33612345678");
    expect(telHref("Tél : +33 6 12 34 56 78")).toBe("tel:+33612345678");
    expect(telHref("Tel. 0033 6 12 34 56 78")).toBe("tel:+33612345678");
  });
  it("numéro français saisi sans le 0 → 0 remis devant", () => {
    expect(telHref("6 12 34 56 78")).toBe("tel:0612345678");
    expect(telHref("(0)6 12 34 56 78")).toBe("tel:0612345678");
  });
  it("vide ou illisible → null", () => {
    expect(telHref("")).toBeNull();
    expect(telHref("—")).toBeNull();
    expect(telHref("à demander")).toBeNull();
    expect(telHref("12")).toBeNull();
  });
});

describe("whatsappHref", () => {
  it("numéro français à 10 chiffres → +33", () => {
    expect(whatsappHref("06 12 34 56 78")).toBe("https://wa.me/33612345678");
  });
  it("numéro international gardé", () => {
    expect(whatsappHref("+32 470 12 34 56")).toBe("https://wa.me/32470123456");
  });
  it("premier numéro seulement", () => {
    expect(whatsappHref("06 12 34 56 78 / 01 23 45 67 89")).toBe("https://wa.me/33612345678");
  });
  it("mêmes formats que l'appel : « / », parenthèses, sans le 0", () => {
    expect(whatsappHref("06/12/34/56/78")).toBe("https://wa.me/33612345678");
    expect(whatsappHref("(+33) 6 12 34 56 78")).toBe("https://wa.me/33612345678");
    expect(whatsappHref("6 12 34 56 78")).toBe("https://wa.me/33612345678");
  });
  it("vide → null", () => {
    expect(whatsappHref("—")).toBeNull();
    expect(whatsappHref(null)).toBeNull();
  });
});

describe("instagramUrl", () => {
  it("@pseudo, pseudo ou adresse complète", () => {
    expect(instagramUrl("@marque.test")).toBe("https://www.instagram.com/marque.test/");
    expect(instagramUrl("marque_test")).toBe("https://www.instagram.com/marque_test/");
    expect(instagramUrl("https://www.instagram.com/marque.test/?hl=fr")).toBe("https://www.instagram.com/marque.test/");
    expect(instagramUrl("instagram.com/marque.test")).toBe("https://www.instagram.com/marque.test/");
  });
  it("vide ou illisible → null", () => {
    expect(instagramUrl("")).toBeNull();
    expect(instagramUrl("—")).toBeNull();
    expect(instagramUrl("@")).toBeNull();
    expect(instagramUrl("pas de compte!")).toBeNull();
  });
});

describe("tiktokUrl", () => {
  it("@pseudo ou adresse complète", () => {
    expect(tiktokUrl("@createur.test")).toBe("https://www.tiktok.com/@createur.test");
    expect(tiktokUrl("https://www.tiktok.com/@createur.test?lang=fr")).toBe("https://www.tiktok.com/@createur.test");
  });
  it("vide → null", () => {
    expect(tiktokUrl(undefined)).toBeNull();
  });
});
