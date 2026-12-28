import { describe, expect, it } from "vitest";
import { adresseMorte, categorieApns, chargeApns, collapseId, lireAdresseApns } from "../../supabase/functions/_shared/apnsPayload.ts";
import { makePayload } from "../../supabase/functions/_shared/pushPayload.ts";
import { adresseApns } from "./pushNatif";

const JETON = "ab".repeat(32);

describe("notifications Apple", () => {
  it("l'adresse écrite par l'app est relue par le serveur, jamais celle d'un navigateur", () => {
    expect(lireAdresseApns(adresseApns("prod", JETON))).toEqual({ hote: "api.push.apple.com", jeton: JETON });
    expect(lireAdresseApns(adresseApns("test", JETON))?.hote).toBe("api.sandbox.push.apple.com");
    expect(lireAdresseApns("https://web.push.apple.com/abc")).toBeNull();
    expect(lireAdresseApns("apns:prod:../../x")).toBeNull();
  });
  it("un mail : expéditeur, objet, extrait, et ses boutons", () => {
    const c = chargeApns(makePayload({ kind: "mail", title: "Maison Alba", body: "Collab de février\nBonjour, voici le brief", url: "/?open=mails&thread=t1&box=talent", tag: "mail:t1", threadId: "t1" }));
    expect(c).toMatchObject({ aps: { alert: { title: "Maison Alba", subtitle: "Collab de février", body: "Bonjour, voici le brief" }, category: "TTP_MAIL", "thread-id": "t1" }, url: "/?open=mails&thread=t1&box=talent", tag: "mail:t1" });
  });
  it("boutons selon l'objet, aucun quand il manque", () => {
    expect(categorieApns({ kind: "team", url: "/?open=view&view=todo&item=1", tag: "ttp-tache-1" })).toBe("TTP_TACHE");
    expect(categorieApns({ kind: "creator-activity", url: "/?open=view&view=documents&item=1", tag: "ttp-creator-Inès-contenu" })).toBe("TTP_CONTENU");
    expect(categorieApns({ kind: "creator-mail", url: "/?open=cs-mails&thread=t1", tag: "mail:t1" })).toBeNull();
    expect(categorieApns({ kind: "digest", url: "/", tag: "x" })).toBeNull();
  });
  it("identifiant de remplacement : 64 octets au plus, accents compris", () => {
    expect(new TextEncoder().encode(collapseId("é".repeat(80))).length).toBeLessThanOrEqual(64);
  });
  it("adresse retirée seulement quand Apple dit que l'app n'est plus là", () => {
    expect(adresseMorte(410, "Unregistered")).toBe(true);
    expect(adresseMorte(400, "BadDeviceToken")).toBe(true);
    expect(adresseMorte(403, "InvalidProviderToken")).toBe(false);
  });
});
