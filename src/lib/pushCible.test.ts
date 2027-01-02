import { describe, expect, it } from "vitest";
import { urlAgence, urlCreateur } from "../../supabase/functions/_shared/pushCible.ts";
import { creatorDeepLink, parseDeepLink } from "./deepLink";

const CREATEUR = "0b6f2c1e-4d3a-4c8e-9a51-2f7e8d9c0a1b";
const OBJET = "7c1d9e20-5b4f-4e2a-8f63-1a2b3c4d5e6f";
const agence = (c: Parameters<typeof urlAgence>[0]) => parseDeepLink(urlAgence(c, CREATEUR));
const createur = (c: Parameters<typeof urlCreateur>[0]) => parseDeepLink(urlCreateur(c));

describe("notification de l'agence : pile sur l'objet annoncé", () => {
  it.each([
    ["tache", "todo"], ["idee", "ideas"], ["brief-maj", "briefs"], ["evenement", "planning"], ["facture", "documents"],
    ["contenu", "documents"], ["stats", "documents"], ["gift", "gifting"], ["contact", "contacts"], ["mail", "mails"],
  ])("%s ouvre %s sur l'objet", (kind, view) => {
    expect(agence({ kind, item: OBJET })).toEqual({ open: "view", view, item: OBJET });
  });

  it("post publié ou stats à 7 jours : la collab", () => {
    expect(agence({ kind: "contenu", page: "collabs", cible: OBJET })).toEqual({ open: "view", view: "collabs", item: OBJET });
    expect(agence({ kind: "nouvelle", page: "gifting", cible: OBJET })).toEqual({ open: "view", view: "gifting", item: OBJET });
  });

  it("sans objet : la fiche du créateur pour un cadeau, un contact, un mail ou une nouvelle", () => {
    for (const kind of ["gift", "contact", "mail", "nouvelle", "contenu", "stats"]) expect(urlAgence({ kind }, CREATEUR)).toBe(creatorDeepLink(CREATEUR));
    expect(urlAgence({ kind: "nouvelle" }, null)).toBe("/");
  });

  it("une page qui n'est pas dans la liste est ignorée", () => {
    expect(agence({ kind: "tache", item: OBJET, page: "acces", cible: "x" })).toEqual({ open: "view", view: "todo", item: OBJET });
  });
});

describe("notification d'un créateur : pile sur l'objet annoncé", () => {
  it.each([
    ["task", "todo"], ["idea", "ideas"], ["brief", "missions"], ["event", "planning"], ["document", "documents"],
    ["gift", "gifting"], ["payout", "gains"], ["brand-paid", "gains"],
  ])("%s ouvre %s sur l'objet", (kind, tab) => {
    expect(createur({ kind, item: OBJET })).toEqual({ open: "cs-tab", tab, item: OBJET });
  });

  it("mail : l'échange", () => {
    expect(createur({ kind: "mail", item: "18f2a9c0d1e2f3a4" })).toEqual({ open: "cs-mails", thread: "18f2a9c0d1e2f3a4" });
    expect(createur({ kind: "mail" })).toEqual({ open: "cs-mails" });
  });

  it("un mot de l'agence : l'accueil, ou le rendez-vous dont il parle", () => {
    expect(createur({ kind: "message" })).toEqual({ open: "cs-tab", tab: "accueil" });
    expect(createur({ kind: "message", item: "nouvelles" })).toEqual({ open: "cs-tab", tab: "accueil", item: "nouvelles" });
    expect(createur({ kind: "message", page: "planning", cible: OBJET })).toEqual({ open: "cs-tab", tab: "planning", item: OBJET });
  });
});
