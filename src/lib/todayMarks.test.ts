import { describe, expect, it } from "vitest";
import {
  EMPTY_MARKS,
  ackMarks,
  delMark,
  fromLegacy,
  handledOf,
  markAlive,
  markKey,
  mergeRemote,
  parseMarks,
  pendingOps,
  pruneMarks,
  putMark,
  snoozedOf,
  toMark,
} from "./todayMarks";

const D = "2026-11-30";
const HIER = "2026-11-29";
const DEMAIN = "2026-12-01";

describe("marques « C'est fait » et « Demain » par compte", () => {
  it("une marque « fait » vaut le jour même, « demain » jusqu'à la veille du retour", () => {
    expect(markAlive({ kind: "fait", day: D }, D)).toBe(true);
    expect(markAlive({ kind: "fait", day: HIER }, D)).toBe(false);
    expect(markAlive({ kind: "demain", day: DEMAIN }, D)).toBe(true);
    expect(markAlive({ kind: "demain", day: D }, D)).toBe(false);
  });

  it("lit une ligne de la base et refuse ce qui est illisible", () => {
    expect(toMark({ kind: "fait", item: "relance:1", day: "2026-11-30", label: "Facture" })).toEqual({ kind: "fait", item: "relance:1", day: D, label: "Facture" });
    expect(toMark({ kind: "demain", item: "event:2", day: "2026-12-01T00:00:00Z" })).toEqual({ kind: "demain", item: "event:2", day: DEMAIN, label: "" });
    expect(toMark({ kind: "autre", item: "x", day: D })).toBeNull();
    expect(toMark({ kind: "fait", item: "", day: D })).toBeNull();
    expect(toMark({ kind: "fait", item: "x".repeat(301), day: D })).toBeNull();
    expect(toMark({ kind: "fait", item: "x", day: "demain" })).toBeNull();
    expect(toMark(null)).toBeNull();
  });

  it("poser puis retirer une marque passe par la file d'envoi", () => {
    let s = putMark(EMPTY_MARKS, { kind: "fait", item: "mail:1", day: D, label: "Mail Nova" }, D);
    expect(handledOf(s)).toEqual({ "mail:1": { day: D, label: "Mail Nova" } });
    expect(s.pending[markKey("fait", "mail:1")]).toBe("put");
    s = delMark(s, "fait", "mail:1", D);
    expect(handledOf(s)).toEqual({});
    expect(s.pending[markKey("fait", "mail:1")]).toBe("del");
  });

  it("« Demain » et « C'est fait » sur la même ligne restent deux marques", () => {
    let s = putMark(EMPTY_MARKS, { kind: "demain", item: "brief:1", day: DEMAIN, label: "" }, D);
    s = putMark(s, { kind: "fait", item: "brief:1", day: D, label: "Brief" }, D);
    expect(snoozedOf(s)).toEqual({ "brief:1": DEMAIN });
    expect(handledOf(s)).toEqual({ "brief:1": { day: D, label: "Brief" } });
  });

  it("oublie les marques échues et leurs envois en attente", () => {
    let s = putMark(EMPTY_MARKS, { kind: "fait", item: "a", day: HIER, label: "" }, HIER);
    s = putMark(s, { kind: "demain", item: "b", day: D, label: "" }, HIER);
    const p = pruneMarks(s, D);
    expect(p.marks).toEqual({});
    expect(p.pending).toEqual({});
  });

  it("la base fait foi : une marque retirée ailleurs disparaît", () => {
    let s = putMark(EMPTY_MARKS, { kind: "fait", item: "a", day: D, label: "A" }, D);
    s = ackMarks(s, pendingOps(s).sent);
    expect(s.pending).toEqual({});
    const m = mergeRemote(s, [{ kind: "demain", item: "b", day: DEMAIN, label: "" }], D);
    expect(handledOf(m)).toEqual({});
    expect(snoozedOf(m)).toEqual({ b: DEMAIN });
  });

  it("une écriture pas encore confirmée l'emporte sur la lecture de la base", () => {
    let s = putMark(EMPTY_MARKS, { kind: "fait", item: "a", day: D, label: "A" }, D);
    s = putMark(s, { kind: "demain", item: "c", day: DEMAIN, label: "" }, D);
    s = ackMarks(s, pendingOps(s).sent.filter((o) => o.key === markKey("demain", "c")));
    s = delMark(s, "demain", "c", D);
    const m = mergeRemote(s, [{ kind: "demain", item: "c", day: DEMAIN, label: "" }], D);
    expect(handledOf(m)).toEqual({ a: { day: D, label: "A" } });
    expect(snoozedOf(m)).toEqual({});
    expect(m.pending).toEqual({ [markKey("fait", "a")]: "put", [markKey("demain", "c")]: "del" });
  });

  it("ne retire pas de la file une marque changée pendant l'envoi", () => {
    let s = putMark(EMPTY_MARKS, { kind: "demain", item: "a", day: DEMAIN, label: "" }, D);
    const { sent, puts } = pendingOps(s);
    expect(puts).toEqual([{ kind: "demain", item: "a", day: DEMAIN, label: "" }]);
    s = putMark(s, { kind: "demain", item: "a", day: "2026-12-02", label: "" }, D);
    s = ackMarks(s, sent);
    expect(s.pending[markKey("demain", "a")]).toBe("put");
    s = delMark(s, "demain", "a", D);
    s = ackMarks(s, sent);
    expect(s.pending[markKey("demain", "a")]).toBe("del");
  });

  it("donne les suppressions en attente avec leur type et leur ligne", () => {
    const s = delMark(EMPTY_MARKS, "fait", "depot:contenu|x|léa", D);
    expect(pendingOps(s).dels).toEqual([{ kind: "fait", item: "depot:contenu|x|léa" }]);
  });

  it("relit le stockage de l'appareil sans planter", () => {
    const s = putMark(EMPTY_MARKS, { kind: "fait", item: "a", day: D, label: "A" }, D);
    expect(parseMarks(JSON.stringify(s))).toEqual(s);
    expect(parseMarks(null)).toEqual(EMPTY_MARKS);
    expect(parseMarks("pas du json")).toEqual(EMPTY_MARKS);
    expect(parseMarks(JSON.stringify({ marks: { x: { kind: "fait" } }, pending: { y: "put", z: "del", w: "autre" } }))).toEqual({ marks: {}, pending: { z: "del" } });
  });

  it("reprend les anciennes clés de l'appareil, encore utiles, pour les envoyer", () => {
    const s = fromLegacy({ a: { day: D, label: "A" }, b: { day: HIER, label: "B" } }, { c: DEMAIN, d: D }, D);
    expect(handledOf(s)).toEqual({ a: { day: D, label: "A" } });
    expect(snoozedOf(s)).toEqual({ c: DEMAIN });
    expect(Object.keys(s.pending).sort()).toEqual([markKey("demain", "c"), markKey("fait", "a")].sort());
  });
});
