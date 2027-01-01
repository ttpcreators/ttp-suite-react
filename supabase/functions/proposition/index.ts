// ============================================================================
// proposition/index.ts : la page de vente privée d'une marque (app.ttpcreators.pro/proposition/).
// ----------------------------------------------------------------------------
// GET  ?p=<lien> → { page } : la version mise en ligne, champ par champ (pagePublique). Lien
//        inconnu, brouillon, coupé ou expiré : la même réponse 404, pour ne rien apprendre.
//        Lire la page ne compte RIEN et ne prévient personne.
// POST { p, type } →
//   « ouverture » : seulement après le « oui » du visiteur sur la page (EDPB, lignes directrices
//        2/2023, § 49 à 51 ; CNIL, recommandation du 12 mars 2026). Une par demi-heure au plus.
//        Depuis le 1er janvier 2027 (Gianni et Marc), un lien venu d'un mail porte le code du contact (`c`) :
//        son ouverture est comptée sans question, et la page dit comment refuser (docs/suivi-liens.md).
//   « retrait »   : il change d'avis : les ouvertures comptées sont effacées, le contact n'est plus suivi.
//   « choix »     : une intention (ni commande, ni contrat). Montant recalculé ici ; s'il n'est plus
//        celui que la marque a vu, rien n'est gardé et la page se recharge.
//   « question »  : son texte, lu dans l'app.
//        Choix et question : Telegram de Marc, push de l'agence, une tâche, et Alfred est prévenu.
//        Le texte du visiteur ne va que dans l'app, jamais dans une notification.
// Aucune adresse IP, aucun appareil, aucun cookie : ni gardés, ni écrits dans les journaux.
// AUTH : verify_jwt = false (page publique). Garde-fous : CORS app seulement, lien au hasard (48 bits, page fermée après sa date), piège
// à robots, un envoi = une ligne (proposition_id, cle), plafonds par page et par jour.
// Règles : _shared/pageVente.ts. Page : public/proposition/.
// ============================================================================

import { getServiceClient } from "../_shared/google.ts";
import { APP_ORIGIN, ligneOuvrir } from "../_shared/lienApp.ts";
import { PLAFONDS, alerte, cleOuverture, etatPage, lireEnvoi, lireLien, lirePage, montant, pagePublique, type Envoi } from "../_shared/pageVente.ts";
import { makePayload, pushReady, sendTo } from "../_shared/push.ts";
import { couper } from "../_shared/texteSur.ts";
import { envoyerAlerte } from "../_shared/validationBot.ts";

const ORIGINES = [APP_ORIGIN, "http://localhost:5173", "http://localhost:4173"];
const jourParis = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
type Sb = ReturnType<typeof getServiceClient>;
type Ligne = { id: string; marque: string; publie: unknown; publie_le: string | null; coupe_le: string | null };

async function lire(sb: Sb, jeton: string): Promise<Ligne | null | "panne"> {
  const l = lireLien(jeton);
  if (!l) return null;
  const q = sb.from("propositions").select("id, marque, publie, publie_le, coupe_le");
  // Lien court : le début du jeton, qui n'est fait que de 0-9 et a-f.
  const { data, error } = await ("jeton" in l ? q.eq("jeton", l.jeton) : q.like("jeton", `${l.debut}%`)).maybeSingle();
  if (error) return "panne";
  return data && etatPage(data as Ligne, jourParis()) === "en_ligne" ? (data as Ligne) : null;
}

/** Marc et Alfred sont prévenus. Rien ici ne fait échouer ce que la marque vient de faire. */
async function prevenir(sb: Sb, l: Ligne, e: Envoi, texte: string, tache: { text: string; descr: string } | null) {
  const lien = `/?open=view&view=pagesvente&item=${l.id}`;
  await Promise.allSettled([
    envoyerAlerte(`${texte}\n${ligneOuvrir(lien)}`),
    pushReady()
      ? sendTo(sb, { agency: true }, makePayload({ kind: "team", title: `Page de vente : ${couper(l.marque, 60)}`, body: e.type === "ouverture" ? "La marque a ouvert sa page." : e.type === "choix" ? "La marque a choisi une formule." : "La marque pose une question.", url: lien, tag: `ttp-page-${l.id}` }))
      : Promise.resolve(),
    sb.schema("agent").from("evenements").insert({ type: "page_vente", cible: couper(l.marque, 120), detail: couper(texte, 300), lien, silencieux: e.type === "ouverture" }),
    (async () => {
      if (!tache) return;
      const { data } = await sb.from("todos").select("id").eq("text", tache.text).or("done.is.null,done.eq.false").limit(1);
      if (!data?.length) await sb.from("todos").insert({ ...tache, priority: "haute", due: jourParis(), done: false });
    })(),
  ]);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  const entetes: Record<string, string> = {
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
    ...(origin && ORIGINES.includes(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
  };
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...entetes, "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: entetes });
  if (origin && !ORIGINES.includes(origin)) return json({ error: "origin" }, 403);
  const sb = getServiceClient();

  if (req.method === "GET") {
    const jeton = new URL(req.url).searchParams.get("p") ?? "";
    const l = await lire(sb, jeton);
    if (l === "panne") return json({ error: "indisponible" }, 503);
    return l ? json({ page: pagePublique(lirePage(l.publie)) }) : json({ error: "fermee" }, 404);
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const brut = await req.text();
  if (brut.length > 8000) return json({ error: "taille" }, 413);
  let corps: unknown = null;
  try { corps = JSON.parse(brut); } catch { /* lireEnvoi refuse */ }
  const lu = lireEnvoi(corps);
  if ("robot" in lu) return json({ ok: true });
  if ("erreur" in lu) return json({ error: lu.erreur }, 400);
  const { e } = lu;
  const l = await lire(sb, lu.jeton);
  if (l === "panne") return json({ error: "indisponible" }, 503);
  if (!l) return json({ error: "fermee" }, 404);

  const suivi = () => sb.from("propositions_suivi");
  // Le contact, pas seulement la page : sans réponse de la base, la page continue comme avant.
  const page12 = `proposition/${lu.jeton.length === 64 ? lu.jeton.slice(0, 12) : lu.jeton.slice(-12)}`;
  if (e.type === "ouverture" && e.suivi) await sb.rpc("lien_ouvert", { p_code: e.suivi, p_page: page12 });
  if (e.type === "retrait") {
    if (e.suivi) {
      const { error: eR } = await sb.rpc("lien_refus", { p_code: e.suivi });
      if (eR) return json({ error: "indisponible" }, 503);
    }
    const { error } = await suivi().delete().eq("proposition_id", l.id).eq("type", "ouverture");
    return error ? json({ error: "indisponible" }, 503) : json({ ok: true });
  }

  const page = pagePublique(lirePage(l.publie));
  const m = e.type === "choix" ? montant(page, e.createur, e.formule, e.options) : null;
  if (e.type === "choix" && (!m || m.total !== e.total)) return json({ error: "change" }, 409);

  const { count, error: eC } = await suivi().select("id", { count: "exact", head: true }).eq("proposition_id", l.id).eq("type", e.type).gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if (eC) return json({ error: "indisponible" }, 503);
  if ((count ?? 0) >= PLAFONDS[e.type]) return json({ error: "trop" }, 429);

  const qui = e.type === "choix" ? page.createurs.find((c) => c.cle === e.createur)!.nom : null;
  const formule = e.type === "choix" ? page.formules.find((f) => f.id === e.formule)!.nom : null;
  const { data: neuve, error } = await suivi().upsert({
    proposition_id: l.id, type: e.type, cle: e.type === "ouverture" ? cleOuverture(Date.now()) : `${e.type}:${e.envoi}`,
    createur: qui, formule, montant: m?.total ?? null, detail: m ? { base: m.base, options: m.options } : null,
    nom: e.type === "ouverture" ? null : e.nom || null, message: e.type === "question" ? e.message : null,
  }, { onConflict: "proposition_id,cle", ignoreDuplicates: true }).select("id");
  if (error) return json({ error: "indisponible" }, 503);
  if (!neuve?.length) return json({ ok: true }); // double clic, ou deux ouvertures dans la même demi-heure

  let texte: string;
  let tache: { text: string; descr: string } | null = null;
  if (e.type === "ouverture") {
    const { count: fois } = await suivi().select("id", { count: "exact", head: true }).eq("proposition_id", l.id).eq("type", "ouverture");
    texte = alerte("ouverture", l.marque, { fois: fois ?? 1 });
  } else if (e.type === "choix") {
    texte = alerte("choix", l.marque, { createur: qui!, formule: formule!, total: m!.total, options: m!.options.map((o) => o.nom) });
    tache = { text: `Devis : ${couper(l.marque, 80)}`, descr: `${texte}\nChoix fait sur la page de vente par (nom écrit par le visiteur) : ${e.nom}` };
  } else {
    texte = alerte("question", l.marque);
    tache = { text: `Répondre : ${couper(l.marque, 80)}`, descr: `${texte}\nTexte écrit par le visiteur${e.nom ? ` (${e.nom})` : ""} : ${e.message}` };
  }
  await prevenir(sb, l, e, texte, tache);
  return json({ ok: true });
});
