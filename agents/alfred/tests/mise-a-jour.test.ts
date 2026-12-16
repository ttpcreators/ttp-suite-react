import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// La mise à jour de 4 h doit marcher sur un dépôt public comme privé (docs/depot-prive.md).
const lire = (chemin: string) => readFileSync(fileURLToPath(new URL(chemin, import.meta.url)), "utf8");
const maj = lire("../mise-a-jour.sh");
const code = maj.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");

describe("mise à jour d'Alfred", () => {
  it("chaque appel à GitHub passe par github(), qui ajoute la clé", () => {
    expect(code.match(/\bcurl\b/g)).toHaveLength(1);
    expect(code.match(/github (-f )?--max-time/g)).toHaveLength(2);
    expect(code).not.toContain("codeload.github.com");
  });
  it("la clé ne passe jamais dans les arguments d'un programme", () => {
    expect(code).toContain("curl -K -");
    expect(code).not.toMatch(/-H\s+["']?Authorization/);
    expect(code).not.toMatch(/(github_pat_|ghp_)[A-Za-z0-9]/);
  });
  it("une clé absente ou expirée prévient Marc une fois", () => {
    expect(code).toContain("maj-acces-refuse");
    expect(code).toMatch(/telegram\.mjs texte "Je ne peux plus lire/);
  });
});

describe("déploiement des fonctions sur un dépôt privé", () => {
  it("seul le compte propriétaire déploie, relance comprise, avant tout accès au jeton", () => {
    const wf = lire("../../../.github/workflows/deploy-fonctions.yml");
    const garde = wf.indexOf("name: Compte autorisé (dépôt privé)");
    expect(garde).toBeGreaterThan(0);
    expect(garde).toBeLessThan(wf.indexOf("secrets.SUPABASE_ACCESS_TOKEN"));
    expect(wf).toMatch(/github\.event\.repository\.private && \(github\.actor != github\.repository_owner \|\| github\.triggering_actor != github\.repository_owner\)/);
  });
});
