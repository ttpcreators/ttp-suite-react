// La lecture de l'agenda, commune à la page de réservation et à Alfred. Noms inventés, aucun réseau.
import { beforeEach, describe, expect, it, vi } from "vitest";

let google: (u: URL) => Response = () => new Response("{}");
let demandes: URL[] = [];
vi.mock("./google.ts", () => ({
  CALENDAR_ID: "agenda@exemple.test",
  gcalFetch: async (_sb: unknown, chemin: string) => { const u = new URL(`https://google.test${chemin}`); demandes.push(u); return google(u); },
}));
const { lireAgenda } = await import("./agendaOccupe.ts");

type L = Record<string, unknown>;
let lignes: L[] = [], erreur: { code: string } | null = null, bornes: unknown[] = [];
const requete: any = new Proxy({}, { get: (_o, k) => (k === "then" ? (ok: (r: unknown) => void) => ok({ data: erreur ? null : lignes, error: erreur }) : (...a: unknown[]) => { if (k === "gte" || k === "lte") bornes.push(a[1]); return requete; }) });
const sb = { from: () => requete } as any;

const ligne = (id: string, time: string | null, o: L = {}): L => ({ id, date: "2027-01-07", time, type: "call", interne: false, source: "agency", who: null, title: id, description: null, google_event_id: `g-${id}`, sync_source: "google", updated_at: "2027-01-01T10:00:00Z", last_synced_at: "2027-01-01T10:00:00Z", ...o });
const chezGoogle = (id: string, debut: string, fin: string) => ({ id: `g-${id}`, start: { dateTime: `2027-01-07T${debut}:00+01:00` }, end: { dateTime: `2027-01-07T${fin}:00+01:00` } });
const reponse = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
const DE = new Date("2027-01-02T09:00:00Z"), A = new Date("2027-01-17T09:00:00Z");
const heures = (o: { debut: number; fin: number }[]) => o.map((x) => `${new Date(x.debut).toISOString().slice(5, 16)} ${(x.fin - x.debut) / 60_000}`).sort();

beforeEach(() => { demandes = []; bornes = []; erreur = null; lignes = [ligne("longue", "14:00"), ligne("neuve", "10:00", { google_event_id: null })]; google = () => reponse({ items: [chezGoogle("longue", "14:00", "17:00")] }); });

describe("lireAgenda", () => {
  it("les durées de Google, et le rendez-vous que la synchro n'a pas encore envoyé", async () => {
    const a = await lireAgenda(sb, DE, A);
    expect(a.google).toBe(true);
    expect(heures(a.occupe)).toEqual(["01-07T09:00 60", "01-07T13:00 180"]);
    expect(a.lignes.map((l) => l.duree)).toEqual([180, undefined]);
    expect([demandes[0].searchParams.get("timeMin"), demandes[0].searchParams.get("timeMax")]).toEqual([DE.toISOString(), A.toISOString()]);
    expect(bornes).toEqual(["2027-01-01", "2027-01-18"]); // un jour de plus de chaque côté
  });
  it("déplacé dans l'app depuis la dernière synchro : sa nouvelle heure est prise aussi", async () => {
    lignes = [ligne("longue", "11:00", { sync_source: "agence", updated_at: "2027-01-02T08:00:00Z" })];
    expect(heures((await lireAgenda(sb, DE, A)).occupe)).toEqual(["01-07T10:00 60", "01-07T13:00 180"]);
  });
  it("une simple échéance d'une journée n'occupe rien", async () => {
    lignes = [ligne("relance", null, { type: "deadline" }), ligne("salon", null, { type: "event" })];
    google = () => reponse({ items: ["relance", "salon"].map((id) => ({ id: `g-${id}`, start: { date: "2027-01-07" }, end: { date: "2027-01-08" } })) });
    expect(heures((await lireAgenda(sb, DE, A)).occupe)).toEqual(["01-06T23:00 1440"]);
  });
  it("plusieurs pages sont lues ; un agenda sans fin lève une erreur", async () => {
    google = (u) => (u.searchParams.get("pageToken") ? reponse({ items: [chezGoogle("b", "16:00", "16:30")] }) : reponse({ items: [chezGoogle("a", "15:00", "15:30")], nextPageToken: "suite" }));
    lignes = [];
    expect((await lireAgenda(sb, DE, A)).occupe).toHaveLength(2);
    google = () => reponse({ items: [], nextPageToken: "encore" });
    await expect(lireAgenda(sb, DE, A)).rejects.toThrow("agenda_trop_long");
  });
  it("Google muet : une erreur pour la page de réservation, le Planning seul pour Alfred", async () => {
    google = () => reponse({}, 403);
    await expect(lireAgenda(sb, DE, A)).rejects.toThrow("agenda_403");
    const a = await lireAgenda(sb, DE, A, true);
    expect(a.google).toBe(false);
    expect(heures(a.occupe)).toEqual(["01-07T09:00 60", "01-07T13:00 60"]);
  });
  it("Planning illisible : toujours une erreur", async () => {
    erreur = { code: "42501" };
    await expect(lireAgenda(sb, DE, A, true)).rejects.toThrow("planning_42501");
  });
});
