import { describe, expect, it } from "vitest";
import {
  aPrevenir, cibleCollab, cibleLundi, cibleProspect, commentaireDe, filDe, jourMois, lireCommentaires, mentionsAPrevenir, mentionsDe,
  morceaux, pageDeCible, resume, tacheMention, texteFil, texteMention,
} from "./commentaires.ts";

const NOW = Date.parse("2026-12-14T10:00:00Z");

describe("mentions", () => {
  it("trouve @Marc et @Gianni, une fois chacun, majuscules indifférentes", () => {
    expect(mentionsDe("@Gianni tu peux regarder ? cc @marc")).toEqual(["gianni", "marc"]);
    expect(mentionsDe("@Gianni, @GIANNI et encore @gianni.")).toEqual(["gianni"]);
    expect(mentionsDe("(@Marc) d'accord")).toEqual(["marc"]);
  });
  it("une adresse mail ou un autre prénom n'est pas une mention", () => {
    expect(mentionsDe("écris à contact@marc.example")).toEqual([]);
    expect(mentionsDe("@Marcel et @Giannis")).toEqual([]);
    expect(mentionsDe("Marc et Gianni sans arobase")).toEqual([]);
  });
  it("découpe le texte en mettant les mentions à part", () => {
    expect(morceaux("Salut @Gianni !")).toEqual([
      { t: "Salut ", mention: false },
      { t: "@Gianni", mention: true },
      { t: " !", mention: false },
    ]);
    expect(morceaux("@Marc")).toEqual([{ t: "@Marc", mention: true }]);
    expect(morceaux("rien")).toEqual([{ t: "rien", mention: false }]);
  });
});

describe("commentaires", () => {
  it("nettoie le texte, garde les mentions, la cible et l'auteur", () => {
    const c = commentaireDe("  Budget validé, @Gianni relance lundi \r\n ", cibleProspect("p1"), "2026-12-14T09:00:00Z", { nom: "Marc", uid: "u-marc" }, "Marque A");
    expect(c).toEqual({
      cible: "prospect:p1",
      texte: "Budget validé, @Gianni relance lundi",
      at: "2026-12-14T09:00:00Z",
      par: "Marc",
      parUid: "u-marc",
      titre: "Marque A",
      mentions: ["gianni"],
    });
    expect(commentaireDe("   ", cibleCollab("c1"), "2026-12-14T09:00:00Z")).toBeNull();
    expect(commentaireDe("x".repeat(3000), cibleCollab("c1"), "2026-12-14T09:00:00Z")?.texte.length).toBe(2000);
    expect(commentaireDe("ok", cibleCollab("c1"), "2026-12-14T09:00:00Z")?.par).toBe("L'équipe");
  });

  it("lit le blob sans confiance et rend le fil d'une cible dans l'ordre", () => {
    const raw = {
      b: { cible: "prospect:p1", texte: "Deuxième", at: "2026-12-14T09:00:00Z", par: "Gianni", mentions: ["marc", "inconnu"] },
      a: { cible: "prospect:p1", texte: "Premier", at: "2026-12-13T09:00:00Z", par: "Marc" },
      c: { cible: "collab:c1", texte: "Ailleurs", at: "2026-12-13T08:00:00Z", par: "Marc" },
      d: { cible: "prospect:p1", texte: "   ", at: "2026-12-13T08:00:00Z" },
      e: { cible: "prospect:p1", texte: "Sans date", at: "pas une date" },
      f: "pas un objet",
    };
    expect(lireCommentaires(raw)).toHaveLength(3);
    const fil = filDe(raw, "prospect:p1");
    expect(fil.map((x) => x.id)).toEqual(["a", "b"]);
    expect(fil[1].mentions).toEqual(["marc"]);
    expect(filDe(null, "prospect:p1")).toEqual([]);
    expect(filDe([], "prospect:p1")).toEqual([]);
  });

  it("prévient les personnes mentionnées, jamais l'auteur", () => {
    expect(aPrevenir({ mentions: ["gianni", "marc"] }, "marc")).toEqual(["gianni"]);
    expect(aPrevenir({ mentions: ["marc"] }, "marc")).toEqual([]);
    expect(aPrevenir({}, null)).toEqual([]);
  });

  it("écrit la tâche d'une mention au nom de la personne", () => {
    const c = commentaireDe("@Gianni tu relances la marque ?", cibleProspect("p1"), "2026-12-14T09:00:00Z", { nom: "Marc" }, "Marque A");
    expect(c && tacheMention(c, "gianni")).toEqual({
      text: "Gianni : répondre à Marc (Marque A)",
      descr: "Marc : « @Gianni tu relances la marque ? »",
    });
  });

  it("la cloche : mes mentions des 7 derniers jours, pas les miennes", () => {
    const raw = {
      m1: { cible: "prospect:p1", texte: "@Gianni regarde", at: "2026-12-13T09:00:00Z", par: "Marc", parUid: "u-marc", titre: "Marque A", mentions: ["gianni"] },
      m2: { cible: "collab:c1", texte: "@Gianni ancien", at: "2026-12-01T09:00:00Z", par: "Marc", parUid: "u-marc", mentions: ["gianni"] },
      m3: { cible: "collab:c1", texte: "@Gianni je me note", at: "2026-12-14T08:00:00Z", par: "Gianni", parUid: "u-gianni", mentions: ["gianni"] },
      m4: { cible: "lundi:2026-12-14", texte: "@Marc à voir", at: "2026-12-14T07:00:00Z", par: "Gianni", parUid: "u-gianni", mentions: ["marc"] },
    };
    expect(mentionsAPrevenir(raw, { uid: "u-gianni", porteur: "gianni" }, NOW).map((c) => c.id)).toEqual(["m1"]);
    expect(mentionsAPrevenir(raw, { uid: "u-marc", porteur: "marc" }, NOW).map((c) => c.id)).toEqual(["m4"]);
    expect(mentionsAPrevenir(raw, { uid: "u-x", porteur: null }, NOW)).toEqual([]);
    const m1 = mentionsAPrevenir(raw, { uid: "u-gianni", porteur: "gianni" }, NOW)[0];
    expect(texteMention(m1)).toEqual({ title: "Marc te mentionne : Marque A", description: "@Gianni regarde" });
  });

  it("pages, résumé, date et texte pour Alfred", () => {
    expect(pageDeCible(cibleProspect("p1"))).toBe("prospection");
    expect(pageDeCible(cibleCollab("c1"))).toBe("collabs");
    expect(pageDeCible(cibleLundi("2026-12-14"))).toBe("objectifs");
    expect(pageDeCible("autre:1")).toBeUndefined();
    expect(resume("un  deux\ntrois", 50)).toBe("un deux trois");
    expect(resume("abcdefghij", 5)).toBe("abcd…");
    expect(jourMois("2026-12-13T23:30:00Z")).toBe("14/12");
    expect(jourMois("pas une date")).toBe("");
    const fil = filDe({ a: { cible: "lundi:2026-12-14", texte: "Parler des tarifs", at: "2026-12-12T10:00:00Z", par: "Gianni" } }, "lundi:2026-12-14");
    expect(texteFil(fil)).toBe("- Gianni (12/12) : Parler des tarifs");
  });
});
