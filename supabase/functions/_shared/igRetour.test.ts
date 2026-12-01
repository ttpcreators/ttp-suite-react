import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  aideFaite,
  departParLien,
  DOUBLON_ATTENTE_MS,
  DOUBLON_DELAI_ANCIEN_MS,
  DUREE_STATE_IG_MS,
  DUREE_STATE_LIEN_MS,
  dureeState,
  ECHECS_AVANT_AIDE,
  FAIT_PAR_AIDE,
  type EssaiDoublon,
  fautAide,
  issueDoublon,
  ligneAide,
  messageExpire,
  prenomAide,
  ratesRecents,
  stateExpire,
  texteAide,
  titreAide,
} from "./igRetour.ts";
import { STATE_TTL_MS } from "./state.ts";
import { LIEN_IG_TTL_MS } from "./igConnexion.ts";

const now = Date.parse("2026-11-27T12:00:00Z");
const MIN = 60_000;
const essai = (minutesAvant: number, ok = false) => ({ at: new Date(now - minutesAvant * MIN).toISOString(), ok });

describe("temps accepté au retour d'Instagram", () => {
  it("30 min pour tous les départs (lien, espace, agence), Google garde ses 10 min", () => {
    expect(DUREE_STATE_IG_MS).toBe(30 * MIN);
    expect(DUREE_STATE_LIEN_MS).toBe(30 * MIN);
    expect(STATE_TTL_MS).toBe(10 * MIN);
    for (const v of ["lien", "lien:1764240000000", "espace", "agence", undefined]) expect(dureeState(v)).toBe(30 * MIN);
    expect(departParLien("lien:1764240000000")).toBe(true);
    expect(departParLien("lienx")).toBe(false);
  });
  it("revenir en 25 min passe, en 31 min non, quel que soit le départ", () => {
    for (const via of ["lien:1764240000000", "espace", "agence"]) {
      expect(stateExpire({ iat: now - 25 * MIN, via }, now)).toBe(false);
      expect(stateExpire({ iat: now - 31 * MIN, via }, now)).toBe(true);
    }
  });
  it("le message noté dit le vrai temps", () => {
    expect(messageExpire("lien:1764240000000")).toBe("state_expired (plus de 30 minutes entre le départ et le retour)");
    expect(messageExpire("agence")).toBe("state_expired (plus de 30 minutes entre le départ et le retour)");
  });
  it("le lien de l'agence (7 jours) et le state (30 min) sont deux durées distinctes", () => {
    expect(LIEN_IG_TTL_MS).toBe(7 * 24 * 60 * MIN);
    expect(LIEN_IG_TTL_MS).toBeGreaterThan(DUREE_STATE_IG_MS);
  });
});

describe("retour reçu deux fois avec le même code (30/11/2026)", () => {
  const debut = now;
  const a = (msApres: number, x: Partial<EssaiDoublon>): EssaiDoublon => ({ at: new Date(debut + msApres).toISOString(), ok: false, ...x });
  const USED = "OAuthException 100: This authorization code has been used.";
  it("l'autre appel a réussi : même page « connecté », sans faux échec", () => {
    expect(issueDoublon([a(300, { ok: true, etape: "ok", ig_username: "compte_test" })], debut, debut + 500)).toEqual({ ok: true, username: "compte_test" });
  });
  it("l'autre appel a échoué plus loin : même raison que lui (le cas du 30/11)", () => {
    const essais = [
      a(400, { etape: "profil", raison: "sans_compte", message: "OAuthException 100: (#100) Requires instagram_basic permission to manage the object" }),
      a(-36_000, { etape: "autorisation", raison: "refus", message: "access_denied · user_denied · Permissions error" }),
    ];
    expect(issueDoublon(essais, debut, debut + 600)).toEqual({ ok: false, raison: "sans_compte" });
  });
  it("rien encore : on attend (null) ; un refus d'avant le code ou un autre doublon ne comptent pas", () => {
    expect(issueDoublon([], debut, debut + 100)).toBeNull();
    expect(issueDoublon([a(-20_000, { etape: "autorisation", raison: "refus" })], debut, debut + 9_000)).toBeNull();
    expect(issueDoublon([a(100, { etape: "echange", raison: "expire", message: USED })], debut, debut + 9_000)).toBeNull();
    expect(issueDoublon([a(-16 * MIN, { ok: true, etape: "ok" })], debut, debut + 9_000)).toBeNull();
  });
  it("un résultat d'avant cet appel (page rechargée) n'est pris qu'après une courte attente", () => {
    const vieux = [a(-5 * MIN, { ok: true, etape: "ok", ig_username: "compte_test" })];
    expect(issueDoublon(vieux, debut, debut + 1_000)).toBeNull();
    expect(issueDoublon(vieux, debut, debut + DOUBLON_DELAI_ANCIEN_MS)).toEqual({ ok: true, username: "compte_test" });
    expect(DOUBLON_ATTENTE_MS).toBeGreaterThan(DOUBLON_DELAI_ANCIEN_MS);
  });
  it("une raison inconnue en base devient « agence », jamais un texte libre", () => {
    expect(issueDoublon([a(200, { etape: "echange", raison: "<b>" })], debut, debut + 300)).toEqual({ ok: false, raison: "agence" });
  });
});

describe("tâche « Aider … à connecter Instagram »", () => {
  it("titre avec le prénom (premier mot, majuscule puis minuscules)", () => {
    expect(prenomAide("CRÉATRICE A")).toBe("Créatrice");
    expect(prenomAide("  éclair  test ")).toBe("Éclair");
    expect(prenomAide("")).toBe("le créateur");
    expect(titreAide("CRÉATRICE A")).toBe("Aider Créatrice à connecter Instagram");
  });
  it("due après 2 essais ratés en 24 h, depuis la dernière réussite", () => {
    expect(ECHECS_AVANT_AIDE).toBe(2);
    expect(fautAide([essai(0), essai(1)], now)).toBe(true);
    expect(fautAide([essai(0)], now)).toBe(false);
    expect(fautAide([essai(0), essai(60, true), essai(120)], now)).toBe(false);
    expect(fautAide([essai(0), essai(25 * 60)], now)).toBe(false);
    expect(ratesRecents([essai(0), essai(1), essai(2), essai(30 * 60)], now)).toBe(3);
  });
  it("interne : jamais visible par le créateur, sans étiquette Claude, la description dit où trouver sa fiche", () => {
    const l = ligneAide({ nom: "CRÉATRICE A", rates: 2, now: new Date("2026-11-27T23:30:00Z") });
    expect(l).toMatchObject({
      text: "Aider Créatrice à connecter Instagram",
      creator: "CRÉATRICE A",
      creators: ["CRÉATRICE A"],
      tag: "CRÉATEUR",
      source: "agency",
      status: "À faire",
      done: false,
      visible_createur: false,
      due: "2026-11-28",
    });
    expect("pour_createur" in l).toBe(false);
    expect(String(l.tag)).not.toMatch(/claude/i);
    expect(String(l.descr)).toContain("2 essais ratés en 24 h");
    expect(String(l.descr)).toContain("Roster › fiche de Créatrice › carte Instagram");
    expect(String(l.descr)).toContain("relié à une page Facebook");
    expect(String(l.descr)).toContain("son compte Facebook ajouté comme testeur");
    expect(String(l.descr)).not.toMatch(/[—–]/);
  });
  it("sans pièce jointe : la To-do prendrait un lien vers une fiche pour un fichier", () => {
    // Todo.tsx (openAttachment) n'ouvre que les liens « /?open=mails » et les adresses http(s) ;
    // tout autre chemin part vers le stockage des fichiers et échoue.
    const l = ligneAide({ nom: "CRÉATRICE A", rates: 2, now: new Date("2026-11-27T12:00:00Z") });
    expect("attachments" in l).toBe(false);
    expect(texteAide(3, "")).toContain("sa fiche du Roster, carte Instagram");
  });
  it("cochée toute seule à la connexion réussie, la description gardée", () => {
    const f = aideFaite("Détail d'avant", new Date("2026-11-27T12:00:00Z"));
    expect(f).toMatchObject({ done: true, status: "Fait", done_by: FAIT_PAR_AIDE, done_at: "2026-11-27T12:00:00.000Z" });
    expect(f.descr).toBe("Détail d'avant\n\nCochée toute seule le 27 nov. : Instagram connecté.");
    expect(aideFaite(null, new Date("2026-11-27T12:00:00Z")).descr).toBe("Cochée toute seule le 27 nov. : Instagram connecté.");
  });
});

describe("page de fin (public/instagram-relie)", () => {
  const html = readFileSync(new URL("../../../public/instagram-relie/index.html", import.meta.url), "utf8");
  it("jamais d'impasse : « Réessayer », « Revenir à mon espace » ou « Ouvrir mon espace TTP »", () => {
    expect(html).toContain('bouton("Réessayer", "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-callback?lien="');
    expect(html).toContain('bouton("Revenir à mon espace", "/?instagram=connected")');
    expect(html).toContain('else if (!reessai) bouton("Ouvrir mon espace TTP", "/", false);');
  });
  it("rien de l'adresse n'est lu comme du HTML", () => {
    expect(html).not.toMatch(/innerHTML|document\.write/);
  });
});

describe("tâche d'aide : la dernière raison et ce que l'agence doit faire", () => {
  it("ajoute la ligne « Dernier essai … À faire … » avec le @ connu", () => {
    const l = ligneAide({ nom: "CRÉATRICE A", rates: 2, now: new Date("2026-11-30T21:00:00Z"), raison: "sans_compte", handle: "compte_test" });
    expect(String(l.descr)).toContain("Dernier essai : aucun compte Instagram pro trouvé");
    expect(String(l.descr)).toContain("ajoute le compte Facebook de @compte_test comme testeur");
  });
});
