import { describe, expect, it } from "vitest";
import { notifsCreateur, type SourcesCreateur } from "./notifCreateur";

const vide: SourcesCreateur = {
  t: (fr, v) => (v ? fr.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k])) : fr),
  aujourdhui: "2026-12-30",
  reperes: [],
  mails: [],
  documents: [],
  versements: [],
  rendezVous: [],
};
const repere = (object_type: "todo" | "idea" | "brief" | "mail" | "document" | "creator", object_id: string, what: string, updated_at: string, object_title = "Titre") =>
  ({ object_type, object_id, what, updated_at, object_title, excerpt: null });

describe("centre de notifications d'un créateur", () => {
  it("une ligne par objet, la plus récente, avec son lien et son repère", () => {
    const l = notifsCreateur({
      ...vide,
      reperes: [repere("todo", "t1", "new", "2026-12-29T09:00:00Z"), repere("todo", "t1", "progress", "2026-12-30T09:00:00Z", "Tourner la vidéo"), repere("brief", "b1", "new", "2026-12-30T08:00:00Z")],
    });
    expect(l.map((n) => [n.genre, n.titre, n.texte])).toEqual([["tache", "Nouveau message", "Tourner la vidéo"], ["brief", "Nouveau brief", "Titre"]]);
    expect(l[0].lien).toBe("/?open=cs-tab&tab=todo&item=t1");
    expect(l[0].repere).toEqual({ type: "todo", id: "t1" });
  });
  it("les fils de mail sans repère tiennent sur une ligne", () => {
    const l = notifsCreateur({ ...vide, mails: ["a", "b", "c"], reperes: [repere("mail", "c", "status", "2026-12-30T09:00:00Z")] });
    expect(l.map((n) => n.titre)).toEqual(["2 échanges à lire", "Du nouveau sur un échange"]);
    expect(notifsCreateur({ ...vide, mails: ["a"] })[0].lien).toBe("/?open=cs-mails&thread=a");
  });
  it("ni ses propres dépôts, ni les vieux documents", () => {
    const doc = (id: string, path: string, created_at: string) => ({ id, name: id, path, created_at });
    const l = notifsCreateur({ ...vide, documents: [doc("recu", "contrats/x.pdf", "2026-12-28T10:00:00Z"), doc("sien", "creator-uploads/u/x.pdf", "2026-12-29T10:00:00Z"), doc("vieux", "contrats/y.pdf", "2026-11-01T10:00:00Z")] });
    expect(l.map((n) => n.texte)).toEqual(["recu"]);
  });
  it("versements passés récents ; rendez-vous d'aujourd'hui et de demain seulement", () => {
    const l = notifsCreateur({
      ...vide,
      versements: [{ date: "2026-12-29", amount: "100 €" }, { date: "2027-01-05", amount: "200 €" }],
      rendezVous: [{ id: "e1", date: "2026-12-31", time: "10:00", title: "Tournage" }, { id: "e2", date: "2027-01-02", time: null, title: "Appel" }],
    });
    expect(l.map((n) => [n.titre, n.texte])).toEqual([["Rendez-vous demain", "Tournage · 10:00"], ["Versement envoyé", "100 €"]]);
  });
  it("un repère qui ne le concerne pas ne fait pas de ligne", () => {
    expect(notifsCreateur({ ...vide, reperes: [repere("creator", "c1", "update", "2026-12-30T09:00:00Z")] })).toEqual([]);
  });
});
