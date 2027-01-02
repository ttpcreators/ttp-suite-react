import { describe, expect, it } from "vitest";
import { TEST_PREFIX, dbBugMessage, estFichierPerime, reportRole, testMessage } from "./bugSignal";
import { signalementPrevu } from "../../supabase/functions/_shared/absencesPrevues.ts";
import sql from "../../supabase/sql/2026-12-13-controle-matin-sauvegarde-semaine.sql?raw";
import nav from "./nav.tsx?raw";
import setup from "../../supabase/SETUP.sql?raw";

const REST = "https://exemple.supabase.co/rest/v1";
const fail = (status: number, body: unknown, path = "profiles?select=role&user_id=eq.abc", method = "GET") =>
  dbBugMessage({ status, url: `${REST}/${path}`, method, body });

describe("dbBugMessage : refus de la base qui trahissent un bug du code", () => {
  it("colonne inconnue : remontée avec la table, sans la requête", () => {
    const m = fail(400, { code: "42703", message: "column profiles.foo does not exist" });
    expect(m).toBe("42703 column profiles.foo does not exist · GET profiles");
    expect(m).not.toContain("user_id");
  });

  it("fonction introuvable (RPC) : la fonction est nommée", () => {
    expect(fail(404, { code: "PGRST202", message: "Could not find the function" }, "rpc/app_state_set", "POST")).toBe(
      "PGRST202 Could not find the function · POST rpc/app_state_set",
    );
  });

  it("valeur refusée (22…) : la valeur saisie n'est jamais recopiée", () => {
    const m = fail(400, { code: "22P02", message: 'invalid input syntax for type uuid: "personne@exemple.fr"' });
    expect(m).toBe("22P02 invalid input syntax for type uuid · GET profiles");
    expect(m).not.toContain("exemple.fr");
  });

  it("panne du serveur (500) remontée, même sans code", () => {
    expect(fail(500, null)).toBe("HTTP 500 · GET profiles");
    expect(fail(500, { code: "XX000", message: "boom" })).toBe("XX000 boom · GET profiles");
  });

  it("refus normaux ignorés : droits, doublon, règle métier, session, ligne absente", () => {
    expect(fail(403, { code: "42501", message: "permission denied" })).toBeNull();
    expect(fail(409, { code: "23505", message: "duplicate key" })).toBeNull();
    expect(fail(400, { code: "P0001", message: "refusé" })).toBeNull();
    expect(fail(500, { code: "P0001", message: "refusé" })).toBeNull();
    expect(fail(401, { code: "PGRST301", message: "JWT expired" })).toBeNull();
    expect(fail(406, { code: "PGRST116", message: "0 rows" })).toBeNull();
    expect(fail(409, { code: "23503", message: "foreign key" })).toBeNull();
  });

  it("pannes passagères ignorées : passerelle, délai, connexion", () => {
    expect(fail(503, { code: "PGRST001", message: "no connection" })).toBeNull();
    expect(fail(502, null)).toBeNull();
    expect(fail(504, null)).toBeNull();
    expect(fail(500, { code: "57014", message: "canceling statement due to statement timeout" })).toBeNull();
    expect(fail(500, { code: "40P01", message: "deadlock" })).toBeNull();
  });

  it("absences prévues (SQL du mail du soir pas lancé) : ignorées, mais rien d'autre au même endroit", () => {
    const absente = { code: "PGRST202", message: "Could not find the function public.nouvelles_vues without parameters in the schema cache" };
    expect(fail(404, absente, "rpc/nouvelles_vues", "POST")).toBeNull();
    expect(fail(404, absente, "rpc/app_state_set", "POST")).not.toBeNull();
    expect(fail(500, { code: "XX000", message: "boom" }, "rpc/nouvelles_vues", "POST")).not.toBeNull();
    expect(fail(400, { code: "42703", message: "column creators.mail_du_soir does not exist" }, "creators?select=mail_du_soir&limit=1")).toBeNull();
    expect(fail(400, { code: "42703", message: "column creators.foo does not exist" }, "creators?select=foo")).not.toBeNull();
  });

  it("la même liste à l'arrivée (report-error) : une app iPhone déjà installée n'alerte plus, tout le reste passe", () => {
    expect(signalementPrevu("[base] PGRST202 Could not find the function public.nouvelles_vues without parameters in the schema cache · POST rpc/nouvelles_vues")).toBe(true);
    expect(signalementPrevu("[base] 42703 column creators.mail_du_soir does not exist · GET creators")).toBe(true);
    for (const vrai of [
      "[base] PGRST202 Could not find the function public.compteurs_tables without parameters in the schema cache · POST rpc/compteurs_tables",
      "[base] 42703 column creators.foo does not exist · GET creators",
      "[base] XX000 boom · POST rpc/nouvelles_vues",
      "[base] HTTP 500 · POST rpc/nouvelles_vues",
      "[écran] column creators.mail_du_soir does not exist",
      "nouvelles_vues",
      "",
    ]) expect(signalementPrevu(vrai), vrai).toBe(false);
  });

  it("hors de /rest/v1/ (fonctions, connexion, fichiers) ou réponse réussie : rien", () => {
    expect(dbBugMessage({ status: 500, url: "https://exemple.supabase.co/functions/v1/report-error", method: "POST", body: null })).toBeNull();
    expect(dbBugMessage({ status: 400, url: "https://exemple.supabase.co/auth/v1/token", method: "POST", body: { code: "42703" } })).toBeNull();
    expect(fail(200, { code: "42703" })).toBeNull();
  });
});

describe("estFichierPerime : ancien fichier demandé après une mise en ligne", () => {
  it("reconnaît les messages des navigateurs, sans avaler un vrai bug", () => {
    expect(estFichierPerime("Cannot read properties of undefined (reading 'default')")).toBe(true);
    expect(estFichierPerime("Failed to fetch dynamically imported module: https://exemple.fr/a.js")).toBe(true);
    expect(estFichierPerime("undefined is not an object (evaluating 'e._result.default')")).toBe(true);
    expect(estFichierPerime("Cannot read properties of undefined (reading 'defaultRates')")).toBe(false);
    expect(estFichierPerime("Cannot read properties of null (reading 'map')")).toBe(false);
  });
});

describe("reportRole : liste fermée", () => {
  it("garde agency et creator, rien d'autre", () => {
    expect(reportRole("agency")).toBe("agency");
    expect(reportRole("creator")).toBe("creator");
    expect(reportRole("admin")).toBe("");
    expect(reportRole(undefined)).toBe("");
    expect(reportRole("<b>x</b>")).toBe("");
  });
});

describe("testMessage", () => {
  it("commence par « [test] », comme l'attend le déclencheur, et change à chaque seconde", () => {
    const a = testMessage(new Date(2026, 11, 1, 10, 0, 0));
    const b = testMessage(new Date(2026, 11, 1, 10, 0, 1));
    expect(a.startsWith(TEST_PREFIX)).toBe(true);
    expect(sql).toContain(`'${TEST_PREFIX}'`);
    expect(a).not.toBe(b);
  });
});

describe("SQL 2026-12-13 (alerte du 2026-12-01) : l'alerte Telegram ne recopie rien de l'appelant", () => {
  const appels = [...sql.matchAll(/perform agent\.alerte\(([^;]*)\);/g)].map((m) => m[1]);

  it("deux alertes (bug et test), au texte fixe", () => {
    expect(appels).toHaveLength(2);
    for (const a of appels) {
      expect(a).not.toMatch(/new\.(message|page|url|stack|component_stack|user_agent)/);
      expect(a).toContain("Diagnostic");
    }
  });

  it("le rôle n'entre que par la liste fermée", () => {
    expect(sql).toMatch(/case new\.role when 'agency' then 'espace agence' when 'creator' then 'espace créateur' else null end/);
    expect(appels.join(" ")).not.toContain("new.role");
  });

  it("anti-répétition : 30 minutes par message, 10 minutes entre deux alertes", () => {
    expect(sql).toContain("e.message = new.message");
    expect(sql).toContain("interval '30 minutes'");
    expect(sql).toContain("interval '10 minutes'");
  });

  it("la page n'entre que par la liste fermée des titres de pages de l'agence", () => {
    expect(sql).toMatch(/v_page\s+text\s+:= case when new\.page = any \(array\[/);
    expect(appels.join(" ")).toContain("v_page");
    const liste = sql.slice(sql.indexOf("new.page = any (array["), sql.indexOf("]) then new.page else null end"));
    const titres = [...liste.matchAll(/'((?:[^']|'')+)'/g)].map((m) => m[1].replace(/''/g, "'"));
    const pages = new Set([...nav.matchAll(/label: "([^"]+)"/g)].map((m) => m[1]).concat("Corbeille", "Araignée", "E-mails créateurs")); // « E-mails créateurs » : nommée « Boîtes mail » depuis le 29/12/2026. Araignée : page retirée le 22/12/2026, encore dans la liste SQL (sans effet)
    expect(titres.length).toBeGreaterThan(40);
    for (const t of titres) expect(pages.has(t), t).toBe(true);
  });

  it("replié dans SETUP.sql à l'identique", () => {
    const debut = sql.indexOf("create or replace function agent.alerte_bug()");
    const corps = sql.slice(debut, sql.indexOf("-- Les deux crons")).trim();
    expect(corps.length).toBeGreaterThan(500);
    expect(setup).toContain(corps);
  });
});
