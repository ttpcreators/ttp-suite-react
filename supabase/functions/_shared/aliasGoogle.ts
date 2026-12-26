// ============================================================================
// _shared/aliasGoogle.ts : crée un alias d'adresse dans Google Workspace (26 décembre 2026).
// ----------------------------------------------------------------------------
// Deux gestes, tous deux par le compte de service (délégation de domaine, secret GMAIL_SA_KEY) :
//   1. l'alias reçoit : Admin SDK, users.aliases.insert sur la boîte talent@, au nom d'un
//      administrateur du domaine (secret GOOGLE_ADMIN_EMAIL, à défaut talent@) ;
//   2. l'agence écrit au nom du créateur : Gmail, settings.sendAs.create dans talent@.
// Droits à autoriser UNE fois par Marc dans admin.google.com (docs/ALIAS-GOOGLE.md). Un droit
// absent n'est pas une panne : la réponse dit lequel manque, rien d'autre n'est tenté.
// Ce fichier crée et lit. Il ne supprime ni ne change jamais un alias, un compte ou un réglage.
// ============================================================================

import { gfetch } from "./gfetch.ts";
import { serviceAccountToken, talentAddress } from "./gmailBox.ts";
import { findSendAs, usableSendAs, type RawSendAs } from "./sendAs.ts";

export const DROIT_ALIAS = "https://www.googleapis.com/auth/admin.directory.user.alias";
export const DROIT_ENVOI = "https://www.googleapis.com/auth/gmail.settings.sharing";
const DROIT_LECTURE = "https://www.googleapis.com/auth/gmail.readonly";
const ANNUAIRE = "https://admin.googleapis.com/admin/directory/v1/users";
const SEND_AS = "https://gmail.googleapis.com/gmail/v1/users/me/settings/sendAs";
/** Limite de Google : 30 alias par compte. */
export const MAX_ALIAS = 30;

export type RaisonGoogle = "droit" | "admin" | "api" | "pris" | "plein" | "boite" | "erreur";
export type EtatReception = { ok: true; neuf: boolean } | { ok: false; raison: RaisonGoogle; detail: string };
export type EtatEnvoi = "pret" | "attente" | "droit" | "a_finir";

type Deps = {
  jeton: (droit: string, sujet?: string) => Promise<string>;
  appel: (url: string, init?: RequestInit) => Promise<Response>;
  boite: string;
  admin: string;
};
const parDefaut = (): Deps => ({
  jeton: serviceAccountToken,
  // Une création n'est jamais rejouée en aveugle : relancer l'outil relit d'abord ce qui existe.
  appel: (url, init) => gfetch(url, init, { timeoutMs: 12_000, retries: init?.method === "POST" ? 0 : 1 }),
  boite: talentAddress(),
  admin: (Deno.env.get("GOOGLE_ADMIN_EMAIL") ?? "").trim().toLowerCase() || talentAddress(),
});

/** Pourquoi Google refuse, d'après sa réponse (Admin SDK). */
export function raisonGoogle(status: number, corps: unknown): RaisonGoogle {
  const t = JSON.stringify(corps ?? "").toLowerCase();
  if (status === 409 || /entity already exists|"duplicate"/.test(t)) return "pris";
  if (/accessnotconfigured|service_disabled|has not been used in project/.test(t)) return "api";
  if (/insufficient(permissions| authentication scopes)|access_token_scope_insufficient/.test(t)) return "droit";
  if (/limit ?exceeded|maximum number/.test(t) && status !== 429) return "plein";
  if (status === 403 || status === 401) return "admin";
  if (status === 404) return "boite";
  return "erreur";
}

const message = (status: number, corps: unknown) => `${status} ${String((corps as { error?: { message?: string } } | null)?.error?.message ?? "").slice(0, 200)}`.trim();
const enTetes = (jeton: string) => ({ Authorization: `Bearer ${jeton}`, "Content-Type": "application/json" });
/** Un jeton refusé : le droit n'est pas autorisé dans la délégation, ou l'administrateur désigné n'existe pas. */
const raisonJeton = (e: unknown): RaisonGoogle => {
  const m = String((e as Error)?.message ?? "");
  return m === "talent_droit_manquant" ? "droit" : m === "talent_non_configure" ? "boite" : m === "talent_jeton_echoue" ? "admin" : "erreur";
};

/** L'alias reçoit les mails dans talent@ : déjà là, ou créé. */
export async function assurerReception(alias: string, deps: Deps = parDefaut()): Promise<EtatReception> {
  if (!deps.boite) return { ok: false, raison: "boite", detail: "talent@ non configurée" };
  try {
    const jeton = await deps.jeton(DROIT_ALIAS, deps.admin);
    const url = `${ANNUAIRE}/${encodeURIComponent(deps.boite)}/aliases`;
    const lu = await deps.appel(url, { headers: enTetes(jeton) });
    const liste = await lu.json().catch(() => null);
    if (!lu.ok) return { ok: false, raison: raisonGoogle(lu.status, liste), detail: message(lu.status, liste) };
    const deja = ((liste as { aliases?: { alias?: string }[] } | null)?.aliases ?? []).map((a) => String(a.alias ?? "").toLowerCase());
    if (deja.includes(alias)) return { ok: true, neuf: false };
    if (deja.length >= MAX_ALIAS) return { ok: false, raison: "plein", detail: `${deja.length} alias sur ${MAX_ALIAS}` };
    const r = await deps.appel(url, { method: "POST", headers: enTetes(jeton), body: JSON.stringify({ alias }) });
    if (r.ok) return { ok: true, neuf: true };
    const corps = await r.json().catch(() => null);
    return { ok: false, raison: raisonGoogle(r.status, corps), detail: message(r.status, corps) };
  } catch (e) {
    return { ok: false, raison: raisonJeton(e), detail: String((e as Error)?.message ?? "").slice(0, 200) };
  }
}

/** L'agence peut écrire au nom de l'alias depuis talent@ (« Envoyer en tant que »). */
export async function assurerEnvoi(alias: string, nom: string, deps: Deps = parDefaut()): Promise<{ etat: EtatEnvoi; detail: string }> {
  const lire = async () => {
    const r = await deps.appel(SEND_AS, { headers: enTetes(await deps.jeton(DROIT_LECTURE)) });
    return r.ok ? (((await r.json().catch(() => null)) as { sendAs?: RawSendAs[] } | null)?.sendAs ?? []) : [];
  };
  const etatDe = (l: RawSendAs[]): EtatEnvoi | null =>
    findSendAs(usableSendAs(l), alias) ? "pret" : l.some((x) => String(x.sendAsEmail ?? "").toLowerCase() === alias) ? "attente" : null;
  try {
    const avant = etatDe(await lire());
    if (avant) return { etat: avant, detail: "" };
    const r = await deps.appel(SEND_AS, {
      method: "POST",
      headers: enTetes(await deps.jeton(DROIT_ENVOI)),
      body: JSON.stringify({ sendAsEmail: alias, displayName: nom, treatAsAlias: true }),
    });
    const corps = await r.json().catch(() => null);
    if (r.ok) return { etat: etatDe([corps as RawSendAs]) ?? "attente", detail: "" };
    // Déjà ajouté entre temps, ou alias tout neuf que Gmail ne connaît pas encore : on relit.
    const apres = etatDe(await lire());
    if (apres) return { etat: apres, detail: "" };
    return { etat: raisonGoogle(r.status, corps) === "droit" ? "droit" : "a_finir", detail: message(r.status, corps) };
  } catch (e) {
    return { etat: raisonJeton(e) === "droit" ? "droit" : "a_finir", detail: String((e as Error)?.message ?? "").slice(0, 200) };
  }
}

/** Le refus de Google en français simple, avec le geste qui le règle. */
export function phraseReception(raison: RaisonGoogle, alias: string, detail: string): string {
  switch (raison) {
    case "droit": return `le droit de créer des alias n'est pas encore donné à l'app dans admin.google.com (une seule fois, par Marc : docs/ALIAS-GOOGLE.md, étape 2)`;
    case "admin": return `Google demande qu'un administrateur du domaine soit désigné (secret GOOGLE_ADMIN_EMAIL, par Marc : docs/ALIAS-GOOGLE.md, étape 3)`;
    case "api": return `l'API « Admin SDK » n'est pas activée dans Google Cloud (une seule fois, par Marc : docs/ALIAS-GOOGLE.md, étape 1)`;
    case "pris": return `${alias} est déjà utilisé dans Google par un autre compte ou un groupe`;
    case "plein": return `la boîte talent@ a atteint la limite de Google (${MAX_ALIAS} alias)`;
    case "boite": return `la boîte talent@ n'est pas reliée à l'app`;
    default: return `Google n'a pas répondu comme prévu (${detail || "sans détail"}) : réessaie dans quelques minutes`;
  }
}
