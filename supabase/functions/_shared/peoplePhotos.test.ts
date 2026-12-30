import { describe, expect, it } from "vitest";
import { OTHER_CONTACTS_URL, photoMapFrom, requestedEmails } from "./peoplePhotos.ts";

describe("photos Google des correspondants", () => {
  it("demande aussi les photos de profil, pas seulement le carnet", () => {
    const q = new URL(OTHER_CONTACTS_URL).searchParams;
    expect(q.getAll("sources")).toEqual(["READ_SOURCE_TYPE_CONTACT", "READ_SOURCE_TYPE_PROFILE"]);
    expect(q.get("readMask")).toBe("emailAddresses,photos");
  });
  it("prend la photo du profil quand le carnet n'a que l'initiale", () => {
    const m = photoMapFrom([{ emailAddresses: [{ value: "lea@exemple.fr" }], photos: [
      { url: "https://lh3.googleusercontent.com/a/lettre=s100", default: true },
      { url: "https://lh3.googleusercontent.com/a/profil=s100" },
    ] }]);
    expect(m.get("lea@exemple.fr")).toBe("https://lh3.googleusercontent.com/a/profil=s96");
  });
  it("garde les vraies photos, pas l'avatar par défaut", () => {
    const m = photoMapFrom([
      { emailAddresses: [{ value: "Anna@Nike.com" }], photos: [{ url: "https://lh3.googleusercontent.com/a/x=s100", default: false }] },
      { emailAddresses: [{ value: "bob@gmail.com" }], photos: [{ url: "https://lh3.googleusercontent.com/a/def=s100", default: true }] },
      { emailAddresses: [{ value: "c@d.fr" }, { value: "c2@d.fr" }], photos: [{ url: "https://lh3.googleusercontent.com/c" }] },
    ]);
    expect(m.get("anna@nike.com")).toBe("https://lh3.googleusercontent.com/a/x=s96");
    expect(m.has("bob@gmail.com")).toBe(false);
    expect(m.get("c2@d.fr")).toBe("https://lh3.googleusercontent.com/c");
  });
  it("adresses demandées propres", () => {
    expect(requestedEmails(["A@B.co", "a@b.co", "pas une adresse", 3])).toEqual(["a@b.co"]);
    expect(requestedEmails("x")).toEqual([]);
  });
});
