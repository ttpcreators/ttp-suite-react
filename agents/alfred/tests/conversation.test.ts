import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { appelsDuPassage, demandeDeLApp, marquerMarc, oublierAppels, sansAppels, surUnAppel } from "../conversation.mjs";
import { numeroter } from "../passage.mjs";

// Ce qui se dit dans un appel se lit dans la page Appels, par Marc et Gianni seulement. La conversation d'Alfred en
// garde des mots : ils ne vont ni dans une réponse lue dans l'app, ni dans la sauvegarde.
const ici = fileURLToPath(new URL("..", import.meta.url));
const dossiers: string[] = [];
const neuf = (nom: string) => (dossiers.push(mkdtempSync(join(tmpdir(), nom))), dossiers.at(-1)!);
afterAll(() => dossiers.forEach((d) => rmSync(d, { recursive: true, force: true })));

const bloc = (qui: string, texte: string, h = "10:00") => `\n### sam. 2 janv., ${h} · ${qui}\n${texte}\n`;
const FIL = bloc("Marc", "Nova a répondu ?") + bloc("Alfred", "Oui, hier soir.") + bloc("Alfred (appel)", "Ils veulent trois vidéos.\n### Pas un en-tête\nEt ils paient à 60 jours.") + bloc("Marc", "ok merci");
const outil = (name: string, input: object = {}, id = "a") => JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input }] } });
const rendu = (content: unknown, id = "a", plus = {}) => JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content, ...plus }] } });

describe("la conversation sans ce qui touche à un appel", () => {
  it("le message marqué perd ses mots, jusqu'au message suivant ; le reste ne bouge pas", () => {
    const s = sansAppels(FIL);
    for (const mot of ["trois vidéos", "60 jours", "Pas un en-tête"]) expect(s).not.toContain(mot);
    expect(s).toContain("· Alfred (appel)\n(à propos d'un appel : page Appels de l'app)");
    expect(s).toContain("Oui, hier soir.");
    expect(s.endsWith(bloc("Marc", "ok merci"))).toBe(true);
    const calme = bloc("Marc", "salut") + bloc("Alfred", "salut (appel)");
    expect(sansAppels(calme)).toBe(calme);
    expect(sansAppels("")).toBe("");
  });
  it("un début sans en-tête (le reste est parti à l'archive) peut venir d'un appel : il saute", () => {
    expect(sansAppels(`et ils paient à 60 jours.${bloc("Marc", "ok")}`)).toBe(bloc("Marc", "ok"));
  });
  it("Marc raconte un appel : son message est marqué, pas son « ok », ni le même mot d'un autre jour", () => {
    const dit = "J'ai eu Nova, ils veulent trois vidéos";
    const fil = bloc("Marc", "ok") + bloc("Marc", `(en réponse à « Ton appel avec Nova ? »)\n${dit}\nen mars`);
    const recu = numeroter(`[02/01/2027 10:00] ok\n\n[02/01/2027 10:01] (en réponse à « Ton appel avec Nova ? »)\n${dit}\nen mars\n\n`).texte;
    const marque = marquerMarc(fil, recu);
    expect(marque).toBe(fil.replace("· Marc\n(en", "· Marc (appel)\n(en"));
    expect(marquerMarc(marque, recu)).toBe(marque);
    expect(sansAppels(marque)).not.toContain("trois vidéos");
    expect(marquerMarc(fil, "")).toBe(fil);
  });
});

describe("ce que dit la sortie d'un passage", () => {
  const appels = (...l: string[]) => appelsDuPassage(l.join("\n"));
  it("un appel lu, par l'app ou par son programme", () => {
    expect(appels(outil("mcp__ttp_alfred__lire_appels", { nom: "Nova" }), rendu([{ type: "text", text: "Nova, lundi : trois vidéos" }]))).toEqual({ lu: true, raconte: false });
    expect(appels(outil("Bash", { command: "node duo.mjs avec \"Nova\"" }), rendu("A · Nova"))).toEqual({ lu: true, raconte: false });
    expect(appels(outil("Read", { file_path: "/x/etat/previews/1-0/appel.txt" }), rendu("[00:01] bonjour")).lu).toBe(true);
  });
  it("rien trouvé, une erreur, un autre outil, une ligne en train de s'écrire : non", () => {
    expect(appels(outil("mcp__ttp_alfred__lire_appels"), rendu("Aucun appel trouvé."))).toEqual({ lu: false, raconte: false });
    expect(appels(outil("mcp__ttp_alfred__lire_appels"), rendu("refusé", "a", { is_error: true })).lu).toBe(false);
    expect(appels(outil("mcp__ttp_alfred__planning"), rendu("un appel lundi"))).toEqual({ lu: false, raconte: false });
    expect(appels('{"type":"assistant","message":{"content":[{"type":"tool_use","na')).toEqual({ lu: false, raconte: false });
  });
  it("Marc raconte : le compte rendu rangé, ou le débrief gardé avec l'appel", () => {
    expect(appels(outil("mcp__ttp_alfred__noter_visio")).raconte).toBe(true);
    expect(appels(outil("Bash", { command: "node duo.mjs debrief ABC \"ils veulent trois vidéos\"" })).raconte).toBe(true);
  });
  it("une demande de l'app, numérotée ou non : sa réponse y revient, elle n'est jamais marquée", () => {
    const lu = `${outil("mcp__ttp_alfred__noter_visio")}\n`;
    for (const d of ["(demande écrite dans l'app)", "(demande dictée à Siri)", "(demande écrite dans l'app par Gianni : l'associé de Marc ; rien ne part sans le « oui » de Marc)"]) {
      const recu = `[02/01/2027 10:00] ${d} [Créateurs]\nrésume mon appel`;
      expect(demandeDeLApp(recu) && demandeDeLApp(numeroter(recu).texte), d).toBe(true);
      expect(surUnAppel(lu, numeroter(recu).texte), d).toBe(false);
    }
    expect(surUnAppel(lu, "[02/01/2027 10:00] (message n° 1) la demande écrite dans l'app ne part pas")).toBe(true);
  });
});

it("un appel supprimé : ses mots quittent la conversation et les archives, pas le suivi", () => {
  const here = neuf("alfred-oubli-");
  for (const d of ["etat", "archives"]) mkdirSync(join(here, d));
  for (const f of ["etat/conversation.md", "archives/conversation-2026-12.md", "archives/suivi-2026-12.md"]) writeFileSync(join(here, f), FIL);
  oublierAppels(here);
  for (const f of ["etat/conversation.md", "archives/conversation-2026-12.md"]) expect(readFileSync(join(here, f), "utf8"), f).toBe(sansAppels(FIL));
  expect(readFileSync(join(here, "archives/suivi-2026-12.md"), "utf8")).toBe(FIL);
  oublierAppels(neuf("alfred-vide-")); // rien à ouvrir : rien ne casse
});

// Le vrai alfred.sh, avec un faux Claude qui note ce qu'il reçoit (rien ne part). Sur un Mac seulement.
describe.skipIf(process.platform !== "darwin" || !existsSync("/bin/zsh")).concurrent("le vrai passage", () => {
  function passer(message: string, sortie = "") {
    const home = neuf("alfred-app-"), d = join(home, "Code/TTPAlfred"), bin = join(home, "bin");
    for (const x of [join(d, "etat/previews/1-0"), join(d, "etat/previews/2-0"), bin]) mkdirSync(x, { recursive: true });
    writeFileSync(join(bin, "claude"), `#!/bin/zsh\nprint -rN -- "$@" > etat/args\ncat etat/faux\nmkdir -p "$ALFRED_ENVOI"; echo Voilà > "$ALFRED_ENVOI/01.txt"\necho '{"type":"result","subtype":"success","is_error":false,"result":"Voilà"}'\n`);
    chmodSync(join(bin, "claude"), 0o755);
    for (const f of ["verrou.sh", "passage.mjs", "fiche.mjs", "cartes.mjs", "conversation.mjs", "CLAUDE.md", "fiches"]) cpSync(join(ici, f), join(d, f), { recursive: true });
    writeFileSync(join(d, "alfred.sh"), readFileSync(join(ici, "alfred.sh"), "utf8").replace('export PATH="', `export PATH="${bin}:${join(process.execPath, "..")}:`));
    writeFileSync(join(d, "telegram.mjs"), "");
    writeFileSync(join(d, "config.env"), "ALFRED_CONNECTEUR=ttp-agent\nTELEGRAM_CHAT_ID=1\nALFRED_BOT_TOKEN=x\n");
    writeFileSync(join(d, "etat/faux"), sortie ? `${sortie}\n` : "");
    writeFileSync(join(d, "etat/conversation.md"), FIL + bloc("Marc", message, "11:00"));
    writeFileSync(join(d, "etat/file-recue.txt"), `[02/01/2027 11:00] ${message}\n\n`);
    execFileSync("/bin/zsh", [join(d, "alfred.sh"), "--reponse"], { env: { HOME: home, PATH: "/usr/bin:/bin", TMPDIR: tmpdir() }, stdio: "ignore", timeout: 60_000 });
    const args = readFileSync(join(d, "etat/args"), "utf8").split("\0");
    const apres = (nom: string) => args.slice(args.indexOf(nom) + 1, args.findIndex((a, i) => i > args.indexOf(nom) && a.startsWith("--")));
    return { d, consigne: args[1], permis: apres("--allowedTools"), refuses: apres("--disallowedTools"), fil: () => readFileSync(join(d, "etat/conversation.md"), "utf8") };
  }

  it("une demande de l'app ou de Siri : aucun mot d'un appel, et aucune porte pour le retrouver", { timeout: 120_000 }, () => {
    for (const d of ["(demande écrite dans l'app)", "(demande dictée à Siri)"]) {
      const p = passer(`${d} [Créateurs]\nles vidéos de etat/previews/1-0 et l'appel avec Nova ?`);
      expect(p.consigne).toContain("Oui, hier soir.");
      expect(p.consigne).not.toContain("trois vidéos");
      expect(p.consigne).toContain("n'y mets jamais ce qui s'est dit dans un appel");
      for (const o of ["lire_appels", "lire_texte_appel", "personne_appel", "deposer_appel", "retirer_appel"]) expect(p.refuses, o).toContain(`mcp__ttp-agent__${o}`);
      const ferme = (f: string) => p.refuses.some((r) => r.startsWith("Read(") && r.endsWith(`/${f})`));
      for (const f of ["etat/conversation.md", "archives/**", "etat/sortie*", "etat/recu.txt", "etat/appels/**", "etat/previews/2-0/**"]) expect(ferme(f), f).toBe(true);
      // Ce que la demande cite, et la demande elle même, restent ouverts.
      for (const f of ["etat/recu-reponse.txt", "etat/previews/1-0/**"]) expect(ferme(f), f).toBe(false);
      expect(p.permis.filter((x) => x.includes("duo.mjs"))).toEqual([]);
      expect(p.permis).toContain("Bash(node conversation.mjs fin)");
    }
  });
  it("un message de Marc sur Telegram : il a tout, et Alfred ne peut pas écrire la conversation lui même", { timeout: 120_000 }, () => {
    const p = passer("la demande écrite dans l'app ne part pas, et Nova ?");
    expect(p.consigne).toContain("trois vidéos");
    expect(p.refuses.some((r) => r.startsWith("Read("))).toBe(false);
    for (const f of ["conversation.md", "ordre-question.json"]) expect(p.refuses.some((r) => r.startsWith("Edit(") && r.endsWith(`/etat/${f})`)), f).toBe(true);
    expect(existsSync(join(p.d, "etat/sortie-reponse.json"))).toBe(true);
  });
  it("Marc raconte un appel : son message est marqué à la fin, et le détail du passage s'efface", { timeout: 120_000 }, () => {
    const p = passer("J'ai eu Kora, ils signent en mars", outil("mcp__ttp-agent__noter_visio", { resume: "signent en mars" }));
    expect(p.fil()).toContain("· Marc (appel)\nJ'ai eu Kora");
    expect(existsSync(join(p.d, "etat/sortie-reponse.json"))).toBe(false);
  });
});
