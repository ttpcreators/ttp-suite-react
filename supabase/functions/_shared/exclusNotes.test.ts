import { describe, expect, it } from "vitest";
import { exclusDansNotes } from "./exclusNotes.ts";
import type { Exclusivite } from "./exclusivites.ts";

const note = (texte: string, marque?: string, createur = "Zoé Martin") => ({ createur, ou: "sa mémoire", texte, marque });
const ex = (o: Partial<Exclusivite>): Exclusivite => ({ id: "e", creator: "Zoé Martin", brand: "Nova", scope: "", competitors: [], start: "2026-10-01", end: null, points: [], source: "manuel", createdAt: 0, ...o } as Exclusivite);
const lire = (t: string, m?: string, reg: Exclusivite[] = []) => exclusDansNotes([note(t, m)], reg, "2027-01-01").length;

describe("les exclusivités écrites dans une note", () => {
  it("reconnues dans une mémoire, une collab, un brief", () => {
    expect(lire("REFUS : pas de démarche auprès d'autres marques de sport, elle souhaite rester en exclusivité chez Nova (WhatsApp du 22/12).")).toBe(1);
    expect(lire("1er contenu 7 j après réception. Exclusivité : pas de concurrents (minceur, digestion) pendant le contrat.", "Halto")).toBe(1);
    expect(lire("1 Reel + 1 mois de whitelisting ; exclusivité literie 2 semaines avant et après publication ; publication en janvier", "Halto")).toBe(1);
  });
  it("le contraire, ou pas encore une exclusivité : rien", () => {
    for (const t of ["30 % par abonnement, pas d'exclusivité annoncée.", "Aucune exclusivité demandée", "Plus d'exclusivité à prévoir de ce côté.", "Tarifs, exclusivités et refus à recueillir.", "Instagram uniquement, pas d'exclusivité, 50 % à la signature", "Collab sans exclusivité.", "Ne pas la proposer à Nova."]) expect(lire(t)).toBe(0);
  });
  it("déjà au registre : pas redite", () => {
    expect(lire("Exclusivité compléments jusqu'au 31/12", "Nova", [ex({})])).toBe(0);
    expect(lire("Elle reste en exclusivité chez Nova", undefined, [ex({})])).toBe(0);
    expect(lire("Elle reste en exclusivité chez Nova", undefined, [ex({ creator: "Paul Halto" })])).toBe(1);
    expect(exclusDansNotes([note("En exclusivité chez Halto."), note("En exclusivité chez Halto.")], [], "2027-01-01")).toHaveLength(1);
  });
});
