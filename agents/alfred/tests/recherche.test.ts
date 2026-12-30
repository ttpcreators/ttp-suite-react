import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Les sous-agents d'Alfred (agents/<nom>.md) et la fiche recherche (demande de Marc, 28 décembre 2026).
const ici = new URL("..", import.meta.url).pathname.replace(/%20/g, " ");
const lire = (...n: string[]) => readFileSync(join(ici, ...n), "utf8");
const agents = readdirSync(join(ici, "agents")).filter((n) => n.endsWith(".md"));
const outils = (nom: string) => (lire("agents", `${nom}.md`).match(/^tools: (.+)$/m)?.[1] ?? "").split(",").map((t) => t.trim());

describe("chercher et demander un second avis", () => {
  it("chaque sous-agent porte le nom de son fichier, une liste d'outils et un modèle", () => {
    for (const f of agents) {
      const t = lire("agents", f);
      expect(t, f).toMatch(new RegExp(`^---\\nname: ${f.slice(0, -3)}\\ndescription: .+\\ntools: .+\\nmodel: (sonnet|opus)\\n---\\n`));
    }
  });

  it("celui qui va sur le web ne voit pas nos dossiers, celui qui voit nos dossiers ne va pas sur le web", () => {
    expect(outils("chercheur")).toEqual(["WebSearch", "WebFetch"]);
    for (const nom of ["conseiller", "relecteur"]) for (const o of outils(nom)) expect(["Read", "Grep"], `${nom} : ${o}`).toContain(o);
  });

  it("chaque sous-agent cité dans une fiche existe", () => {
    const fiches = readdirSync(join(ici, "fiches")).map((n) => lire("fiches", n)).join("\n");
    const cites = [...fiches.matchAll(/`subagent_type` « ([a-z-]+) »/g)].map((m) => m[1]);
    expect(new Set(cites)).toEqual(new Set(agents.map((f) => f.slice(0, -3))));
  });
});
