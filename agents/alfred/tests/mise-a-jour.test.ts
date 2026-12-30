import { execFileSync, spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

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

// Le 31 décembre 2026 à 0 h 00, l'installation a coupé le tour de minuit, et trois « /maj » attendaient sans
// un mot. Le vrai mise-a-jour.sh et le vrai installer.sh tournent ici dans un faux dossier personnel, avec un
// faux GitHub, un faux launchctl et un faux Telegram (rien ne part). Sur un Mac seulement (zsh, launchd).
const ici = fileURLToPath(new URL("..", import.meta.url));
const surMac = process.platform === "darwin" && existsSync("/bin/zsh");
const dossiers: string[] = [];
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
afterAll(() => dossiers.forEach((d) => rmSync(d, { recursive: true, force: true })));

function banc() {
  const home = mkdtempSync(join(tmpdir(), "alfred-maj-"));
  dossiers.push(home);
  const d = join(home, "Code/TTPAlfred");
  const bin = join(home, "bin");
  const depot = join(home, "depot/agents/alfred");
  for (const x of [join(d, "etat"), bin, join(home, "Library/LaunchAgents")]) mkdirSync(x, { recursive: true });
  cpSync(ici, depot, { recursive: true, filter: (f) => !/\/(tests|node_modules)$/.test(f) });
  const chemin = `export PATH="${bin}:${join(process.execPath, "..")}:`;
  writeFileSync(join(depot, "mise-a-jour.sh"), maj.replace('export PATH="', chemin));
  // Faux Telegram : note les messages, et l'écoute « repart » tout de suite.
  writeFileSync(join(depot, "telegram.mjs"), 'import { appendFileSync } from "node:fs";\nif (process.argv[2] === "texte") appendFileSync("etat/dits", process.argv[3] + "\\n");\n');
  const outil = (nom: string, texte: string) => { writeFileSync(join(bin, nom), `#!/bin/zsh\n${texte}\n`); chmodSync(join(bin, nom), 0o755); };
  outil("curl", `cat > /dev/null\ncase "$*" in\n*tarball*) tar -cz -C "${home}" depot/agents/alfred ;;\n*) print -r -- "[{\\"sha\\":\\"$(cat "${home}/sha")\\",\\"commit\\":{\\"message\\":\\"Version $(cut -c1 "${home}/sha")\\"}}]"; print -n 200 ;;\nesac`);
  outil("launchctl", `echo "$*" >> "${home}/launchctl"\n[[ "$*" == bootstrap*ecoute* ]] && echo $(( ($(date +%s) + 60) * 1000 )) > "${d}/etat/ecoute-vu"\nexit 0`);
  for (const f of ["mise-a-jour.sh", "verrou.sh", "telegram.mjs"]) cpSync(join(depot, f), join(d, f));
  writeFileSync(join(d, "config.env"), "ALFRED_BOT_TOKEN=x\nTELEGRAM_CHAT_ID=1\n");
  const version = (c: string) => writeFileSync(join(home, "sha"), c.repeat(40));
  version("a");
  const env = { HOME: home, PATH: "/usr/bin:/bin", TMPDIR: tmpdir(), ALFRED_MAJ_PAUSE: "0.2", ALFRED_MAJ_DEMANDEE: "1" };
  const lire2 = (f: string) => (existsSync(f) ? readFileSync(f, "utf8") : "");
  return {
    home, d, version,
    maj: (plus: Record<string, string> = {}) => new Promise((r) => spawn("/bin/zsh", [join(d, "mise-a-jour.sh")], { env: { ...env, ...plus }, stdio: "ignore" }).on("exit", r)),
    dits: () => lire2(join(d, "etat/dits")).trim().split("\n"),
    launchctl: () => lire2(join(home, "launchctl")),
    installee: () => lire2(join(d, "etat/version-programme")).trim(),
    verrous: () => readdirSync(join(d, "etat")).filter((f) => f.startsWith("verrou")),
    /** Un passage bien vivant (un vrai programme nommé alfred.sh) : il tient son verrou jusqu'à finir(). */
    finir: () => writeFileSync(join(home, "finir"), ""),
    passage: (nom = "verrou") => {
      const f = join(home, "alfred.sh");
      writeFileSync(f, `source "${d}/verrou.sh"\nprendre_verrou "${d}/etat/${nom}"\nfor i in {1..500}; do [ -f "${home}/finir" ] && break; sleep 0.1; done\n[ -d "${d}/etat/${nom}" ] && date +%s > "${home}/passage-fini"\nrendre_verrou "${d}/etat/${nom}"\n`);
      spawn("/bin/zsh", [f], { stdio: "ignore" });
    },
  };
}
const jusqua = async (vrai: () => boolean) => { for (let i = 0; i < 150 && !vrai(); i++) await pause(100); expect(vrai()).toBe(true); };

describe.skipIf(!surMac).concurrent("« /maj » pendant qu'Alfred travaille", () => {
  it("dit ce qu'il attend, laisse finir, puis s'installe et rend les verrous", { timeout: 60_000 }, async () => {
    const b = banc();
    b.passage();
    await jusqua(() => b.verrous().includes("verrou"));
    const fin = b.maj();
    await jusqua(() => existsSync(join(b.d, "etat/maj-attend")));
    expect(b.installee()).toBe("");
    b.finir();
    await fin;
    expect(b.dits()[0]).toContain("Je finis d'abord le passage en cours");
    expect(b.dits().at(-1)).toBe("✅ Mis à jour. Nouveauté : Version a.");
    expect(b.dits()).toHaveLength(2);
    expect(existsSync(join(b.home, "passage-fini"))).toBe(true);
    expect(b.installee()).toBe("a".repeat(40));
    expect(b.verrous()).toEqual([]);
    expect(statSync(join(b.d, "alfred.sh")).mode & 0o111).toBeTruthy();
    expect(readdirSync(b.d).filter((f) => f.startsWith(".pose"))).toEqual([]);
  });

  it("la minuterie n'est pas relancée si elle n'a pas changé (sinon le passage en cours meurt)", { timeout: 60_000 }, async () => {
    const b = banc();
    await b.maj();
    expect(b.launchctl()).toMatch(/bootstrap \S+ \S+com\.ttp\.alfred\.plist/);
    rmSync(join(b.home, "launchctl"));
    b.version("b");
    await b.maj();
    expect(b.installee()).toBe("b".repeat(40));
    expect(b.launchctl()).not.toMatch(/bootout \S+com\.ttp\.alfred$/m);
    expect(b.launchctl()).toMatch(/bootstrap \S+ \S+com\.ttp\.alfred\.ecoute\.plist/);
  });

  it("un second /maj le dit, et la version plus récente suit toute seule", { timeout: 60_000 }, async () => {
    const b = banc();
    b.passage("verrou-reponse");
    await jusqua(() => b.verrous().includes("verrou-reponse"));
    const premiere = b.maj();
    await jusqua(() => existsSync(join(b.d, "etat/maj-attend")));
    b.version("b");
    await b.maj();
    expect(b.dits().at(-1)).toContain("déjà en cours : je finis d'abord la réponse en cours");
    b.finir();
    await premiere;
    expect(b.installee()).toBe("b".repeat(40));
    expect(b.verrous()).toEqual([]);
  });

  it("un passage figé ne bloque pas la mise à jour pour toujours", { timeout: 60_000 }, async () => {
    const b = banc();
    b.passage();
    await jusqua(() => b.verrous().includes("verrou"));
    await b.maj({ ALFRED_MAJ_ATTENTE: "2" });
    expect(b.installee()).toBe("a".repeat(40));
    expect(b.verrous()).toEqual(["verrou"]);
    b.finir();
  });

  it("pendant l'installation, un passage qui démarre patiente", () => {
    const b = banc();
    writeFileSync(join(b.home, "mise-a-jour.sh"), `source "${b.d}/verrou.sh"\nprendre_verrou "${b.d}/etat/verrou"\nzsh -c 'source "${b.d}/verrou.sh"; prendre_verrou "${b.d}/etat/verrou" && echo pris || echo patiente'\nrendre_verrou "${b.d}/etat/verrou"\n`);
    expect(execFileSync("/bin/zsh", [join(b.home, "mise-a-jour.sh")], { encoding: "utf8" }).trim()).toBe("patiente");
  });
});
