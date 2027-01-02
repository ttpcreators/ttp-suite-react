import { describe, expect, it } from "vitest";
import { absoluteDeepLink, buildDeepLink, collabDeepLink, creatorDeepLink, creatorIdOf, lienNotif, parseDeepLink, stripDeepLink } from "./deepLink";

// Identifiants fictifs (forme uuid de creators.id et collabs.id).
const CREATOR_ID = "0b6f2c1e-4d3a-4c8e-9a51-2f7e8d9c0a1b";
const COLLAB_ID = "7c1d9e20-5b4f-4e2a-8f63-1a2b3c4d5e6f";

describe("lien de collab", () => {
  it("garde exactement la forme déjà écrite dans les demandes à Alfred", () => {
    expect(collabDeepLink(COLLAB_ID)).toBe(`/?open=view&view=collabs&item=${COLLAB_ID}`);
  });
});

describe("lien de fiche créateur", () => {
  it("porte l'identifiant, jamais le nom", () => {
    expect(creatorDeepLink(CREATOR_ID)).toBe(`/?open=view&view=roster&item=${CREATOR_ID}`);
  });

  it("se relit en lien « view » sur le Roster (une ancienne version de l'app ouvre le Roster)", () => {
    expect(parseDeepLink(creatorDeepLink(CREATOR_ID))).toEqual({ open: "view", view: "roster", item: CREATOR_ID });
  });

  it("creatorIdOf : seulement un uuid sur le Roster", () => {
    expect(creatorIdOf(parseDeepLink(creatorDeepLink(CREATOR_ID)))).toBe(CREATOR_ID);
    expect(creatorIdOf(parseDeepLink(`/?open=view&view=roster&item=${CREATOR_ID.toUpperCase()}`))).toBe(CREATOR_ID.toUpperCase());
    expect(creatorIdOf(parseDeepLink("/?open=view&view=roster"))).toBe(null);
    expect(creatorIdOf(parseDeepLink("/?open=view&view=roster&item=Lena_Exemple"))).toBe(null);
    expect(creatorIdOf(parseDeepLink(collabDeepLink(COLLAB_ID)))).toBe(null);
    expect(creatorIdOf(parseDeepLink(`/?open=cs-tab&tab=roster&item=${CREATOR_ID}`))).toBe(null);
    expect(creatorIdOf(null)).toBe(null);
  });

  it("un nom avec espaces ou accents ne passe pas dans un lien", () => {
    expect(parseDeepLink("/?open=view&view=roster&item=L%C3%A9na%20Exemple")).toEqual({ open: "view", view: "roster" });
  });

  it("adresse complète à partager", () => {
    expect(absoluteDeepLink(creatorDeepLink(CREATOR_ID), "https://app.exemple.test")).toBe(
      `https://app.exemple.test/?open=view&view=roster&item=${CREATOR_ID}`,
    );
  });
});

describe("lien vers « Trouver des contacts » (marque proposée par Alfred)", () => {
  it("la marque est lue sur la page Contacts seulement, sans caractère bizarre", () => {
    expect(parseDeepLink("/?open=view&view=contacts&chercher=Opale%20Air")).toEqual({ open: "view", view: "contacts", chercher: "Opale Air" });
    expect(parseDeepLink("/?open=view&view=contacts&chercher=L%27Or%C3%A9al%20%26%20Co")).toEqual({ open: "view", view: "contacts", chercher: "L'Oréal & Co" });
    expect(parseDeepLink("/?open=view&view=todo&chercher=Nova")).toEqual({ open: "view", view: "todo" });
    expect(parseDeepLink("/?open=view&view=contacts&chercher=%3Cscript%3E")).toEqual({ open: "view", view: "contacts" });
  });
});


describe("lien « Confirmer l'envoi » d'Alfred (18 décembre 2026)", () => {
  it("ouvre la page Agents sur la proposition", () => {
    expect(parseDeepLink("https://app.ttpcreators.pro/?open=view&view=agent&item=9fd97c19-6975-48bf-be33-c9068ad69e32")).toEqual({ open: "view", view: "agent", item: "9fd97c19-6975-48bf-be33-c9068ad69e32" });
  });
});

describe("notification sans objet précis, et conversation Instagram (29 décembre 2026)", () => {
  it("« / » mène à l'accueil, une vraie adresse ne change pas", () => {
    expect(parseDeepLink(lienNotif("/"))).toEqual({ open: "accueil" });
    expect(lienNotif(collabDeepLink(COLLAB_ID))).toBe(collabDeepLink(COLLAB_ID));
    expect(stripDeepLink("https://app.exemple.test/?open=accueil")).toBe("/");
  });

  it("une conversation Instagram (identifiant long, fini par « = ») passe dans un lien", () => {
    const conv = `aWdf${"Zm9vYmFy".repeat(20)}==`;
    expect(parseDeepLink(buildDeepLink({ open: "view", view: "messages", item: conv }))).toEqual({ open: "view", view: "messages", item: conv });
    expect(parseDeepLink("/?open=view&view=messages&item=a%20b")).toEqual({ open: "view", view: "messages" });
  });
});
