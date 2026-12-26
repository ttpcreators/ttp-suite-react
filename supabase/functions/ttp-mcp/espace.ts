// ============================================================================
// ttp-mcp/espace.ts : l'espace et l'alias d'un nouveau créateur, d'un seul geste (demande de Marc,
// 26 décembre 2026). Outil `creer_espace_createur`, fondateurs seulement, ouvert à Alfred sans
// carte de validation. Ce qui le tient :
//   • la fiche existe et elle est active : une fiche se crée par Marc, ou par Alfred après son oui
//     (TABLES_A_VALIDER, _shared/verrouAgent.ts) ;
//   • l'adresse de connexion est celle de la fiche, jamais un paramètre ;
//   • un seul compte par créateur ; un compte qui existe n'est jamais changé : ni mot de passe,
//     ni adresse, ni rôle. Le rôle créé est toujours « creator » ;
//   • aucun mot de passe n'est rendu, écrit ou envoyé : le créateur choisit le sien
//     (« Mot de passe oublié ? ») ;
//   • l'alias vient de son nom ou de son @, et n'est rangé dans l'app qu'une fois créé dans Google.
// L'outil se relance sans risque : il ne fait que ce qui manque.
// Règles pures : _shared/espaceCreateur.ts. Google : _shared/aliasGoogle.ts.
// ============================================================================

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import type { AdminTool } from "./admin.ts";
import { readAppState } from "../_shared/appState.ts";
import { assurerEnvoi, assurerReception, phraseReception } from "../_shared/aliasGoogle.ts";
import { rattachementCreateur } from "../_shared/comptes.ts";
import { titleCase } from "../_shared/controle.ts";
import { adresseAcces, choisirAlias, motDePasseInconnu, premierePorte, type FicheAcces } from "../_shared/espaceCreateur.ts";
import { APP_ORIGIN } from "../_shared/lienApp.ts";
import { nomDuRoster } from "../_shared/nomRoster.ts";
import { str } from "../_shared/texteSur.ts";

type Fiche = FicheAcces & { name: string };
type Reglage = { creator: string; alias: string | null; aliases?: string[] | null; enabled: boolean | null };
const ok = (text: string) => ({ text });
const fail = (text: string) => ({ text, isError: true });
const DOMAINE = (Deno.env.get("AGENCY_MAIL_DOMAIN") ?? "ttpcreators.pro").trim().toLowerCase();
const inactif = (f: FicheAcces) => String(f.status ?? "").trim().toLowerCase() === "inactif";

const MANQUE = {
  vide: "sa fiche n'a pas d'email. Demande à Marc son email perso (ou reprends le dans le message du créateur), range le dans sa fiche, puis relance l'outil.",
  agence: `sa fiche n'a qu'une adresse @${DOMAINE} : le mail pour choisir son mot de passe arriverait chez l'agence. Il faut son email perso dans sa fiche.`,
  invalide: "l'email de sa fiche est mal écrit : corrige le, puis relance l'outil.",
} as const;

/** Le compte de connexion : créé, déjà là, ou ce qui manque. */
async function acces(sb: SupabaseClient, f: Fiche): Promise<string> {
  const { data: relies, error } = await sb.from("profiles").select("user_id").eq("role", "creator").eq("creator_name", f.name);
  if (error) return "✗ Accès : lecture des comptes impossible, réessaie dans un instant.";
  const a = adresseAcces(f, DOMAINE);
  if (rattachementCreateur(f.name, true, (relies ?? []).length) === "createur_deja_relie") {
    // Le lien compte → créateur passe par le nom : le compte d'un ancien créateur du même nom
    // compterait. L'adresse est donc dite, avec un signe si ce n'est pas celle de la fiche.
    const comptes = await Promise.all((relies ?? []).map((p) => sb.auth.admin.getUserById(String(p.user_id)).then((r) => String(r.data?.user?.email ?? "").toLowerCase(), () => "")));
    const vus = comptes.filter(Boolean);
    const autre = "email" in a && vus.length > 0 && !vus.includes(a.email);
    return `✓ Accès : déjà créé${vus.length ? ` avec ${vus.join(" et ")}` : ""} (rien changé).${autre ? ` ⚠ Ce n'est pas l'adresse de sa fiche (${a.email}) : Marc vérifie que ce compte est bien le sien (Réglages › Accès).` : ""}`;
  }
  if ("manque" in a) return `✗ Accès PAS créé : ${MANQUE[a.manque]}`;

  const { data, error: refus } = await sb.auth.admin.createUser({
    email: a.email, password: motDePasseInconnu(), email_confirm: true, user_metadata: { creator_name: f.name },
  });
  if (refus || !data?.user) {
    return /registered|exists|already/i.test(String(refus?.message ?? ""))
      ? `✗ Accès PAS créé : ${a.email} a déjà un compte dans l'app (un autre créateur, ou l'équipe). Marc regarde dans Réglages › Accès.`
      : "✗ Accès PAS créé : la création du compte a échoué, réessaie dans quelques minutes.";
  }
  // Le rôle et le rattachement se fixent ici, côté serveur (comme create-access). Raté : le compte
  // qu'on vient de créer est retiré, sinon il resterait sans fiche et bloquerait l'essai suivant.
  const { error: profil } = await sb.from("profiles").upsert(
    { user_id: data.user.id, role: "creator", creator_name: f.name, agency_role: "member" }, { onConflict: "user_id" },
  );
  if (profil) {
    const { error: retrait } = await sb.auth.admin.deleteUser(data.user.id);
    return `✗ Accès PAS créé : le profil n'a pas été enregistré${retrait ? ", et le compte vide est à supprimer par Marc dans Supabase" : ", rien n'est resté"}. Réessaie.`;
  }
  const liste = await noterDansAcces(sb, a.email, f.name);
  return `✓ Accès créé avec ${a.email}.${liste ? "" : " (Il n'apparaît pas encore dans la page Accès, mais il marche.)"}\n  ${premierePorte(a.email, APP_ORIGIN)}`;
}

/** La liste de la page Accès (blob `accessAccounts`, jamais de mot de passe) : une ligne ajoutée sous verrou (app_state_list). */
async function noterDansAcces(sb: SupabaseClient, email: string, creator: string): Promise<boolean> {
  try {
    const deja = ((await readAppState(sb)).accessAccounts as { email?: string }[] | undefined) ?? [];
    if (Array.isArray(deja) && deja.some((x) => String(x?.email ?? "").toLowerCase() === email)) return true;
    const { error } = await sb.rpc("app_state_list", { p_key: "accessAccounts", p_upsert: [{ email, role: "creator", creator, cloud: "ok" }], p_remove: [], p_prepend: true });
    return !error;
  } catch {
    return false;
  }
}

/** L'alias : Google d'abord, l'app ensuite (une adresse qui n'existe pas ferait rebondir les mails des marques). */
async function alias(sb: SupabaseClient, f: Fiche, reglages: Reglage[], demande: string): Promise<string> {
  const sien = reglages.find((r) => r.creator === f.name);
  const actuel = String(sien?.alias ?? "").trim().toLowerCase();
  let adresse = actuel;
  if (actuel) {
    if (!actuel.endsWith(`@${DOMAINE}`)) return `✓ Alias : ${actuel}, une adresse hors de Google de l'agence (rien changé).`;
    if (demande && demande !== actuel && demande !== actuel.split("@")[0]) return `✗ Alias : ce créateur a déjà ${actuel}. Le changer casserait les échanges en cours : Marc le fait dans sa fiche › Mails.`;
  } else {
    const pris = reglages.filter((r) => r.creator !== f.name).flatMap((r) => [r.alias ?? "", ...(r.aliases ?? [])]);
    const c = choisirAlias(f, DOMAINE, pris, demande);
    if ("refus" in c) return `✗ Alias PAS créé : ${c.refus}`;
    adresse = c.alias;
  }

  const recu = await assurerReception(adresse);
  if (!recu.ok) {
    return actuel ? `✗ Alias ${adresse} : rangé dans l'app, mais pas vérifié dans Google, car ${phraseReception(recu.raison, adresse, recu.detail)}.` : `✗ Alias PAS créé (${adresse}) : ${phraseReception(recu.raison, adresse, recu.detail)}.`;
  }
  if (!actuel) {
    // Réglage neuf : sa section Mails s'ouvre (elle n'y voit que les fils de SON alias). Un réglage
    // qui existait sans alias garde son choix ouvert ou coupé.
    const { error } = await sb.from("creator_mail_settings").upsert(
      { creator: f.name, alias: adresse, ...(sien ? {} : { enabled: true }), updated_at: new Date().toISOString() }, { onConflict: "creator" },
    );
    if (error) return `✗ Alias ${adresse} créé dans Google, mais pas rangé dans l'app${error.code === "P0001" ? ` : ${error.message}` : ""}. Relance l'outil.`;
  }
  const envoi = await assurerEnvoi(adresse, titleCase(f.name));
  const suite = {
    pret: "On peut écrire en son nom depuis talent@.",
    attente: "Google attend une confirmation pour écrire en son nom : Marc ouvre talent@ › Paramètres › Comptes.",
    droit: "Écrire en son nom : pas encore possible, le droit manque dans admin.google.com (docs/ALIAS-GOOGLE.md, étape 2). Recevoir marche.",
    a_finir: "Écrire en son nom : pas encore prêt (un alias neuf met de quelques minutes à 24 h à être connu de Gmail). Relance l'outil plus tard.",
  }[envoi.etat];
  return `✓ Alias ${adresse} : ${recu.neuf ? "créé, ses mails arrivent dans talent@" : "en place dans Google"}. ${suite}`;
}

async function lire(sb: SupabaseClient): Promise<{ fiches: Fiche[]; reglages: Reglage[] } | null> {
  const [c, r] = await Promise.all([
    sb.from("creators").select("name, status, email, email_pro, handle").order("sort_order"),
    sb.from("creator_mail_settings").select("creator, alias, aliases, enabled"),
  ]);
  return c.error || r.error ? null : { fiches: (c.data ?? []) as Fiche[], reglages: (r.data ?? []) as Reglage[] };
}

/** Qui a quoi : une ligne par créateur à qui il manque quelque chose. */
async function etat(sb: SupabaseClient, fiches: Fiche[], reglages: Reglage[]): Promise<string> {
  const { data, error } = await sb.from("profiles").select("creator_name").eq("role", "creator");
  if (error) return "";
  const avec = new Set((data ?? []).map((p) => String(p.creator_name ?? "")));
  const lignes = fiches.filter((f) => !inactif(f)).flatMap((f) => {
    const a = adresseAcces(f, DOMAINE);
    const manque = [
      avec.has(f.name) ? "" : `accès${"manque" in a ? " (email perso absent de sa fiche)" : ""}`,
      reglages.some((r) => r.creator === f.name && String(r.alias ?? "").trim()) ? "" : "alias",
    ].filter(Boolean);
    return manque.length ? [`- ${titleCase(f.name)} : il manque ${manque.join(" et ")}`] : [];
  });
  return lignes.length ? ["# Espaces à compléter", ...lignes, "", "creer_espace_createur fait les deux d'un coup, créateur par créateur."].join("\n") : "Chaque créateur actif a son accès et son alias.";
}

const creerEspaceCreateur: AdminTool = {
  name: "creer_espace_createur",
  title: "Créer l'espace et l'alias d'un créateur",
  description:
    `Donne à un créateur du roster son accès à l'espace créateur ET son alias mail (prenomnom@${DOMAINE}, créé dans Google Workspace sur talent@), d'un seul geste. Sa fiche doit exister et porter son email perso : c'est avec lui qu'il se connecte. Ne donne aucun mot de passe : le créateur choisit le sien avec « Mot de passe oublié ? » (la marche à suivre est rendue, à mettre dans son message de bienvenue). Relançable : ne fait que ce qui manque, ne change jamais un compte ni un alias existant. Répare aussi l'envoi au nom d'un alias déjà rangé. Qui n'a pas encore le sien : espaces_createurs.`,
  inputSchema: {
    type: "object",
    properties: {
      createur: { type: "string", description: "Nom du créateur, tel qu'au roster" },
      alias: { type: "string", description: "Facultatif : un autre alias que prenomnom, tiré de son nom ou de son @ (ex. prenom)" },
      faire: { type: "string", enum: ["tout", "acces", "alias"], description: "tout (défaut), acces seulement, ou alias seulement" },
    },
    required: ["createur"],
    additionalProperties: false,
  },
  write: true,
  founder: true,
  run: async (sb, _c, a) => {
    const lu = await lire(sb);
    if (!lu) return fail("Lecture du roster impossible : réessaie dans un instant.");
    const r = nomDuRoster(str(a.createur, 80), lu.fiches.map((f) => f.name));
    if (!r || "erreur" in r) return fail(`${r && "erreur" in r ? r.erreur : "Créateur manquant."} Crée d'abord sa fiche.`);
    const f = lu.fiches.find((x) => x.name === r.nom) as Fiche;
    if (inactif(f)) return fail(`${titleCase(f.name)} est inactif au roster : rien n'est créé.`);
    const faire = str(a.faire, 10) || "tout";
    const faits: string[] = [];
    if (faire !== "alias") faits.push(await acces(sb, f));
    if (faire !== "acces") faits.push(await alias(sb, f, lu.reglages, str(a.alias, 80).toLowerCase()));
    const texte = [`# ${titleCase(f.name)}`, ...faits].join("\n");
    // Rien n'a abouti : une erreur, pour que l'agent ne l'annonce pas comme fait.
    return faits.some((x) => x.startsWith("✓")) ? ok(texte) : fail(texte);
  },
};

const espacesCreateurs: AdminTool = {
  name: "espaces_createurs",
  title: "Espaces et alias qui manquent",
  description: "Les créateurs actifs à qui il manque l'accès à l'espace créateur ou l'alias mail, et pourquoi (email perso absent de la fiche). Lecture seule.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  founder: true,
  run: async (sb) => {
    const lu = await lire(sb);
    const t = lu ? await etat(sb, lu.fiches, lu.reglages) : "";
    return t ? ok(t) : fail("Lecture impossible : réessaie dans un instant.");
  },
};

export const ESPACE_TOOLS: AdminTool[] = [espacesCreateurs, creerEspaceCreateur];
