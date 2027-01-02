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
  writeFileSync(join(depot, "telegram.mjs"), 'import { appendFileSync } from "node:fs";\nif (process.argv[2] === "texte") appendFileSync("etat/dits", process.argv[3].replaceAll("\\n", " ") + "\\n");\n');
  const outil = (nom: string, texte: string) => { writeFileSync(join(bin, nom), `#!/bin/zsh\n${texte}\n`); chmodSync(join(bin, nom), 0o755); };
  outil("curl", `cat > /dev/null\ncase "$*" in\n*tarball*) tar -cz -C "${home}" depot/agents/alfred ;;\n*) print -r -- "[{\\"sha\\":\\"$(cat "${home}/sha")\\",\\"commit\\":{\\"message\\":\\"Version $(cut -c1 "${home}/sha")\\"}}]"; print -n 200 ;;\nesac`);
  // Faux launchd : un service arrêté met `lenteur` secondes à partir, et refuse d'être relancé d'ici là (comme le
  // vrai, 2 janvier 2027). « refus » : rien ne se relance. « refus-<service> » : celui là seulement. Éteint
  // (disable), un service est refusé jusqu'à « enable ».
  outil("launchctl", `H="${home}"; echo "$*" >> "$H/launchctl"; nom=\${\${@[-1]:t}%.plist}
part() { (( $(cat "$H/part-$nom" 2>/dev/null || echo 0) > $(date +%s) )) }
case "$1" in
print) [ -f "$H/charge-$nom" ] || part; exit $? ;;
bootout) [ -f "$H/charge-$nom" ] || exit 3; rm "$H/charge-$nom"; echo $(( $(date +%s) + $(cat "$H/lenteur" 2>/dev/null || echo 0) )) > "$H/part-$nom" ;;
disable) touch "$H/eteint-$nom" ;;
enable) rm -f "$H/eteint-$nom" ;;
bootstrap) { part || [ -f "$H/refus" ] || [ -f "$H/refus-$nom" ] || [ -f "$H/eteint-$nom" ]; } && { echo "Bootstrap failed: 5: Input/output error" >&2; exit 5; }; touch "$H/charge-$nom"; [[ "$nom" == *ecoute ]] && echo $(( ($(date +%s) + 60) * 1000 )) > "${d}/etat/ecoute-vu" ;;
kickstart) [ -f "$H/charge-$nom" ] || { echo "Could not find service" >&2; exit 113; } ;;
esac
exit 0`);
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
// (90 s : ce Mac fait parfois tourner plusieurs suites en même temps)
const jusqua = async (vrai: () => boolean) => { for (const fin = Date.now() + 90_000; !vrai() && Date.now() < fin;) await pause(100); expect(vrai()).toBe(true); };

describe.skipIf(!surMac).concurrent("« /maj » pendant qu'Alfred travaille", () => {
  it("dit ce qu'il attend, laisse finir, puis s'installe et rend les verrous", { timeout: 120_000 }, async () => {
    const b = banc();
    b.passage();
    await jusqua(() => b.verrous().includes("verrou"));
    const fin = b.maj();
    await jusqua(() => existsSync(join(b.d, "etat/maj-attend")));
    expect(b.installee()).toBe("");
    b.finir();
    await fin;
    expect(b.dits()[0]).toContain("Je finis d'abord le passage en cours");
    expect(b.dits().at(-1)).toBe("**Mise à jour installée** Version a.");
    expect(b.dits()).toHaveLength(2);
    expect(existsSync(join(b.home, "passage-fini"))).toBe(true);
    expect(b.installee()).toBe("a".repeat(40));
    expect(b.verrous()).toEqual([]);
    expect(statSync(join(b.d, "alfred.sh")).mode & 0o111).toBeTruthy();
    expect(readdirSync(b.d).filter((f) => f.startsWith(".pose"))).toEqual([]);
  });

  it("la minuterie n'est pas relancée si elle n'a pas changé (sinon le passage en cours meurt)", { timeout: 120_000 }, async () => {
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

  it("un second /maj le dit, et la version plus récente suit toute seule", { timeout: 120_000 }, async () => {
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

  it("un passage figé ne bloque pas la mise à jour pour toujours", { timeout: 120_000 }, async () => {
    const b = banc();
    b.passage();
    await jusqua(() => b.verrous().includes("verrou"));
    await b.maj({ ALFRED_MAJ_ATTENTE: "2" });
    expect(b.installee()).toBe("a".repeat(40));
    expect(b.verrous()).toEqual(["verrou"]);
    b.finir();
  });

  it("pendant l'installation, un passage qui démarre patiente", { timeout: 120_000 }, () => {
    const b = banc();
    writeFileSync(join(b.home, "mise-a-jour.sh"), `source "${b.d}/verrou.sh"\nprendre_verrou "${b.d}/etat/verrou"\nzsh -c 'source "${b.d}/verrou.sh"; prendre_verrou "${b.d}/etat/verrou" && echo pris || echo patiente'\nrendre_verrou "${b.d}/etat/verrou"\n`);
    expect(execFileSync("/bin/zsh", [join(b.home, "mise-a-jour.sh")], { encoding: "utf8" }).trim()).toBe("patiente");
  });
});

// Le 2 janvier 2027 à 2 h 49 : l'ancienne écoute finissait de s'arrêter, launchd a refusé la nouvelle, et Alfred
// est resté muet jusqu'à 4 h.
describe.skipIf(!surMac).concurrent("l'écoute repart toujours après une mise à jour", () => {
  const tourne = (b: ReturnType<typeof banc>) => existsSync(join(b.home, "charge-com.ttp.alfred.ecoute"));
  it("l'ancienne met du temps à s'arrêter : la nouvelle attend son tour, puis démarre", { timeout: 120_000 }, async () => {
    const b = banc();
    await b.maj();
    expect(tourne(b)).toBe(true);
    writeFileSync(join(b.home, "lenteur"), "4");
    b.version("b");
    await b.maj();
    expect(tourne(b)).toBe(true);
    expect(b.installee()).toBe("b".repeat(40));
    expect(b.dits().at(-1)).toBe("**Mise à jour installée** Version b.");
  });

  it("elle met plus longtemps que prévu : encore là n'est pas relancée, on insiste", { timeout: 120_000 }, async () => {
    const b = banc();
    await b.maj();
    writeFileSync(join(b.home, "lenteur"), "4"); // l'attente de l'installeur : 2 s ici, 30 s en vrai
    b.version("b");
    await b.maj({ ALFRED_RELANCE_PAUSE: "0.3" });
    expect(tourne(b)).toBe(true);
    expect(b.installee()).toBe("b".repeat(40));
  });

  it("launchd refuse un moment : on insiste, et l'écoute finit par repartir", { timeout: 120_000 }, async () => {
    const b = banc();
    writeFileSync(join(b.home, "refus"), "");
    const fin = b.maj({ ALFRED_RELANCE_PAUSE: "0.3" });
    await jusqua(() => (b.launchctl().match(/bootstrap \S+ \S+ecoute\.plist/g) ?? []).length >= 3 || (b.launchctl().match(/bootstrap \S+ \S+alfred\.plist/g) ?? []).length >= 3);
    rmSync(join(b.home, "refus"));
    await fin;
    expect(tourne(b)).toBe(true);
    expect(b.installee()).toBe("a".repeat(40));
  });

  it("launchd refuse plus longtemps que l'installeur n'insiste : la mise à jour relance elle même, et c'est réussi", { timeout: 120_000 }, async () => {
    const b = banc();
    writeFileSync(join(b.home, "refus"), "");
    const journal = () => (existsSync(join(b.d, "etat/mises-a-jour.log")) ? readFileSync(join(b.d, "etat/mises-a-jour.log"), "utf8") : "");
    const fin = b.maj({ ALFRED_RELANCE_PAUSE: "0.05", ALFRED_ECOUTE_ATTENTE: "3" });
    await jusqua(() => journal().includes("launchd refuse toujours com.ttp.alfred.maj") || journal().includes("redémarre ce Mac"));
    rmSync(join(b.home, "refus"));
    await fin;
    expect(tourne(b)).toBe(true);
    expect(existsSync(join(b.home, "charge-com.ttp.alfred"))).toBe(true);
    expect(b.installee()).toBe("a".repeat(40));
    expect(b.dits().at(-1)).toBe("**Mise à jour installée** Version a.");
  });

  it("launchd refuse pour de bon : Marc sait quoi faire, et la version sera réinstallée", { timeout: 120_000 }, async () => {
    const b = banc();
    writeFileSync(join(b.home, "refus"), "");
    await b.maj({ ALFRED_RELANCE_PAUSE: "0.05", ALFRED_ECOUTE_ATTENTE: "1" });
    expect(tourne(b)).toBe(false);
    expect(b.installee()).toBe("");
    expect(b.dits().at(-1)).toMatch(/je n'entends plus tes messages.*redémarre l'iMac/i);
    expect(b.verrous()).toEqual([]);
  });

  it("seuls ses points de la journée sont refusés : il ne dit pas « je continue comme avant »", { timeout: 120_000 }, async () => {
    const b = banc();
    writeFileSync(join(b.home, "refus-com.ttp.alfred"), "");
    await b.maj({ ALFRED_RELANCE_PAUSE: "0.05", ALFRED_ECOUTE_ATTENTE: "3" });
    expect(tourne(b)).toBe(true);
    expect(b.installee()).toBe("");
    expect(b.dits().at(-1)).toMatch(/je t'entends, mais mes points de la journée sont arrêtés.*Redémarre l'iMac/);
  });

  it("« Déjà à jour », mais muette depuis plus de 10 minutes : relancée quand même", { timeout: 120_000 }, async () => {
    const b = banc();
    await b.maj();
    rmSync(join(b.home, "charge-com.ttp.alfred.ecoute"));
    writeFileSync(join(b.d, "etat/ecoute-vu"), String(Date.now() - 700_000));
    await b.maj();
    expect(tourne(b)).toBe(true);
    expect(b.dits().at(-1)).toBe("**Déjà à jour** Version a.");
  });

  const reveiller = (b: ReturnType<typeof banc>, avant = "", pauseS = "0") => {
    try { return execFileSync("/bin/zsh", ["-c", `source ./verrou.sh; ${avant} reveiller_ecoute && echo relancee || echo rien`], { cwd: b.d, env: { HOME: b.home, PATH: `${join(b.home, "bin")}:/usr/bin:/bin`, ALFRED_REVEIL_PAUSE: pauseS }, encoding: "utf8" }).trim().split("\n").at(-1); } catch (e) { return String(e); }
  };
  it("le Mac vient de s'allumer : l'écoute démarre, on la laisse parler avant de la croire muette", { timeout: 120_000 }, () => {
    const b = banc();
    for (const s of ["com.ttp.alfred", "com.ttp.alfred.ecoute"]) writeFileSync(join(b.home, `charge-${s}`), "");
    writeFileSync(join(b.d, "etat/ecoute-vu"), String(Date.now() - 700_000));
    expect(reveiller(b, `{ sleep 0.5; date +%s000 > etat/ecoute-vu; } &`, "2")).toBe("rien");
    expect(b.launchctl()).not.toContain("bootout");
    writeFileSync(join(b.d, "etat/ecoute-vu"), String(Date.now() - 700_000)); // figée : toujours rien après la pause
    expect(reveiller(b)).toBe("relancee");
  });

  it("le passage de chaque heure la relance, même si launchd l'a oubliée ; jamais sur le Mac de secours", { timeout: 120_000 }, () => {
    const b = banc();
    writeFileSync(join(b.d, "etat/ecoute-vu"), String(Date.now() - 700_000));
    expect(reveiller(b)).toBe("rien"); // la minuterie n'est pas chargée : un autre Mac a la main (relais.sh)
    writeFileSync(join(b.home, "charge-com.ttp.alfred"), "");
    expect(reveiller(b)).toBe("relancee");
    expect(tourne(b)).toBe(true);
    expect(readFileSync(join(b.d, "etat/ecoute-arret.txt"), "utf8")).toContain("muette");
    expect(reveiller(b)).toBe("rien"); // elle répond de nouveau
  });

  it("le Mac de secours rend la main : il ne relance pas Alfred tout seul en redémarrant, et la reprend sur demande", { timeout: 120_000 }, () => {
    const b = banc();
    cpSync(join(ici, "relais.sh"), join(b.d, "relais.sh"));
    writeFileSync(join(b.d, "sauvegarde.mjs"), ""); // rien ne part, rien n'arrive
    const services = ["com.ttp.alfred", "com.ttp.alfred.ecoute", "com.ttp.alfred.maj"];
    for (const s of services) { writeFileSync(join(b.home, `Library/LaunchAgents/${s}.plist`), ""); writeFileSync(join(b.home, `charge-${s}`), ""); }
    const relais = (quoi: string, input = "") => execFileSync("/bin/zsh", [join(b.d, "relais.sh"), quoi], { input, env: { HOME: b.home, PATH: `${join(b.home, "bin")}:${join(process.execPath, "..")}:/usr/bin:/bin` }, encoding: "utf8" });
    const la = (quoi: string) => services.filter((s) => existsSync(join(b.home, `${quoi}-${s}`)));
    expect(relais("rendre")).toContain("Alfred est arrêté ici");
    expect([la("charge"), la("eteint")]).toEqual([[], services]);
    expect(relais("prendre", "oui\n")).toContain("Alfred tourne ici");
    expect([la("charge"), la("eteint")]).toEqual([services, []]);
  });

  it("alfred.sh et mise-a-jour.sh passent par cette relance, plus par kickstart (sourd quand le service n'est plus chargé)", () => {
    expect(["../alfred.sh", "../mise-a-jour.sh", "../installer.sh"].filter((f) => lire(f).includes("kickstart"))).toEqual([]);
    expect(/reveiller_ecoute/.test(lire("../alfred.sh"))).toBe(true);
  });
});
