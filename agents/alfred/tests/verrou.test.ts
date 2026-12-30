import { execFileSync, spawn } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { fichiersPrets, messagesOublies, surveillerReponse } from "../telegram.mjs";

// Le blocage des 29 et 30 décembre 2026 : l'iMac coupé en pleine réponse, le verrou resté, et chaque message
// de Marc qui attendait 20 minutes pour rien. Le vrai alfred.sh tourne ici avec un faux Claude et un faux
// Telegram (rien ne part). Sur un Mac seulement (zsh, stat et launchd de macOS).
const ici = fileURLToPath(new URL("..", import.meta.url));
const surMac = process.platform === "darwin" && existsSync("/bin/zsh");
const dossiers: string[] = [];
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

function banc(plus: Record<string, string> = {}) {
  const home = mkdtempSync(join(tmpdir(), "alfred-verrou-"));
  dossiers.push(home);
  const d = join(home, "Code/TTPAlfred");
  const bin = join(home, "bin");
  mkdirSync(join(d, "etat"), { recursive: true });
  mkdirSync(bin);
  writeFileSync(
    join(bin, "claude"),
    `#!/bin/zsh\n[ -f etat/figer ] && { echo '{"type":"system"}'; exec sleep 60; }\ncat "$ALFRED_RECU" >> etat/lu-par-claude\nmkdir -p "$ALFRED_ENVOI"; echo Voilà > "$ALFRED_ENVOI/01.txt"\necho '{"type":"result","subtype":"success","is_error":false,"result":"Voilà","num_turns":1,"duration_ms":10}'\n`,
  );
  chmodSync(join(bin, "claude"), 0o755);
  for (const f of ["verrou.sh", "passage.mjs", "fiche.mjs", "CLAUDE.md", "fiches"]) cpSync(join(ici, f), join(d, f), { recursive: true });
  const node = join(process.execPath, "..");
  writeFileSync(join(d, "alfred.sh"), readFileSync(join(ici, "alfred.sh"), "utf8").replace('export PATH="', `export PATH="${bin}:${node}:`));
  writeFileSync(join(d, "telegram.mjs"), "");
  writeFileSync(join(d, "config.env"), "ALFRED_CONNECTEUR=ttp-agent\nTELEGRAM_CHAT_ID=1\nALFRED_BOT_TOKEN=x\n");
  const env = { HOME: home, PATH: "/usr/bin:/bin", TMPDIR: tmpdir(), ...plus };
  return {
    d,
    verrou: join(d, "etat/verrou-reponse"),
    ecrire: (texte: string) => writeFileSync(join(d, "etat/file-recue.txt"), `[30/12/2026 23:00] ${texte}\n\n`),
    repondre: () => execFileSync("/bin/zsh", [join(d, "alfred.sh"), "--reponse"], { env, stdio: "ignore", timeout: 15_000 }),
    lancer: () => spawn("/bin/zsh", [join(d, "alfred.sh"), "--reponse"], { env, stdio: "ignore" }),
    lu: () => (existsSync(join(d, "etat/lu-par-claude")) ? readFileSync(join(d, "etat/lu-par-claude"), "utf8") : ""),
  };
}

/** Attend que le passage tienne son verrou et que Claude soit lancé. */
async function enRoute(b: ReturnType<typeof banc>) {
  for (let i = 0; i < 100; i++) {
    await pause(100);
    if (existsSync(join(b.d, "etat/sortie-reponse.json"))) return Number(readFileSync(join(b.verrou, "pid"), "utf8"));
  }
  throw new Error("Le passage n'a pas démarré.");
}

afterAll(() => dossiers.forEach((d) => rmSync(d, { recursive: true, force: true })));

describe.skipIf(!surMac).concurrent("un verrou laissé par une coupure", () => {
  it("d'une ancienne version, sans numéro : retiré tout de suite, Marc a sa réponse", { timeout: 30_000 }, () => {
    const b = banc();
    mkdirSync(b.verrou);
    const hier = new Date(Date.now() - 86_400_000);
    utimesSync(b.verrou, hier, hier);
    b.ecrire("tu es là ?");
    b.repondre();
    expect(b.lu()).toContain("tu es là ?");
    expect(existsSync(b.verrou)).toBe(false);
  });

  it("coupé en pleine réponse : le message repart, rien n'est perdu", { timeout: 30_000 }, async () => {
    const b = banc();
    writeFileSync(join(b.d, "etat/figer"), "");
    b.ecrire("message coupé");
    b.lancer();
    process.kill(await enRoute(b), "SIGKILL");
    await pause(200);
    expect(existsSync(b.verrou)).toBe(true);
    rmSync(join(b.d, "etat/figer"));
    b.repondre();
    expect(b.lu()).toContain("message coupé");
    expect(existsSync(b.verrou)).toBe(false);
  });

  it("arrêté proprement : le verrou est rendu", { timeout: 30_000 }, async () => {
    const b = banc();
    writeFileSync(join(b.d, "etat/figer"), "");
    b.ecrire("bonjour");
    const p = b.lancer();
    const fin = new Promise((r) => p.on("exit", r));
    process.kill(await enRoute(b), "SIGTERM");
    await fin;
    expect(existsSync(b.verrou)).toBe(false);
    expect(readFileSync(join(b.d, "etat/file-recue.txt"), "utf8")).toContain("bonjour");
  });

  it("Claude figé : arrêté, et le message est gardé", { timeout: 60_000 }, async () => {
    const b = banc({ ALFRED_SILENCE_MAX: "2", ALFRED_PAUSE_ESSAI: "1" });
    writeFileSync(join(b.d, "etat/figer"), "");
    b.ecrire("figé");
    await new Promise((r) => b.lancer().on("exit", r));
    expect(readFileSync(join(b.d, "etat/passages.log"), "utf8")).toContain("Claude figé depuis 2 s");
    expect(existsSync(b.verrou)).toBe(false);
    expect(readFileSync(join(b.d, "etat/file-recue.txt"), "utf8")).toContain("figé");
  });

  it("un passage bien vivant garde son verrou", { timeout: 30_000 }, async () => {
    const b = banc();
    writeFileSync(join(b.d, "etat/figer"), "");
    b.ecrire("bonjour");
    const p = b.lancer();
    const pid = await enRoute(b);
    const vu = execFileSync("/bin/zsh", ["-c", `source ./verrou.sh; prendre_verrou etat/verrou-reponse && echo pris || echo tenu`], { cwd: b.d, encoding: "utf8" });
    expect(vu.trim()).toBe("tenu");
    const fin = new Promise((r) => p.on("exit", r));
    process.kill(pid, "SIGTERM");
    await fin;
  });
});

describe("la surveillance d'une réponse", () => {
  const depuis = 1_000_000;
  const a = (min: number) => depuis + min * 60_000;
  it("prévient Marc une fois à 3 minutes, relance à 20, se tait dès qu'il a répondu", () => {
    expect(surveillerReponse({ depuis, repondu: false, prevenu: false, maintenant: a(2) })).toBe(null);
    expect(surveillerReponse({ depuis, repondu: false, prevenu: false, maintenant: a(3) })).toBe("patience");
    expect(surveillerReponse({ depuis, repondu: false, prevenu: true, maintenant: a(10) })).toBe(null);
    expect(surveillerReponse({ depuis, repondu: false, prevenu: true, maintenant: a(20) })).toBe("relancer");
    expect(surveillerReponse({ depuis, repondu: true, prevenu: false, maintenant: a(25) })).toBe(null);
  });
  it("un message resté dans la file est repris, sauf si une reprise est déjà prévue", () => {
    const d = mkdtempSync(join(tmpdir(), "alfred-file-"));
    dossiers.push(d);
    mkdirSync(join(d, "etat"));
    expect(messagesOublies(d)).toBe(false);
    writeFileSync(join(d, "etat/file-recue.txt"), "[30/12/2026 23:00] coucou\n");
    expect(messagesOublies(d)).toBe(true);
    writeFileSync(join(d, "etat/reprise.json"), "{}");
    expect(messagesOublies(d)).toBe(false);
  });
  it("un message part presque tout de suite, un document attend 3 secondes", () => {
    const e = (name: string, age: number) => ({ name, size: 5, mtimeMs: 10_000 - age });
    expect(fichiersPrets([e("01-resume.txt", 700), e("02-devis.pdf", 700)], 10_000)).toEqual(["01-resume.txt"]);
    expect(fichiersPrets([e("02-devis.pdf", 3000)], 10_000)).toEqual(["02-devis.pdf"]);
  });
});
