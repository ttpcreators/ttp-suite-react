import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  comptePages,
  notePages,
  precisionSansCompte,
  comptesDesPages,
  typeJeton,
  idUtilisateurDebug,
  resumeJeton,
  actionAgence,
  ALERTE_EXPIRATION_MS,
  choisirCompte,
  codeDejaUtilise,
  handleIg,
  lienDuCompte,
  ligneConnexionIg,
  JOUR_MS,
  LIEN_IG_TTL_MS,
  MESSAGES_RAISON,
  RAISONS,
  RAISON_AGENCE,
  essaisRates,
  estComptePro,
  etatConnexion,
  lireLien,
  lireRaison,
  messageBrut,
  raisonEchec,
  signerLien,
  urlLien,
} from "./igConnexion.ts";

const now = Date.parse("2026-11-25T12:00:00Z");
const SECRET = "secret-de-test";
const ID = "00000000-0000-4000-8000-000000000001";

describe("raison d'un échec de connexion Instagram", () => {
  it("refus et compte personnel sur la page d'accord", () => {
    expect(raisonEchec("autorisation", "access_denied: user_denied The user denied your request")).toBe("refus");
    expect(raisonEchec("autorisation", "access_denied: user_cancelled_pro_account_conversion")).toBe("pas_pro");
    expect(raisonEchec("compte_pas_pro", "PERSONAL")).toBe("pas_pro");
  });
  it("journal réel : « Permissions error » = refus (ou écran d'erreur de Meta)", () => {
    expect(raisonEchec("autorisation", "access_denied · user_denied · Permissions error")).toBe("refus");
  });
  it("journal réel : aucun compte partagé, instagram_basic pas accordé", () => {
    expect(raisonEchec("profil", "OAuthException 100: (#100) Requires instagram_basic permission to manage the object")).toBe("sans_compte");
    expect(raisonEchec("profil", "aucun compte Instagram professionnel partagé avec l'app pendant la connexion")).toBe("sans_compte");
  });
  it("code déjà utilisé : reconnu (retour reçu deux fois)", () => {
    expect(codeDejaUtilise("OAuthException 100: This authorization code has been used.")).toBe(true);
    expect(codeDejaUtilise("Matching code was not found or was already used")).toBe(false);
    expect(codeDejaUtilise("Error validating verification code")).toBe(false);
    expect(codeDejaUtilise(null)).toBe(false);
  });
  it("compte sans rôle sur l'app", () => {
    expect(raisonEchec("autorisation", "Insufficient Developer Role")).toBe("pas_autorise");
  });
  it("code déjà utilisé ou expiré, state expiré", () => {
    expect(raisonEchec("echange", "This authorization code has been used")).toBe("expire");
    expect(raisonEchec("echange", "Matching code was not found or was already used")).toBe("expire");
    expect(raisonEchec("etat", "state_expired")).toBe("expire");
  });
  it("adresse de retour, clé secrète, réseau, base : c'est pour l'agence", () => {
    expect(raisonEchec("echange", "Error validating verification code. Please make sure your redirect_uri is identical to the one you used in the OAuth dialog request")).toBe("agence");
    expect(raisonEchec("echange", "Invalid platform app")).toBe("agence");
    expect(raisonEchec("jeton_long", "reseau")).toBe("agence");
    expect(raisonEchec("enregistrement", "duplicate key")).toBe("agence");
    expect(raisonEchec("autorisation", "server_error")).toBe("agence");
  });
  it("lien invalide", () => {
    expect(raisonEchec("lien", "signature")).toBe("lien_invalide");
  });
  it("chaque raison a un message créatrice et une ligne agence", () => {
    for (const r of RAISONS) {
      expect(MESSAGES_RAISON[r].titre.length).toBeGreaterThan(5);
      expect(MESSAGES_RAISON[r].texte.length).toBeGreaterThan(5);
      expect(RAISON_AGENCE[r].length).toBeGreaterThan(5);
    }
    expect(MESSAGES_RAISON.pas_pro.texte).toContain("Passer à un compte professionnel");
    expect(MESSAGES_RAISON.refus.texte).toContain("accepte tout");
    expect(MESSAGES_RAISON.refus.texte).toContain("testeur");
    expect(MESSAGES_RAISON.sans_compte.texte).toContain("relié à une page Facebook");
    expect(MESSAGES_RAISON.sans_compte.texte).toContain("Centre de comptes");
    expect(MESSAGES_RAISON.sans_compte.texte).toContain("Comptes liés");
    expect(MESSAGES_RAISON.sans_compte.texte).not.toContain("choisis « Instagram »");
  });
  it("aucun texte de Meta dans les messages du créateur", () => {
    for (const r of RAISONS) expect(`${MESSAGES_RAISON[r].titre} ${MESSAGES_RAISON[r].texte}`).not.toMatch(/oauth|exception|#\d|instagram_basic|permission/i);
  });
  it("chaque raison a une action pour l'agence, avec le @ quand on le connaît", () => {
    for (const r of RAISONS) expect(actionAgence(r).length).toBeGreaterThan(10);
    expect(actionAgence("pas_autorise", "@Compte_Test")).toContain("ajoute le compte Facebook de @compte_test comme testeur");
    expect(actionAgence("refus", "")).toContain("ajoute son compte Facebook comme testeur");
    expect(actionAgence("sans_compte", "https://www.instagram.com/compte.test/")).toContain("@compte.test");
    expect(actionAgence("lien_invalide")).toContain("nouveau lien");
    expect(actionAgence("pas_pro", "<script>")).not.toContain("<");
  });
  it("le paramètre d'adresse ne laisse passer qu'une raison connue", () => {
    expect(lireRaison("pas_pro")).toBe("pas_pro");
    expect(lireRaison("<script>")).toBe("agence");
    expect(lireRaison(null)).toBe("agence");
    expect(lireRaison("constructor")).toBe("agence");
  });
});

describe("@ Instagram et choix du compte partagé", () => {
  it("@ propre depuis un @, un nom ou une adresse ; vide sinon", () => {
    expect(handleIg("@Compte_Test")).toBe("compte_test");
    expect(handleIg("https://instagram.com/compte.test?igsh=x")).toBe("compte.test");
    expect(handleIg("deux mots")).toBe("");
    expect(handleIg(null)).toBe("");
  });
  it("plusieurs comptes partagés : celui de la fiche, sinon le premier", () => {
    const liste = [{ id: "1", username: "autre_compte" }, { id: "2", username: "Compte_Test" }];
    expect(choisirCompte(liste, ["@compte_test"])?.id).toBe("2");
    expect(choisirCompte(liste, ["inconnu"])?.id).toBe("1");
    expect(choisirCompte(liste)?.id).toBe("1");
    expect(choisirCompte([{ id: "", username: "x" }])).toBeNull();
    expect(choisirCompte([])).toBeNull();
  });
});

describe("type de compte", () => {
  it("pro, personnel, inconnu", () => {
    expect(estComptePro("BUSINESS")).toBe(true);
    expect(estComptePro("media_creator")).toBe(true);
    expect(estComptePro("PERSONAL")).toBe(false);
    expect(estComptePro(undefined)).toBe(null);
  });
});

describe("état de la connexion", () => {
  const dans = (ms: number) => new Date(now + ms).toISOString();
  it("connecté, bientôt expiré, expiré", () => {
    expect(etatConnexion({ link: { expires: dans(40 * JOUR_MS) } }, now)).toEqual({ etat: "connecte", joursRestants: 40 });
    expect(etatConnexion({ link: { expires: dans(ALERTE_EXPIRATION_MS - JOUR_MS) } }, now)).toEqual({ etat: "bientot_expire", joursRestants: 6 });
    expect(etatConnexion({ link: { expires: dans(-JOUR_MS) } }, now).etat).toBe("expire");
    expect(etatConnexion({ link: { expires: dans(40 * JOUR_MS) }, jetonInvalide: true }, now).etat).toBe("expire");
  });
  it("connecté sans date d'expiration connue", () => {
    expect(etatConnexion({ link: { expires: null } }, now)).toEqual({ etat: "connecte", joursRestants: null });
  });
  it("échec et jamais tenté", () => {
    expect(etatConnexion({ link: null, dernier: { at: dans(-60_000), ok: false, raison: "agence" } }, now).etat).toBe("echec");
    expect(etatConnexion({ link: null, dernier: null }, now).etat).toBe("jamais");
    expect(etatConnexion({}, now).etat).toBe("jamais");
  });
  it("essais ratés depuis la dernière réussite", () => {
    const e = (ok: boolean) => ({ at: "", ok });
    expect(essaisRates([e(false), e(false), e(true), e(false)])).toBe(2);
    expect(essaisRates([e(true), e(false)])).toBe(0);
    expect(essaisRates([])).toBe(0);
  });
});

describe("lien de connexion signé", () => {
  it("un lien valide donne la créatrice", async () => {
    const j = await signerLien(SECRET, ID, now);
    expect(await lireLien(SECRET, j, now + JOUR_MS)).toEqual({ ok: true, creatorId: ID, iat: now });
    expect(urlLien(j)).toBe(`https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/ig-callback?lien=${j}`);
  });
  it("refusé après 7 jours, ou daté dans le futur", async () => {
    const j = await signerLien(SECRET, ID, now);
    expect(await lireLien(SECRET, j, now + LIEN_IG_TTL_MS + 1)).toEqual({ ok: false, raison: "expire", creatorId: ID });
    const futur = await signerLien(SECRET, ID, now + JOUR_MS);
    expect((await lireLien(SECRET, futur, now)).ok).toBe(false);
  });
  it("refusé si la signature ou la créatrice ne colle pas", async () => {
    const j = await signerLien(SECRET, ID, now);
    expect(await lireLien("autre-secret", j, now)).toEqual({ ok: false, raison: "signature" });
    const [p, s] = j.split(".");
    const autre = btoa(JSON.stringify({ k: "ig-lien", c: "00000000-0000-4000-8000-000000000002", iat: now })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(await lireLien(SECRET, `${autre}.${s}`, now)).toEqual({ ok: false, raison: "signature" });
    expect(await lireLien(SECRET, `${p}.${s}x`, now)).toMatchObject({ ok: false });
  });
  it("un autre jeton signé avec le même secret (state OAuth) n'est pas un lien", async () => {
    const enc = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const p = enc({ origin: "https://app.ttpcreators.pro/", nonce: "n", iat: now, sub: ID });
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(p)));
    const s = btoa(String.fromCharCode(...sig)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(await lireLien(SECRET, `${p}.${s}`, now)).toEqual({ ok: false, raison: "forme" });
  });
  it("forme invalide", async () => {
    expect(await lireLien(SECRET, "", now)).toEqual({ ok: false, raison: "forme" });
    expect(await lireLien(SECRET, "a.b.c", now)).toEqual({ ok: false, raison: "forme" });
    expect(await lireLien("", "a.b", now)).toEqual({ ok: false, raison: "forme" });
    await expect(signerLien(SECRET, "pas-un-uuid", now)).rejects.toThrow();
  });
});

describe("message brut de Meta", () => {
  it("une ligne, sans jeton ni clé", () => {
    expect(messageBrut("a\n b")).toBe("a b");
    expect(messageBrut("https://x?access_token=ABC&client_secret=XYZ&code=123")).toBe("https://x?access_token=…&client_secret=…&code=…");
    expect(messageBrut({ error_message: "x" })).toBe('{"error_message":"x"}');
    expect(messageBrut("y".repeat(900)).length).toBe(400);
  });
});

describe("page de fin du lien (public/instagram-relie)", () => {
  it("affiche les mêmes messages que l'espace créatrice", () => {
    const html = readFileSync(new URL("../../../public/instagram-relie/index.html", import.meta.url), "utf8");
    for (const r of RAISONS) {
      expect(html).toContain(`${r}: ["${MESSAGES_RAISON[r].titre}", "${MESSAGES_RAISON[r].texte}"]`);
    }
  });
});

describe("resumeJeton (diagnostic des permissions accordées)", () => {
  it("liste chaque permission avec le nombre d'objets, sans le jeton", () => {
    const r = resumeJeton({
      data: {
        type: "SYSTEM_USER",
        is_valid: true,
        scopes: ["instagram_basic", "instagram_manage_insights", "business_management"],
        granular_scopes: [
          { scope: "instagram_basic", target_ids: [] },
          { scope: "business_management", target_ids: ["1"] },
        ],
      },
    });
    expect(r).toBe("jeton SYSTEM_USER valide · instagram_basic (0 objet), business_management (1 objet), instagram_manage_insights");
  });
  it("dit quand la réponse est illisible ou sans permission", () => {
    expect(resumeJeton(null)).toBe("debug_token illisible");
    expect(resumeJeton({ error: { message: "x" } })).toBe("debug_token illisible");
    expect(resumeJeton({ data: { type: "USER", is_valid: false } })).toBe("jeton USER INVALIDE · aucune permission");
  });
});

describe("jeton utilisateur (Pages → compte Instagram)", () => {
  it("typeJeton lit le type, en majuscules", () => {
    expect(typeJeton({ data: { type: "user" } })).toBe("USER");
    expect(typeJeton(null)).toBe("");
  });
  it("comptesDesPages garde les Pages reliées à un Instagram pro, avec leur jeton", () => {
    const r = comptesDesPages({
      data: [
        { access_token: "page-a", instagram_business_account: { id: "17841", username: "compte_test" } },
        { access_token: "page-b" },
        { instagram_business_account: { id: "17842", username: "sans_jeton" } },
      ],
    });
    expect(r).toEqual([{ id: "17841", username: "compte_test", pageToken: "page-a" }]);
    expect(comptesDesPages({ error: { message: "x" } })).toEqual([]);
  });
});

describe("idUtilisateurDebug (identifiant Facebook pour les rappels de Meta)", () => {
  it("lit data.user_id, texte ou nombre", () => {
    expect(idUtilisateurDebug({ data: { type: "USER", user_id: "1234567890" } })).toBe("1234567890");
    expect(idUtilisateurDebug({ data: { user_id: 42 } })).toBe("42");
  });
  it("rend \"\" si absent ou étrange", () => {
    expect(idUtilisateurDebug({ data: {} })).toBe("");
    expect(idUtilisateurDebug({ data: { user_id: "12 OR 1=1" } })).toBe("");
    expect(idUtilisateurDebug(null)).toBe("");
    expect(idUtilisateurDebug({ error: { message: "x" } })).toBe("");
  });
});

describe("ligneConnexionIg : l'état lu dans fiche_createur, sans créer de lien", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  const link = { username: "exemple", expires: "2027-02-15T00:00:00Z" };
  it("dit connecté, pas connecté, expiré, bientôt expiré ou refusé par Meta", () => {
    expect(ligneConnexionIg({ link, insightsWhy: null }, now)).toBe("Connexion Instagram : connecté");
    expect(ligneConnexionIg({ link: null }, now)).toBe("Connexion Instagram : pas connecté");
    expect(ligneConnexionIg(null, now)).toBe("Connexion Instagram : pas connecté");
    expect(ligneConnexionIg({ link, insightsWhy: "jeton" }, now)).toContain("expirée");
    expect(ligneConnexionIg({ link: { expires: "2026-12-24T12:00:00Z" } }, now)).toContain("expire dans 3 j");
    expect(ligneConnexionIg({ link, insightsWhy: "insights" }, now)).toContain("Meta refuse les statistiques");
  });
  it("dit pourquoi le dernier essai a raté et quoi faire, seulement si le compte n'est pas relié", () => {
    const rate = { at: "2026-12-22T11:23:26Z", ok: false, raison: "sans_compte", message: "pages vues : 0, avec Instagram : 0" };
    const l = ligneConnexionIg({ link: null }, now, rate);
    expect(l).toContain("pas connecté, dernier essai raté le 22/12/2026");
    expect(l).toContain("12:23");
    expect(l).toContain("aucune page Facebook partagée");
    expect(ligneConnexionIg({ link, insightsWhy: null }, now, rate)).toBe("Connexion Instagram : connecté");
    expect(ligneConnexionIg(null, now, { at: rate.at, ok: true })).toBe("Connexion Instagram : pas connecté");
  });
});

describe("lienDuCompte : creators.ig.link suit ig_accounts", () => {
  const compte = { username: "exemple", connected_at: "2026-11-26T17:42:00Z", expires_at: null };
  it("remet le lien effacé d'un compte relié, et la fiche dit de reconnecter si Meta refuse", () => {
    const link = lienDuCompte(null, compte);
    expect(link).toEqual({ username: "exemple", at: "2026-11-26T17:42:00Z", expires: null });
    expect(ligneConnexionIg({ link, insightsWhy: "insights" })).toContain("à reconnecter avec un lien neuf");
  });
  it("garde le reste du lien et prend la date du jeton", () => {
    expect(lienDuCompte({ username: "avant", note: 1 }, { ...compte, expires_at: "2027-02-01T00:00:00Z" })).toEqual({ username: "exemple", note: 1, at: compte.connected_at, expires: "2027-02-01T00:00:00Z" });
  });
  it("plus de compte : plus de lien", () => {
    expect(lienDuCompte({ username: "avant" }, null)).toBeNull();
  });
});

describe("sans_compte : pages vues au retour (22/12/2026)", () => {
  const base = "aucun compte Instagram professionnel relié à une Page partagée pendant la connexion";
  it("compte les pages et celles qui ont un Instagram pro", () => {
    expect(comptePages({ data: [] })).toEqual({ pages: 0, avecIg: 0 });
    expect(comptePages(null)).toEqual({ pages: 0, avecIg: 0 });
    expect(comptePages({ data: [{ access_token: "x" }, { access_token: "y", instagram_business_account: { id: "17" } }] })).toEqual({ pages: 2, avecIg: 1 });
  });
  it("garde la raison sans_compte avec la note des pages", () => {
    expect(raisonEchec("profil", `${base} · ${notePages({ pages: 0, avecIg: 0 })} · jeton USER valide`)).toBe("sans_compte");
  });
  it("dit ce qui manque : aucune page, ou page sans Instagram", () => {
    expect(precisionSansCompte(`${base} · ${notePages({ pages: 0, avecIg: 0 })}`)).toContain("aucune page Facebook partagée");
    expect(precisionSansCompte(`${base} · ${notePages({ pages: 2, avecIg: 0 })}`)).toContain("2 pages Facebook partagées, mais aucune reliée");
    expect(precisionSansCompte(`${base} · ${notePages({ pages: 1, avecIg: 0 })}`)).toContain("1 page Facebook partagée, mais");
    expect(precisionSansCompte(base)).toBeNull();
    expect(precisionSansCompte(null)).toBeNull();
  });
  it("l'action de l'agence suit la précision, sans testeur (accès avancé validé)", () => {
    const a = actionAgence("sans_compte", "@compte_test", `${base} · ${notePages({ pages: 0, avecIg: 0 })}`);
    expect(a).toContain("aucune page Facebook partagée");
    expect(a).toContain("renvoie-lui le lien");
    expect(a).not.toContain("testeur");
    expect(actionAgence("sans_compte")).not.toContain("testeur");
  });
});
