// ============================================================================
// alfred-pont/ordre.ts : un ordre de Marc, écrit ou dit en vocal, vaut son « oui » (1er janvier 2027).
// L'iMac envoie ses mots (telegram.mjs : ses messages à lui, jamais un transfert, une citation ou
// Alfred) ; _shared/ordreMarc.ts les lit et choisit les cartes. Ici, la base : ce qui attend, la même
// validation que ses boutons (agent.valider_par_telegram), « stop », et une ligne de réponse.
// Deux mails pour un nom, un nom qui ressemble : une question courte, et sa réponse suffit (« la
// relance », « les deux », « oui »). Un doute, un nom inconnu, un « mais » : { fait: false }, le message
// va à Alfred comme avant.
// ============================================================================

import { estProspection, prochainMatin, programmePlusTard } from "../_shared/envoisValides.ts";
import { CARTE, choisir, estOui, lireChoix, lireOrdre, lireStop, texteFait, texteStop, viseesParStop, type Carte, type Dernier, type Stop } from "../_shared/ordreMarc.ts";
import { str } from "../_shared/texteSur.ts";
import { annulerValidations, decider, mailsAConfirmer, majMessageGroupe, rafraichirTout, reveillerEnvois, validerPlusieurs, type LigneGroupe } from "../_shared/validationBot.ts";

type Sb = Parameters<typeof validerPlusieurs>[0];
export type ReponseOrdre = {
  fait: boolean;
  /** La ligne pour Marc. */
  texte?: string;
  /** Une question, ou ce que les cartes du groupe ne disent pas : à écrire même dans le groupe. */
  important?: boolean;
  /** Son message demande aussi autre chose : Alfred le reçoit, avec ce qui est déjà fait. */
  reste?: boolean;
  /** Les textes WhatsApp que l'iMac peut laisser partir. */
  whatsapp?: string[];
  /** Ceux qu'il venait de confirmer et que son « stop » arrête. */
  arreter?: string[];
  /** La ligne est une question : l'iMac la garde, et la réponse de Marc revient avec (corps.choix). */
  choix?: { ids: string[]; oui: boolean; demain: boolean };
};

/** « Stop » arrête ce qu'il a validé dans les trois minutes d'avant. */
const STOP_MS = 3 * 60_000;
/** Relevé plus tard (coupure de l'iMac) : la situation a changé, Alfred le lit. */
const PERIME_MS = 15 * 60_000;

/** Les textes WhatsApp que l'iMac annonce (son nom et son heure, jamais son contenu). */
const textes = (v: unknown, at: number): Carte[] => (Array.isArray(v) ? v : []).slice(0, 40)
  .map((x: Record<string, unknown>) => ({ id: str(x?.id, 12), type: "whatsapp", cible: str(x?.qui, 80), cree_le: new Date(Number(x?.at) || 0).toISOString() }))
  .filter((x) => /^[a-z0-9]{6,12}$/.test(x.id) && x.cible && Date.parse(x.cree_le) <= at + 1000);

/** « Stop » : ce qu'il vise parmi ce qui part. null : rien à arrêter. */
async function arreter(sb: Sb, stop: Stop, confirmes: Carte[], at: number, maintenant: number): Promise<ReponseOrdre | null> {
  const part = (c: LigneGroupe) => c.statut === "valide" && !programmePlusTard(c, maintenant) && !estProspection(c.contexte);
  let messages: Carte[] = [], autres = 0, inconnu = false;
  const { annules, tropTard } = await annulerValidations(sb, { depuis: at - STOP_MS }, (l) => {
    // « Non », « oups » : seulement ce qui part à cet instant. Plus tard, il parle d'autre chose.
    const lignes = stop.net ? l : l.filter(part), envois = stop.net ? confirmes : confirmes.filter((c) => at - Date.parse(c.cree_le) < STOP_MS);
    const partent = [...(lignes as Carte[]), ...envois], vises = viseesParStop(stop, partent);
    // « Bloque Julie », et aucun envoi ne la concerne : tout s'arrête, et Alfred lit aussi sa phrase.
    inconnu = stop.noms.length > 0 && !viseesParStop({ ...stop, net: false }, partent).length;
    messages = envois.filter((c) => vises.includes(c));
    const rows = lignes.filter((c) => vises.includes(c as Carte));
    autres = lignes.filter((c) => part(c) && !rows.includes(c)).length + envois.length - messages.length;
    return rows;
  });
  const arretes = [...(annules as Carte[]), ...messages];
  const texte = texteStop(arretes, { tropTard: stop.net ? tropTard : 0, autres });
  if (!texte) return null;
  if (arretes.length) await noter(sb, `${arretes.length} ${arretes.length > 1 ? "envois arrêtés" : "envoi arrêté"} par « stop »`);
  return { fait: true, texte, important: true, reste: stop.reste || inconnu, arreter: messages.map((c) => c.id) };
}

const noter = (sb: Sb, detail: string) => sb.schema("agent").from("journal").insert({ action: "marc_ordre", detail });

/** Valide ces cartes comme le feraient ses boutons, et dit en une ligne ce qui part. */
async function valider(sb: Sb, cartes: Carte[], { demain, reste = false, restent = [], texte, carte, maintenant }: { demain: boolean; reste?: boolean; restent?: Carte[]; texte: string; carte: number | null; maintenant: number }): Promise<ReponseOrdre> {
  const mails = cartes.filter((x) => x.type === "brouillon_mail") as unknown as LigneGroupe[];
  const messages = cartes.filter((x) => x.type === "whatsapp");
  const actions = cartes.filter((x) => !mails.includes(x as never) && !messages.includes(x)) as unknown as LigneGroupe[];
  const matin = demain ? prochainMatin(new Date(maintenant)) : null;
  // Pour demain, seul un mail direct attend l'heure : le reste demande Alfred.
  if (matin && (actions.length || messages.length || mails.some((x) => estProspection(x.contexte)))) return { fait: false };

  const { valides, refus } = await validerPlusieurs(sb, mails, null, matin?.iso ?? null);
  const faites: LigneGroupe[] = [];
  for (const a of actions) {
    if (!(await decider(sb, a.id, true))?.ok) continue;
    faites.push(a);
    await majMessageGroupe(sb, a.telegram_message_id);
  }
  const tout = [...valides, ...faites];
  if (!tout.length && !messages.length) return { fait: false };
  if (tout.length) {
    if (!matin) reveillerEnvois();
    if (valides.length) await rafraichirTout(sb);
    await noter(sb, `« ${texte.slice(0, 200)} » : ${tout.length} ${tout.length > 1 ? "cartes validées" : "carte validée"}`);
  }
  const rates = refus + actions.length - faites.length;
  // Plusieurs mails : un nouveau message du groupe le dit. Un seul : sa carte change, peut-être bien plus haut.
  const loin = tout.length === 1 && (!carte || Number(tout[0].telegram_message_id) !== carte);
  return {
    fait: true,
    texte: texteFait([...(tout as unknown as Carte[]), ...messages], { refus: rates, restent, quand: matin?.quand ?? "" }),
    important: rates > 0 || restent.length > 0 || messages.length > 0 || loin,
    reste,
    whatsapp: messages.map((x) => x.id),
  };
}

export async function executerOrdre(sb: Sb, corps: Record<string, unknown>, maintenant = Date.now()): Promise<ReponseOrdre> {
  const texte = str(corps.texte, 1000);
  const dit = Number(corps.at);
  const at = Number.isFinite(dit) && dit > 0 ? Math.min(dit, maintenant) : maintenant;
  if (!texte || maintenant - at > PERIME_MS) return { fait: false };
  const carte = Number(corps.carte) > 0 ? Number(corps.carte) : null;

  const stop = lireStop(texte);
  if (stop) {
    const r = await arreter(sb, stop, textes(corps.partent, Infinity), at, maintenant);
    if (r || stop.net) return r ?? { fait: false };
  }

  const q = corps.choix as { ids?: unknown; oui?: unknown; demain?: unknown } | null | undefined;
  const ids = (Array.isArray(q?.ids) ? q.ids : []).slice(0, 100).map((x) => str(x, 40)).filter(Boolean);
  const o = carte && estOui(texte) ? CARTE : lireOrdre(texte);
  if (!o && !ids.length) return { fait: false };
  // Rien d'arrivé après son message : il n'a pas pu le voir. L'heure de Telegram s'arrête à la seconde.
  const rows = await mailsAConfirmer(sb, { jusqua: at + 1000, actions: ids.length > 0 || o?.quoi === "valider" });
  const cartes = [...(rows as Carte[]), ...textes(corps.whatsapp, at)];

  // Sa réponse à la question d'avant. Une carte de la question partie entre temps : « le deuxième » ne
  // veut plus dire la même chose, son message se lit comme un ordre, ou va à Alfred.
  if (ids.length) {
    const parmi = ids.map((id) => cartes.find((c) => c.id === id)).filter((c): c is Carte => !!c);
    const choisies = parmi.length === ids.length ? lireChoix(texte, { parmi, oui: q?.oui === true }) : null;
    if (choisies?.length) return await valider(sb, choisies, { demain: q?.demain === true, texte, carte, maintenant });
  }
  if (!o) return { fait: false };

  const d = corps.dernier as Record<string, unknown> | null | undefined;
  const dernier: Dernier = d && str(d.texte, 2000) && Number(d.at) > 0 ? { texte: str(d.texte, 2000), at: Number(d.at) } : null;
  const c = choisir(o, cartes, { maintenant: at, carte, dernier });
  if (!c) return { fait: false };
  if ("question" in c) return { fait: true, texte: c.question, important: true, reste: o.reste, choix: { ids: c.parmi.map((x) => x.id), oui: c.oui, demain: o.demain } };
  return await valider(sb, c.cartes, { demain: o.demain, reste: o.reste, restent: c.restent, texte, carte, maintenant });
}
