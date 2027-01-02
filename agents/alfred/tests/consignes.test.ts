import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { refusEnvoi } from "../whatsapp.mjs";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { ticsIA } from "../texte.mjs";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { plat } from "../fiche.mjs";
import { refusMot } from "../../../supabase/functions/_shared/teteATete.ts";
import { refusMessage } from "../../../supabase/functions/_shared/ticsIA.ts";
import { tonFamilier } from "../../../supabase/functions/_shared/tonPro.ts";

// Les consignes d'Alfred : un tronc court (CLAUDE.md) et des fiches par sujet (fiches/), lues à la demande.
const ici = new URL("..", import.meta.url).pathname.replace(/%20/g, " ");
const tronc = readFileSync(join(ici, "CLAUDE.md"), "utf8");
const fiches = readdirSync(join(ici, "fiches")).filter((n) => n.endsWith(".md"));
const textes = [tronc, ...fiches.map((n) => readFileSync(join(ici, "fiches", n), "utf8"))];
const titres = textes.flatMap((t) => [...t.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim()));

describe("Alfred : le tronc et les fiches", () => {
  it("le tronc reste court (lu à chaque message de Marc)", () => {
    expect(tronc.length).toBeLessThan(37_000);
  });

  it("chaque fiche est dans l'index du tronc, et chaque fiche de l'index existe", () => {
    const index = [...tronc.matchAll(/`fiches\/([a-z-]+\.md)`/g)].map((m) => m[1]);
    for (const f of fiches) expect(index).toContain(f);
    for (const f of index) expect(fiches).toContain(f);
  });

  it("chaque section de l'index existe dans sa fiche", () => {
    for (const m of tronc.matchAll(/^- \*\*`fiches\/([a-z-]+\.md)`\*\* \([^)]*\) : (.+)\.$/gm)) {
      const fiche = readFileSync(join(ici, "fiches", m[1]), "utf8");
      for (const [, nom] of m[2].matchAll(/« ([^»]+) »/g)) expect(fiche).toContain(`## ${nom}`);
    }
  });

  it("chaque renvoi « voir « … » » mène à une section qui existe", () => {
    const renvois = textes.flatMap((t) => [...t.matchAll(/voir « ([^»]+?) »/g)].map((m) => m[1])).filter((r) => r !== "…");
    expect(renvois.length).toBeGreaterThan(20);
    for (const r of renvois) expect(titres.some((t) => t.startsWith(r)), r).toBe(true);
  });

  it("« Titre », `fiches/x.md` mène à une section de cette fiche (2 janvier 2027 : sept renvois ne menaient nulle part)", () => {
    const sections = (f: string) => [...readFileSync(join(ici, "fiches", f), "utf8").matchAll(/^## (?:\d+(?: bis)?\. )?(.+)$/gm)].map((m) => plat(m[1]) as string);
    const renvois = textes.flatMap((t) => [...t.matchAll(/« ([^«»\n]{4,110}) »(?:, | \()`fiches\/([a-z-]+\.md)`/g)]).filter(([, titre]) => !titre.endsWith("…"));
    expect(renvois.length).toBeGreaterThan(100);
    for (const [, titre, fiche] of renvois) expect(sections(fiche).some((s) => s.startsWith(plat(titre))), `« ${titre} » (${fiche})`).toBe(true);
  });

  it("aucune section en double", () => {
    expect(new Set(titres).size).toBe(titres.length);
  });

  it("avant un call : les échanges lus d'abord, puis des questions sourcées", () => {
    const f = readFileSync(join(ici, "fiches", "organisation.md"), "utf8").split("## La fiche avant chaque rendez vous")[1].split("\n## ")[0];
    for (const mot of ["rechercher_mails", "whatsapp.mjs", "etat/appels/", "Tes questions", "etat/calls.md", "etat/rdv-prepares.txt"]) expect(f).toContain(mot);
  });

  it("pas de tiret long dans les consignes", () => {
    for (const t of textes) expect(t).not.toMatch(/[—–]/);
  });

  it("on ne demande plus son budget à une marque, on ne pousse plus une visio (guide de Gianni et Marc, janvier 2027)", () => {
    const anciennes = /quelle enveloppe|le budget d'abord|le budget en premier|trois formules|(?<!2 ou )\b3 options|on demande (?:le |leur )?budget|budget, droits|visio proposée sous 7 jours|15 min(?:utes)? cette semaine|cale 15 minutes|nos dispos de la semaine/i;
    const skills = readdirSync(join(ici, "skills")).flatMap((n) => {
      try { return [[n, readFileSync(join(ici, "skills", n, "SKILL.md"), "utf8").split("\n## Pour Alfred")[1] ?? ""]]; } catch { return []; }
    });
    for (const [nom, t] of [["CLAUDE.md", tronc], ...fiches.map((n) => [n, readFileSync(join(ici, "fiches", n), "utf8")]), ...skills]) expect(t.match(anciennes)?.[0], nom).toBeUndefined();
    // Les trois skills de vente, écrites pour des logiciels en anglais, ont leur note.
    for (const n of ["offers", "sales-enablement", "influencer-marketing"]) expect(skills.find(([x]) => x === n)?.[1], n).toContain("fiches/");
  });

  it("le lien suivi et le code promo sont inclus dans le prix, partout pareil (guide de Gianni et Marc, 2 janvier 2027)", () => {
    const avant = /code promo offert|ni (?:un |de )?code promo|lien (?:en bio )?ou code promo/i;
    for (const [nom, t] of [...fiches.map((n) => [n, readFileSync(join(ici, "fiches", n), "utf8")]), ["offers", readFileSync(join(ici, "skills", "offers", "SKILL.md"), "utf8")]]) expect(t.match(avant)?.[0], nom).toBeUndefined();
    for (const f of ["fiches/prix.md", "fiches/vente.md", "skills/offers/SKILL.md"]) {
      const t = readFileSync(join(ici, f), "utf8");
      expect(t, f).toMatch(/lien suivi et le code promo au nom du créateur/);
      expect(t, f).toMatch(/(?:promets jamais|sans promettre|sans promesse) de ventes/);
    }
  });

  it("jamais un bouton qui mène à une carte : ce que le serveur fait valider arrive en carte, un seul toucher (2 janvier 2027)", () => {
    for (const [nom, t] of [["CLAUDE.md", tronc], ...fiches.map((n) => [n, readFileSync(join(ici, "fiches", n), "utf8")])]) {
      const boutons = [...t.matchAll(/Bouton : ([^=`\n]+?)(?: = |`)/g)].map((m) => m[1]);
      expect(boutons.filter((b) => /factur|pay[ée]|invit|supprim|retiens|retenir|leçon|corbeille/i.test(b)), nom).toEqual([]);
    }
  });

  it("l'examen : une réponse attendue pour chaque question, des noms fictifs", () => {
    const q = readFileSync(join(ici, "examen", "questions.md"), "utf8");
    const r = readFileSync(join(ici, "examen", "attendu.md"), "utf8");
    const titres = (t: string) => [...t.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
    expect(titres(q).length).toBeGreaterThanOrEqual(8);
    expect(titres(r)).toEqual(titres(q));
    for (const t of [q, r]) expect(t).not.toMatch(/[—–]|Polar Island|Filaya|Léna/);
  });

  it("les exemples de messages aux créateurs (talents.md) passent les contrôles d'envoi WhatsApp", () => {
    const fiche = readFileSync(join(ici, "fiches", "talents.md"), "utf8");
    const exemples = [...fiche.matchAll(/(?:^> .*\n?)+/gm)].map((m) => m[0].replace(/^> /gm, "").trim());
    expect(exemples.length).toBeGreaterThanOrEqual(5);
    for (const e of exemples) expect(refusEnvoi(e), e).toBeNull();
  });

  it("un mot à un créateur : les exemples « Oui » passent le contrôle, les « Non » sont refusés", () => {
    const section = readFileSync(join(ici, "fiches", "createurs.md"), "utf8").split("\n## Un mot pour lui")[1].split("\n## ")[0];
    const exemples = (sorte: string) => [...(section.match(new RegExp(`^${sorte} : (.+)$`, "m"))?.[1] ?? "").matchAll(/« ([^»]+) »/g)].map((m) => m[1]);
    const juge = (t: string) => refusMessage(t, tonFamilier) ?? refusMot(t, { cle: "léa", jour: "2027-01-05", mots: [] });
    expect(exemples("Oui").length).toBeGreaterThanOrEqual(3);
    expect(exemples("Non").length).toBeGreaterThanOrEqual(3);
    for (const t of exemples("Oui")) expect(juge(t), t).toBe("");
    for (const t of exemples("Non")) expect(juge(t), t).not.toBe("");
  });

  it("la voix de Marc (voix.md) : chaque « Avant » est repéré, chaque « Après » peut partir", () => {
    const fiche = readFileSync(join(ici, "fiches", "voix.md"), "utf8");
    const bloc = (sorte: string) =>
      [...fiche.matchAll(new RegExp(`^${sorte} :\\n((?:> .*\\n?)+)`, "gm"))].map((m) => m[1].replace(/^> /gm, "").trim());
    const avant = bloc("Avant");
    const apres = bloc("Après");
    expect(avant.length).toBeGreaterThanOrEqual(5);
    expect(apres.length).toBe(avant.length);
    for (const t of avant) expect(ticsIA(t), t).not.toBeNull();
    for (const t of apres) {
      expect(refusEnvoi(t), t).toBeNull();
      expect(t.length, t).toBeLessThan(avant[apres.indexOf(t)].length);
    }
  });
});
