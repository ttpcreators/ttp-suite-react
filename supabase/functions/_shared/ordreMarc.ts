// ============================================================================
// _shared/ordreMarc.ts : un ordre de Marc, écrit ou dit en vocal, vaut son « oui » (sa demande du
// 1er janvier 2027 : « si je fais un vocal en disant « envoie tous les mails qui ont pas été envoyés »,
// que tu me demandes pas forcément confirmation, mais que tu le fasses directement »).
// Logique PURE, testée par ordreMarc.test.ts. Appelée par le pont de l'iMac (alfred-pont, action
// « ordre ») avec les mots de Marc seulement : jamais un message transféré, une citation, ni Alfred.
// ----------------------------------------------------------------------------
// Une seule règle : TOUTE la phrase doit être comprise. Une négation, une condition, un moment, un état
// (« pas », « dès que », « lundi », « déjà parti ») n'est jamais pris pour un nom : ce n'est pas un ordre
// sûr, le message va à Alfred comme avant. Un nom qui ressemble seulement (« Julien » pour « Julie »)
// pose une question. Un envoi garde ses 20 secondes : « stop » l'arrête.
// Ce qui touche à l'argent, supprime ou signe ne part que nommé par ce que c'est (« valide la facture Nova »).
// ============================================================================

import { createurDuTitre, engagementsForts, lireEntete, titreCarte } from "./carteMail.ts";
import { lireAction } from "./carteAction.ts";
import { estProspection } from "./envoisValides.ts";
import { lireOutil } from "./verrouAgent.ts";
import { COURANTS, motsDe, plat, proximite } from "./nomEntendu.ts";

/** Une carte du groupe (agent.actions), ou un texte WhatsApp que l'iMac garde prêt à partir (type « whatsapp », cible : son destinataire). */
export type Carte = { id: string; type: string; cible?: string | null; contexte?: string | null; contenu?: string | null; outil?: unknown; cree_le: string; statut?: string | null; telegram_message_id?: number | null };

/** Un mot qui nomme une carte ; `vers` : il suit « à » ou « chez », c'est donc le destinataire. */
type Mot = { mot: string; vers: boolean };
type Genre = "" | "relance" | "reponse";

export type Ordre = {
  quoi: "envoyer" | "valider";
  /** Tout ce qui attend, ce qui vient d'arriver (« envoie-les »), ou la dernière carte (« ok envoie »). */
  portee: "tout" | "recents" | "derniere";
  /** Un groupe de mots par carte nommée : « celui de Julie chez Nova et la relance Filaya ». */
  noms: Mot[][];
  /** Pour chacun, ce qu'il en dit : « la relance de Nova » passe avant sa réponse. */
  genres: Genre[];
  sauf: Mot[][];
  /** Ce qu'il nomme : « les mails », « le WhatsApp », un texte des deux (« la réponse », « celui »), ou rien (« envoie tout »). */
  objet: "mail" | "whatsapp" | "texte" | "";
  filtre: "" | "relance" | "reponse" | "prospection";
  /** « Envoie la relance », sans nom. */
  genre: Genre;
  /** « les 26 mails ». */
  nombre: number | null;
  /** « demain », « demain matin » : le prochain matin ouvré. */
  demain: boolean;
  /** Le message demande aussi autre chose : Alfred le reçoit entier, avec ce qui est déjà fait. */
  reste: boolean;
  /** « oui tout » : sans verbe, il ne vaut que si Alfred vient de parler de ce qui attend dans le groupe. */
  oui?: boolean;
};

const MAX = 700;
const VERBE: Record<string, "envoyer" | "valider"> = {
  ...Object.fromEntries("envoie envoies envoi envois envoyez expedie balance".split(" ").map((v) => [v, "envoyer"])),
  ...Object.fromEntries("valide valides validez confirme confirmes confirmez approuve".split(" ").map((v) => [v, "valider"])),
} as Record<string, "envoyer" | "valider">;
const INFINITIF: Record<string, "envoyer" | "valider"> = { envoyer: "envoyer", expedier: "envoyer", balancer: "envoyer", valider: "valider", confirmer: "valider", approuver: "valider" };
const ens = (s: string) => new Set(s.split(" "));
/** Avant le verbe : des mots de conversation, ou « tu », « on ». « je », « il », un prénom : ce n'est pas un ordre. */
const AVANT = ens("mais putain bordel ecoute tiens dis hey yo salut hello bonjour bonsoir coucou re franchement voila alfred ok okay oui ouais yes go bon bien super parfait top nickel cool genial merci allez alors du coup donc et euh bah ben hop frero frere mec stp svp please tu on maintenant la direct directement juste aussi vas y les le tout tous toutes");
/** Après le verbe : de quoi désigner les cartes sans les nommer. */
const APRES = ens("le la les l ce ces cet cette ca de du des d a au aux pour chez avec mon ma mes ton ta tes nos stp svp please maintenant direct directement vite bien merci alfred donc alors voila hein allez go aussi juste seulement uniquement attente pret prets prete pretes");
/**
 * Des mots qui ne nomment jamais quelqu'un : une négation, une condition, un moment, un état, une personne,
 * un verbe. S'il en reste un, la phrase dit autre chose que « envoie ça ». L'objet d'un mail en contient
 * (« Pas de souci pour jeudi ») : sans cette liste, « envoie pas » désignerait ce mail (relecture du 1er janvier).
 */
const JAMAIS_UN_NOM = ens([
  "pas plus jamais non ne ni rien aucun aucune sans mais ou car si sinon sauf excepte hormis plutot finalement contraire",
  "comme comment pourquoi combien quand lorsque lorsqu sitot aussitot que qu qui quoi dont quel quelle quels quelles fois moment temps condition cas besoin",
  "avant apres pendant depuis jusque jusqu entre vers hier demain aujourd hui aujourdhui matin matinee midi soir soiree nuit jour jours journee semaine weekend week end mois annee heure heures minute minutes seconde secondes h min",
  "lundi mardi mercredi jeudi vendredi samedi dimanche janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre",
  "tot tard tantot bientot toujours souvent encore deja prochain prochaine prochains prochaines dernier derniere derniers dernieres premier premiere premiers premieres second seconde deuxieme troisieme",
  "suis es est sommes sont etait etaient sera seront soit soient ete etre ai as ont avait avaient aura auront avoir avez avons va vont aller faut faudrait doit dois devrait veut veux peut peux pourra pourrait",
  "je j il ils elle elles on nous vous tu te t n m s se c y en me moi toi lui leur eux sa son ses notre votre vos leurs celles ceci cela",
  "envoie envoies envoi envois envoyer envoyez envoye envoyes envoyee envoyees valide valides valider validez validee validees confirme confirmes confirmer confirmez confirmee confirmees approuve parti partis partie parties partir part repond repondu reponde repondra attend attends attendent attendre attendez",
  "fait faits faite faites faire fais finir fini finis change changes changer changement modifie modifies modifier corrige corriges corriger corrigee ajoute ajoutes ajouter enleve enleves enlever retire retires retirer remplace remplaces remplacer relis relire relu relus relue relues lire lu lus lue lues voir vu vus vue vues garde gardes garder laisse laisses laisser bloque bloques bloquer annule annules annuler arrete arretes arreter stop oublie oublies oublier reporte reportes reporter decale decales decaler",
  "autre autres reste restent restant restants certain certains certaines quelque quelques plusieurs chaque meme memes moitie nouveau nouveaux nouvelle nouvelles ancien anciens ancienne anciennes vieux vieille vieilles urgent urgents urgente urgentes important importants importante importantes",
  "erreur faute probleme souci question piece pieces jointe jointes copie cc cci objet dedans liste resume media kit sur sous dans par trop peu tres assez mal mieux bon bonne bons bonnes ok oui faux vrai",
].join(" "));
/** Des mots vagues, permis seulement à côté d'un nom (« la marque Nova »). */
const VAGUES = ens("marque agence createur createurs creatrice collab collaboration equipe monsieur madame");
const MAILS = ens("mail mails email emails brouillon brouillons");
const WHATSAPPS = ens("whatsapp whatsapps texto textos sms");
const PLURIEL = ens("mails emails reponses brouillons relances propositions cartes ceux celles validations messages textes whatsapps textos");
const SINGULIER = ens("mail email reponse brouillon relance proposition carte celui celle ca message texte whatsapp texto sms");
const TOUT = ens("tout tous toutes toute ensemble");
const AUTRUI = ens("moi nous lui leur");
const NOMBRES = "zero un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize".split(" ");
/** « 26 », « trois » ; null sinon (« un » n'est pas un nombre de mails). */
const nombreDe = (m: string): number | null => {
  const n = /^\d{1,3}$/.test(m) ? Number(m) : NOMBRES.indexOf(m);
  return n > 1 ? n : null;
};
/** Ce qui suit l'ordre et le change, même dans une autre phrase : tout va à Alfred. */
const CHANGE = /\b(pas|plus|jamais|non|attends?|stop|sauf|mais|si|avant|apres|quand|finalement|plutot|d abord|change\w*|modif\w*|corrig\w*|enlev\w*|retir\w*|rempla\w*|relis|erreur|copie|cc|cci|pieces?|jointes?|objet|dedans|lui|leur)\b/;
/** Une autre demande dans le même message (« … et crée une tâche ») : elle commence par un verbe d'action. */
const A_NOTER = "tache|taches|rappel|rappels|rendez|rdv|visio|call|appel|note";
const AUTRE_DEMANDE = `(?:cree|crees|note|notes|rappelle|rappelles|prepare|prepares|cherche|cherches|trouve|trouves|reponds|relance|relances|appelle|resume|range|coche|coches|invite|cale|planifie|previens|montre|dis) |(?:ajoute|ajoutes|mets|met) (?:moi )?(?:une? |la |le |des )?(?:${A_NOTER})\\b`;

/** Les politesses et les « qui n'ont pas été envoyés » : retirés avant de lire le reste. */
function nettoyer(texte: string): string {
  // « dès que Julie répond » est une condition : sans son accent, « dès » se lirait « des ».
  const dit = texte.normalize("NFC").replace(/\bd[èÈ]s(?=\s)(?!\s+(?:maintenant|demain|que possible|que tu peux))/gi, "sitôt");
  return ` ${plat(dit).replace(/^\(vocal\)/, "").replace(/['’]/g, " ").replace(/e-mail/g, "email").replace(/-/g, " ").replace(/\s+/g, " ").trim()} `
    .replace(/ rendez vous(?= |[,.!?])/g, " rdv")
    .replace(/ s il (te|vous) plait(?= |[,.!?])/g, " ").replace(/ (tout )?de suite(?= |[,.!?])/g, " ").replace(/ d un (seul )?coup(?= |[,.!?])/g, " ").replace(/ en meme temps(?= |[,.!?])/g, " ")
    .replace(/ (c est|c) (bon|ok|parfait|carre|top|nickel|valide)(?= |[,.!?])/g, " ").replace(/ du coup(?= |[,.!?])/g, " ").replace(/ n hesite pas a(?= )/g, " ").replace(/ (?:tu peux|on peut) y aller(?= |[,.!?])/g, " ")
    .replace(/ (est|sont) (tres )?(bonn?e?s?|ok|parfaite?s?|nickel|top|super|carres?)(?= |[,.!?])/g, " ").replace(/ comme (ca|ils sont|il est)(?= |[,.!?])/g, " ").replace(/ des (?:maintenant|que (?:possible|tu peux))(?= |[,.!?])/g, " ").replace(/ (?:sur|par) (?=whatsapp)/g, " ").replace(/ tel(le)?s? quel(le)?s?(?= |[,.!?])/g, " ")
    .replace(/ (?:et )?(?:je te laisse (?:gerer|faire|voir)|je te fais confiance|tu geres|merci d avance|(?:tu me dis|dis moi|previens moi|tiens moi au courant)(?: quand c est (?:fait|bon|parti|envoye))?)(?= |[,.!?])/g, " ")
    .replace(/ (?:du groupe|qui (?:sont|attendent) (?:dans le groupe|en attente)|dans la file d attente)(?= |[,.!?])/g, " ")
    .replace(/ (?:(?:il )?(?:faut|faudrait)|je (?:veux|voudrais)|j aimerais(?: bien)?) que tu(?= )/g, " tu ").replace(/ sans (?:me |te |que je |rien )?(?:le |la |les )?(?:re)?(?:demander?|confirm\w*|confirmation|lire|lise|valid\w*)(?: confirmation)?(?= |[,.!?])/g, " ")
    .replace(/ (?:qui|que) (?:n |j |tu |t |on |je |y )*(?:ont|sont|a|est|ai|as) pas (?:encore |deja )?(?:ete )?(?:envoye|parti|valide|confirme)e?s?(?= |[,.!?])/g, " attente ")
    .replace(/ pas encore (?:envoye|parti|valide|confirme)e?s?(?= |[,.!?])/g, " attente ")
    // Ceux qui attendent, dits autrement. « Que j'ai validés » ou « déjà partis » n'en sont pas.
    .replace(/ (?:qui (?:sont |est )?(?:attend(?:ent)?|prete?s?|en attente)|en attente|a (?:envoyer|valider|confirmer)|que (?:tu |t )(?:m )?as (?:deja |tout )?(?:(?:prepare|redige|montre|propose)e?s?|faite?s?|ecrite?s?))(?: (?:de )?(?:ma |mon )?(?:validation|oui|ok|accord))?(?= |[,.!?])/g, " attente ")
    .replace(/ (?:ok|d accord|ca marche|parfait|super|top|nickel|stp|svp|merci(?: beaucoup| d avance)?)(?=[ ,.!]*$)/, " ");
}

/** « demain », « demain matin », « demain à 9 h » en fin de phrase. Une autre heure : Alfred s'en charge. */
const DEMAIN = /(?<! (?:de|du|pour)) demain(?: matin)?(?: a (?:9|neuf) ?h(?:eures?)?)?(?= *$)/;

/** Une phrase : l'ordre qu'elle donne, ou null. */
function lirePhrase(brut: string): Omit<Ordre, "reste"> | null {
  const question = /\?\s*$/.test(brut);
  const demain = DEMAIN.test(brut.replace(/[,.!?;:]+/g, " ").trimEnd());
  const mots = motsDe(brut.replace(/[,.!?;:]+/g, " ").replace(DEMAIN, " "));
  let i = -1, quoi: Ordre["quoi"] | null = null, fin = 0;
  for (let k = 0; k < mots.length && !quoi; k++) {
    if (mots[k] === "fais" && (mots[k + 1] === "partir" || (mots[k + 1] === "tout" && mots[k + 2] === "partir"))) { i = k; quoi = "envoyer"; fin = mots[k + 1] === "partir" ? k + 2 : k + 3; if (fin === k + 3) mots.splice(fin, 0, "tout"); }
    else if (VERBE[mots[k]]) { i = k; quoi = VERBE[mots[k]]; fin = k + 1; }
    else if (INFINITIF[mots[k]]) {
      // « tu peux tout envoyer », « tu pourrais les valider ? », « vas-y tu peux envoyer »
      const avant = ` ${mots.slice(0, k).join(" ")} `;
      if (!/ (tu peux|tu pourrais|peux tu|pourrais tu|tu veux bien)( (bien|aussi|maintenant|directement|tout|tous|les|le|la|l))* $/.test(avant)) return null;
      i = k; quoi = INFINITIF[mots[k]]; fin = k + 1;
    }
  }
  if (!quoi) return null;
  const avantVerbe = mots.slice(0, i);
  const poli = avantVerbe.some((m) => ["peux", "pourrais", "veux"].includes(m));
  if ((question || / est ce que /.test(` ${avantVerbe.join(" ")} `)) && !poli) return null; // « tu as envoyé les mails ? », « est-ce que tu envoies les mails »
  // « Les mails de Nova, envoie-les » : ce qui précède nomme l'objet. « Nova envoie les mails » : ce n'est pas un ordre.
  const nom = avantVerbe.findIndex((m) => PLURIEL.has(m) || SINGULIER.has(m));
  const debut = nom < 0 ? avantVerbe : avantVerbe.slice(0, nom).filter((m) => m !== "pour");
  if (debut.some((m) => !AVANT.has(m) && !["peux", "pourrais", "veux", "est", "ce", "que"].includes(m) && !nombreDe(m))) return null;
  const suite = mots.slice(fin);
  while (VERBE[suite[0]] === quoi) suite.shift(); // « envoie, envoie tout »
  if (["de", "des", "d"].includes(suite[0])) return null; // « envoie des mails » : des mails à écrire
  if (AUTRUI.has(suite[0]) || (["les", "la", "le"].includes(suite[0]) && AUTRUI.has(suite[1]))) return null; // « envoie-moi les mails » : il veut les lire
  const tous = [...debut.filter((m) => ["tout", "tous", "toutes", "les", "le", "la"].includes(m) || nombreDe(m)), ...(nom < 0 ? [] : avantVerbe.slice(nom).filter((m) => !["tu", "peux", "pourrais", "on"].includes(m))), ...suite];
  const coupe = tous.findIndex((m, k) => ["sauf", "excepte", "hormis"].includes(m) || (m === "a" && tous[k + 1] === "part"));
  const garde = coupe < 0 ? tous : tous.slice(0, coupe);
  let exclus = coupe < 0 ? [] : tous.slice(tous[coupe] === "a" ? coupe + 2 : coupe + 1);
  // « sauf celui de Nova qui n'est pas bon » : la raison ne compte pas.
  const raison = exclus.findIndex((m) => ["qui", "que", "parce", "car", "je", "faut", "il", "elle", "on"].includes(m));
  if (raison > 0) exclus = exclus.slice(0, raison);
  if (garde.some((m) => m === "un" || m === "une")) return null; // « envoie un mail à … » : un mail à écrire

  let nombre: number | null = null, vague = false, clair = true;
  const lire = (l: string[], premier: boolean): { mots: Mot[]; genre: Genre }[] => {
    const groupes: { mots: Mot[]; genre: Genre }[] = [{ mots: [], genre: "" }];
    let vers = false;
    l.forEach((m, k) => {
      if (m === "et") return void groupes.push({ mots: [], genre: "" });
      if (m === "relance" || m === "reponse") groupes.at(-1)!.genre = m;
      if (premier && nombreDe(m) && (!k || ["les", "mes", "ces", "tes", "nos", "tout", "tous"].includes(l[k - 1]) || PLURIEL.has(l[k + 1]))) return void (nombre = nombreDe(m));
      if (["a", "au", "aux", "chez"].includes(m) || (m === "avec" && quoi === "valider")) vers = true;
      else if (["de", "du", "des", "d", "pour", "avec"].includes(m)) vers = false;
      if (VAGUES.has(m)) return void (vague = true);
      if (APRES.has(m) || PLURIEL.has(m) || SINGULIER.has(m) || TOUT.has(m) || m === "prospection") return;
      if (JAMAIS_UN_NOM.has(m)) return void (clair = false);
      groupes.at(-1)!.mots.push({ mot: m, vers });
    });
    return groupes.filter((g) => g.mots.length);
  };
  const nommes = lire(garde, true), noms = nommes.map((g) => g.mots), sauf = lire(exclus, false).map((g) => g.mots);
  if (!clair || CHANGE.test(` ${garde.join(" ")} `) || (coupe >= 0 && !sauf.length) || (vague && !noms.length && !sauf.length)) return null;
  const a = (e: Set<string>) => garde.some((m) => e.has(m));
  if (a(MAILS) && a(WHATSAPPS)) return null; // « envoie le mail de Nova sur WhatsApp » : un texte à écrire
  const objet: Ordre["objet"] = a(MAILS) ? "mail" : a(WHATSAPPS) ? "whatsapp" : a(PLURIEL) || garde.some((m) => SINGULIER.has(m) && m !== "ca") ? "texte" : "";
  // « Envoie ça à Julie », « envoie la facture à Nova », « valide avec Julie » : il parle peut-être d'autre chose qu'une carte.
  if (!objet && noms.some((g) => g.some((m) => m.vers) && (quoi === "envoyer" || g.every((m) => m.vers)))) return null;
  const plusieurs = a(PLURIEL) || (a(WHATSAPPS) && garde.some((m) => ["les", "mes", "ces"].includes(m)));
  const filtre = garde.includes("prospection") ? "prospection" : garde.includes("relances") || (garde.includes("relance") && plusieurs) ? "relance" : garde.includes("reponses") || (garde.includes("reponse") && plusieurs) ? "reponse" : "";
  const genre: Genre = plusieurs ? "" : garde.includes("relance") ? "relance" : garde.includes("reponse") ? "reponse" : "";
  const portee = a(TOUT) || plusieurs || nombre ? "tout" : a(SINGULIER) ? "derniere" : garde.includes("les") ? "recents" : "derniere";
  return { quoi, portee, noms, genres: nommes.map((g) => g.genre), sauf, objet, filtre, genre, nombre, demain };
}

const OUI_TOUT = /^ (?:oui|ouais|ok|okay|go|yes)(?: c est)?(?: bon)?(?: pour)? (?:tout(?:es)?|tous|(?:tous )?les (?:([a-z]+|\d{1,3}) )?(mails))[ .!]*$/;

/** « Oui facture Nova », « ok pour l'invitation de Julie » : un oui qui dit quoi et pour qui, le même geste que « valide ». « Oui Nova » peut répondre à autre chose. */
const OUI_QUOI = /^ (?:oui|ouais|ok|okay|go|yes)(?: pour)? (?=(?:(?:la|l|le) )?(?:facture|invitation|suppression|lecon|reversement|versement) (?:(?:de|du|d|a|au|chez|pour|avec) )?[\p{L}\d]+(?: [\p{L}\d]+){0,2}[ .!]*$)/u;

/** « ok » en réponse à une carte : cette carte. */
export const CARTE: Ordre = { quoi: "valider", portee: "derniere", noms: [], genres: [], sauf: [], objet: "texte", filtre: "", genre: "", nombre: null, demain: false, reste: false };

/** L'ordre contenu dans un message de Marc, ou null (le message va à Alfred comme d'habitude). */
export function lireOrdre(texte: unknown): Ordre | null {
  const brut = String(texte ?? "").trim();
  if (!brut || brut.length > MAX) return null;
  const oui = OUI_TOUT.exec(nettoyer(brut));
  if (oui) return oui[1] && !nombreDe(oui[1]) ? null : { ...CARTE, portee: "tout", objet: oui[2] ? "mail" : "", nombre: oui[1] ? nombreDe(oui[1]) : null, reste: true, oui: true };
  const phrases = nettoyer(brut).replace(OUI_QUOI, " valide ").split(/(?<=[.!?;])\s+|\n+/).flatMap((p) => p.split(new RegExp(`(?:,| et| puis| aussi| ensuite)+ (?=${AUTRE_DEMANDE})`))).map((p) => p.trim()).filter((p) => motsDe(p).some((m) => !AVANT.has(m)));
  const lues = phrases.map((p) => ({ p, o: lirePhrase(p) }));
  const ordres = lues.filter((x) => x.o);
  if (ordres.length !== 1) return null;
  const o = ordres[0].o!;
  const demande = new RegExp(`^(?:(?:et|puis|ensuite|aussi|ok|oui|alors|donc) )*(?:${AUTRE_DEMANDE})`);
  const aNoter = new RegExp(`\\b(?:${A_NOTER})\\b`);
  const noms = new Set(o.noms.flat().map((m) => m.mot));
  const ici = lues.indexOf(ordres[0]);
  const sure = lues.every((x, k) => {
    if (x.o) return true;
    const p = x.p.replace(/[,.!?;:]+/g, " ");
    // Une autre phrase qui parle des mails, qui nie ou qui pose une condition peut changer l'ordre.
    if (CHANGE.test(p) || /\b(mails?|emails?|brouillons?|envo\w+)\b/.test(p) || !demande.test(`${p} `)) return false;
    // « Réponds à Julie que c'est ok. Envoie le mail. » : le mail n'est pas encore écrit.
    return aNoter.test(p) || (k > ici ? !motsDe(p).some((m) => noms.has(m)) : o.portee === "tout" && !!o.objet && !noms.size);
  });
  return sure ? { ...o, reste: lues.length > 1 } : null;
}

/** « ok », « c'est bon », « vas-y envoie » en réponse à une carte du groupe : le même geste que son bouton. « C'est bon ? » est une question. */
export function estOui(texte: unknown): boolean {
  const m = motsDe(plat(texte).replace(/^\(vocal\)/, "").replace(/['’]/g, " "));
  return !/\?/.test(String(texte ?? "")) && m.length > 0 && m.length <= 6 && m.join(" ") !== "bon" && m.some((x) => OUI.has(x)) && m.every((x) => OUI.has(x) || ["c", "est", "tout", "pour", "moi", "merci", "alfred", "le", "la", "l", "y", "d", "stp", "a", "ca"].includes(x));
}
const OUI = ens("oui ouais ok okay go yes yep vas envoie envoies envoi valide valides confirme approuve bon parfait top nickel carre super impec accord");

// ── « Stop » ────────────────────────────────────────────────────────────────────────────────

const ARRET = ens("stop stoppe stoppes stopper annule annules annuler annulez annulation arrete arretes arreter arretez bloque bloques bloquer");
/** Un « non » ou un « oups » n'arrête que ce qui part à cet instant : plus tard, il parle d'autre chose. */
const REGRET = ens("non oups zut mince erreur trompe trompee");
/** « Annule le rendez-vous de mardi » : autre chose que ce qui part, sauf si c'est justement ce qu'il vient de valider. */
const AUTRE_CHOSE = ens("rdv rendez visio call reunion appel tache taches rappel rappels facture factures devis contrat contrats tournage abonnement collab collabs collaboration deal partenariat page lien evenement invitation inscription");
/** Ce qui accompagne un « stop » sans rien demander de plus. */
const BANAL = ens("pas plus rien non n ne tu te je j me m y en peux veux toi moi encore seconde secondes minute minutes envoie envoies envoi envois envoyer envoyez envoye envoyes valide valides valider confirme confirmes confirmer partir part attends attend attendez ok oui un une viens vient dire dit ordre");
/** Une autre demande derrière son « stop » : « annule et refais le », « stop, envoie plutôt celui de Nova ». */
const REFAIRE = ens("refais renvoie renvoies remets remet modifie modifies change changes corrige corriges remplace remplaces prepare prepares ecris reecris reponds mets cree crees");
const NEGATION = /^(?:(?:les|la|le|l|ca|surtout|tout) )*(?:pas|rien|plus|jamais|aucune?)\b/;
/** Au delà, seuls ses premiers mots disent « stop » : un long vocal qui commence par « attends » arrête, et Alfred lit le reste. */
const COURT = 14;

export type Stop = {
  /** « Stop », « annule » : la réponse vient même trop tard. */
  net: boolean;
  /** Ceux qu'il nomme (« stop celui de Nova »), sinon tout. */
  noms: Mot[];
  /** « Annule la facture », « annule le rendez-vous » : seulement ce qui part et qui en est. */
  choses: string[];
  /** Il dit pourquoi, ou autre chose : Alfred le lit aussi. */
  reste: boolean;
};

/** « Stop », « annule celui de Nova », « attends, je me suis trompé », « n'envoie pas » : pour arrêter ce qui part. */
export function lireStop(texte: unknown): Stop | null {
  const brut = nettoyer(String(texte ?? ""));
  const tout = motsDe(brut.replace(/[,.!?;:]+/g, " ")), long = tout.length > COURT;
  if (long && !tout.slice(0, 4).some((x) => ARRET.has(x) || /^attend(?:s|ez)$/.test(x))) return null;
  // « Stop, envoie plutôt celui de Nova » : ce qui suit est une autre demande, et ses noms aussi.
  const verbe = tout.findIndex((x, k) => k > 0 && (REFAIRE.has(x) || (!!VERBE[x] && x !== "envoi" && x !== "envois" && !["n", "ne", "pas", "l"].includes(tout[k - 1]) && !NEGATION.test(tout.slice(k + 1).join(" ")))) && tout.slice(0, k).some((y) => ARRET.has(y) || REGRET.has(y) || /^attend/.test(y)));
  const m = verbe > 0 ? tout.slice(0, verbe) : tout, t = ` ${m.join(" ")} `;
  // « N'annule pas », « arrête de me parler de Nova » : il ne demande pas d'arrêter un envoi.
  if (!m.length || / (?:annul|arret|stopp|bloqu|attend)\w* (?:surtout )?pas | arrete\w* (?:de|d) (?!(?:tout |les )?envoyer )/.test(t)) return null;
  // « J'attends toujours Nova » : personne n'arrête rien.
  const attend = m.some((x, k) => /^attend(?:s|ez)?$/.test(x) && !["j", "je", "il", "elle", "on", "qui", "nous", "ils", "l", "en"].includes(m[k - 1]));
  const nie = !/\?\s*$/.test(brut) && (/ (?:envoie|envoies|envoi|envoyez|valide|valides|confirme|confirmes|partir) (?:(?:les|la|le|ca|surtout|tout) )*(?:pas|rien|plus|jamais|aucune?) /.test(t) || / (?:pas|rien) (?:(?:les|la|le|l) )?(?:envoyer|valider|partir) /.test(t));
  const net = attend || nie || m.some((x) => ARRET.has(x));
  if (!net && !m.some((x) => REGRET.has(x))) return null;
  const connu = (x: string) => [ARRET, REGRET, BANAL, AVANT, APRES, JAMAIS_UN_NOM, PLURIEL, SINGULIER, MAILS, WHATSAPPS, TOUT, VAGUES, AUTRE_CHOSE].some((e) => e.has(x)) || !!nombreDe(x);
  // « Stop, sauf celui de Nova » : on arrête tout, Alfred lit l'exception.
  const sauf = / (?:sauf|excepte|hormis|a part) /.test(t);
  return { net, noms: sauf || long ? [] : m.filter((x) => !connu(x)).map((mot) => ({ mot, vers: false })), choses: m.filter((x) => AUTRE_CHOSE.has(x)), reste: sauf || long || verbe > 0 || m.some((x) => ["erreur", "trompe", "trompee"].includes(x) || (JAMAIS_UN_NOM.has(x) && !BANAL.has(x) && !ARRET.has(x))) };
}

// ── Quelles cartes ──────────────────────────────────────────────────────────────────────────

const estMail = (c: Carte) => c.type === "brouillon_mail";
const estWhatsApp = (c: Carte) => c.type === "whatsapp";
const outilDe = (c: Carte) => (estMail(c) || estWhatsApp(c) ? "" : lireOutil(c.outil)?.nom ?? "");
/** Ce que « valide tout » fait sans qu'il le nomme : un mail, un rendez-vous, une note, une fiche. */
const ANODINES = new Set(["creer_meet", "inviter_rdv", "noter_lecon", "ajouter_modele", "memoire_createur", "completer_fiche", "maj_chiffres_mediakit", "remplir_mediakit", "prevenir_createur"]);
/** Tout le reste (argent, facture, suppression, signature, blocage, accès, réglage) se nomme par ce que c'est : « valide Nova » ne crée pas sa facture. */
const aNommer = (c: Carte) => !estMail(c) && !estWhatsApp(c) && !ANODINES.has(outilDe(c));
const NATURE: Record<string, RegExp> = {
  creer_meet: /^(rdv|visio|call|appel|meet|invit)/, inviter_rdv: /^(rdv|visio|call|appel|invit)/,
  preparer_facture: /^factur/, noter_reversement: /^(revers|vers|virement|pai|pay)/, avancer_collab: /^(etape|pai|pay|regl)/, modifier_element: /^(factur|pai|pay|fiche)/, creer_element: /^(crea|factur|fiche|document)/,
  supprimer_element: /^suppr/, signer_document: /^sign/, ne_plus_contacter: /^(bloc|contact)/, reglages_app: /^regl/, fusionner_contacts: /^(fusion|doublon)/, noter_droits: /^droit/, mettre_en_ligne_page_vente: /^page/,
  lien_boite_createur: /^(lien|boite)/, lien_connexion_instagram: /^(lien|insta)/, trouver_emails_marque: /^(recherch|adress)/, trouver_email_personne: /^(recherch|adress)/, scanner_base_createurs: /^(scan|base)/, importer_historique_instagram: /^(import|histori)/,
};
const dite = (c: Carte, mots: Mot[]) => mots.some((x) => NATURE[outilDe(c)]?.test(x.mot));

/** Les adresses, en mots : « julie@nova.test » donne « julie nova ». */
const adresses = (s: unknown) => String(s ?? "").replace(/@([a-z0-9-]+)(\.[a-z0-9.-]+)?/gi, (_, d) => (BOITES.has(plat(d)) ? " " : ` ${d} `));
const BOITES = ens("gmail outlook hotmail yahoo icloud orange free wanadoo live proton protonmail sfr laposte");
const singulier = (m: string) => (m.length > 4 ? m.replace(/[sx]$/, "") : m);
const mots = (t: string) => new Set(motsDe(t.replace(/rendez[- ]vous/gi, "rdv")).filter((m) => m.length > 1));

/**
 * Les mots qui désignent une carte : son titre, son objet, ses destinataires (nom et domaine), et pour une
 * action ce qu'elle touche. `vers` : ses destinataires, sans le créateur concerné. `noms` : ceux qu'un vocal
 * peut avoir mal entendus. `communs` : les mots du titre, au singulier.
 */
function motsCarte(c: Carte): { tous: Set<string>; vers: Set<string>; noms: Set<string>; communs: Set<string> } {
  if (estWhatsApp(c)) return { tous: mots(String(c.cible)), vers: mots(String(c.cible)), noms: mots(String(c.cible)), communs: new Set() };
  const e = estMail(c) ? lireEntete(c.contexte) : null;
  const p = estMail(c) ? null : lireOutil(c.outil);
  const titre = estMail(c) ? titreCarte(c.contexte) ?? "" : lireAction(c.contenu)?.titre ?? "";
  const qui = createurDuTitre(titre);
  const a = adresses(e ? `${e.a} ${e.cc}` : c.cible);
  const args = p ? Object.values(p.arguments).filter((v) => typeof v === "string" && v.length < 120).join(" ") : "";
  const propres = (titre.match(/(?<=\S.*)\p{Lu}[\p{L}\d'’-]{2,}/gu) ?? []).join(" ");
  return {
    tous: mots(`${titre} ${e?.objet ?? ""} ${a} ${args}`),
    vers: mots(`${qui ? titre.replace(new RegExp(`\\bpour\\s+${qui}`), "") : titre} ${a} ${args}`),
    noms: mots(`${propres} ${a} ${args}`),
    communs: new Set([...mots(titre)].map(singulier)),
  };
}

/** Le nom court d'une carte, pour le dire à Marc : « Réponse à Julie (Nova) », « Préparer une facture (Filaya) ». */
export function nomCarte(c: Carte): string {
  if (estWhatsApp(c)) return `WhatsApp à ${String(c.cible ?? "").slice(0, 60)}`;
  if (!estMail(c)) {
    const t = lireAction(c.contenu)?.titre ?? "", p = lireOutil(c.outil)?.arguments ?? {};
    const qui = [c.cible, p.marque, p.client, p.titre, p.nom, p.createur].map((x) => (typeof x === "string" ? x.trim() : "")).find(Boolean) ?? "";
    return t && qui ? `${t} (${qui.slice(0, 40)})` : t || qui.slice(0, 80) || "la carte";
  }
  const t = titreCarte(c.contexte) ?? "";
  const qui = createurDuTitre(t);
  return (t || String(c.cible ?? "").replace(/^À : /, "") || "la carte").replace(qui ? ` pour ${qui}` : "\n", "").slice(0, 80);
}

/**
 * Les cartes qu'un groupe de mots désigne. `sur` : au mot près. Sinon un nom y ressemble seulement
 * (« Julien » pour « Julie », « Verdon » pour « Vardon ») : Marc tranche, rien ne part.
 */
function designe(dits: Mot[], cartes: Carte[]): { cartes: Carte[]; sur: boolean } {
  if (dits.every((x) => COURANTS.has(x.mot))) return { cartes: [], sur: false }; // « dans le groupe » ne désigne pas « Vardon Group »
  const notes = cartes.map((c) => {
    const m = motsCarte(c);
    return [c, Math.min(...dits.map((x) => {
      if ((x.vers ? m.vers : m.tous).has(x.mot) || (!x.vers && m.communs.has(singulier(x.mot))) || NATURE[outilDe(c)]?.test(x.mot)) return 3;
      const p = Math.max(0, ...[...m.noms].filter((y) => !x.vers || m.vers.has(y)).map((y) => proximite(x.mot, y)));
      return p >= 2 || (p === 1 && x.mot.length >= 6) ? Math.min(p, 2) : 0;
    }))] as const;
  });
  const max = Math.max(0, ...notes.map(([, n]) => n));
  return { cartes: max ? notes.filter(([, n]) => n === max).map(([c]) => c) : [], sur: max === 3 };
}

/**
 * Ce que son « stop » vise, parmi ce qui part. Dans le doute, tout : ce qui est arrêté se renvoie d'un
 * mot, ce qui est parti ne revient pas. Vide : il parle d'autre chose, Alfred lit son message.
 */
export function viseesParStop<C extends Carte>(s: Stop, cartes: C[]): C[] {
  const l = s.choses.length ? cartes.filter((c) => { const m = motsCarte(c); return s.choses.every((x) => NATURE[outilDe(c)]?.test(x) || m.communs.has(singulier(x)) || m.tous.has(x)); }) : cartes;
  if (!s.noms.length) return l;
  const d = designe(s.noms, l).cartes as C[];
  return d.length || !s.net || s.choses.length ? d : l;
}

/** Le dernier message d'Alfred à Marc (ou celui auquel Marc répond) : de quoi « envoie » parle-t-il ? */
export type Dernier = { texte: string; at: number } | null;
/** Ce texte nomme-t-il le destinataire de cette carte ? Le créateur ne suffit pas : « les fichiers de Léa » ne sont pas un mail sur Léa. */
function nommee(c: Carte, texte: string): boolean {
  const m = motsCarte(c), dits = new Set(motsDe(texte));
  const qui = plat(estMail(c) ? createurDuTitre(titreCarte(c.contexte) ?? "") : "");
  return [...m.noms].some((x) => x.length > 2 && m.vers.has(x) && !motsDe(qui).includes(x) && !COURANTS.has(x) && dits.has(x));
}
/** Alfred vient-il de dire que des mails attendent ? */
const PARLE_D_EUX = /\b(mails?|brouillons?|cartes?)\b[^.?!]{0,60}\b(attend(ent)?|confirmer|valider|envoyer|groupe)\b/;
/**
 * Alfred vient-il de lui proposer autre chose ? « Je t'envoie les fichiers de Léa ? », « oui envoie ».
 * `objet` : Marc dit « le mail », seule une offre faite à lui (« je te montre son mail ? ») fait douter.
 */
function questionAilleurs(texte: string, cartes: Carte[], objet: boolean): boolean {
  const q = texte.split(/(?<=[.!?])\s+|\n+/).filter((p) => /\?\s*$/.test(p)).map((p) => ` ${plat(p).replace(/['’]/g, " ")} `);
  return q.length > 0 && (q.some((p) => / j(?:e|) (?:te|t) (?!ai )/.test(p)) || (!objet && !PARLE_D_EUX.test(plat(texte)) && !cartes.some((c) => nommee(c, texte))));
}

/** Une question courte à Marc. `parmi` : les cartes dont elle parle. `oui` : un simple « oui » les vaut toutes. */
export type Question = { question: string; parmi: Carte[]; oui: boolean };
export type Choix =
  | { cartes: Carte[]; /** Ce que « tout » laisse de côté : à nommer. */ restent: Carte[] }
  /** Un ordre clair, mais pas ce qu'il vise. */
  | Question
  | null;

const RECENT_MS = 60 * 60_000;
const JOUR_MS = 24 * 60 * 60_000;
const liste = (c: Carte[]) => `${c.slice(0, 4).map(nomCarte).join(", ")}${c.length > 4 ? "…" : ""}`;
const lequel = (c: Carte[], debut: string): Question => ({ question: `${debut} : ${liste(c)}. Lequel, ou tous ?`, parmi: c, oui: false });
const estCeBien = (c: Carte[]): Question => ({ question: `${liste(c)} : c'est bien ça ?`, parmi: c, oui: true });
const duGenre = (c: Carte, genre: string) => plat(titreCarte(c.contexte)).startsWith(genre);
const parGenre = (c: Carte[], genre: Genre) => { const g = genre ? c.filter((x) => duGenre(x, genre)) : []; return g.length ? g : c; };
/** « La relance de Nova », et seule sa réponse attend : peut-être un autre mail. */
const autreGenre = (c: Carte, genre: Genre) => (genre === "relance" && duGenre(c, "reponse")) || (genre === "reponse" && duGenre(c, "relance"));
const compte = (c: Carte[], nombre: number): Question => ({ question: c.length > 1 ? `${c.length} attendent, pas ${nombre}. Je les envoie ?` : `Un seul attend, pas ${nombre} : ${nomCarte(c[0])}. Je l'envoie ?`, parmi: c, oui: true });

/**
 * Les cartes que l'ordre désigne, parmi celles qui attendent (`cartes` : celles que Marc voit, rien
 * d'arrivé après son message). `carte` : le message du groupe auquel il répond. `dernier` : ce qu'Alfred
 * vient de lui dire. null : rien de sûr, le message va à Alfred.
 */
export function choisir(o: Ordre, cartes: Carte[], { maintenant, carte = null, dernier = null }: { maintenant: number; carte?: number | null; dernier?: Dernier }): Choix {
  const age = (c: Carte) => maintenant - Date.parse(c.cree_le);
  // Un texte WhatsApp vieillit vite : pour « tout », ceux du jour seulement.
  let l = cartes.filter((c) => estMail(c) || (estWhatsApp(c) ? o.noms.length > 0 || age(c) < JOUR_MS : o.quoi === "valider" && !!outilDe(c)));
  if (o.objet === "mail" || o.objet === "whatsapp") l = l.filter(o.objet === "mail" ? estMail : estWhatsApp);
  if (o.objet === "texte") l = l.filter((c) => estMail(c) || estWhatsApp(c) || o.quoi === "valider");
  if (o.filtre) l = l.filter((c) => (o.filtre === "prospection" ? estProspection(c.contexte) : plat(titreCarte(c.contexte)).startsWith(o.filtre)));
  if (!l.length) return null;
  // Sa réponse à une carte du groupe désigne cette carte, ou tout le récapitulatif (« envoie tout sauf celui de Nova »).
  const ici = !!carte && !o.noms.length && (o.portee !== "tout" || !o.objet);
  if (ici) l = l.filter((c) => Number(c.telegram_message_id) === carte);
  if (!l.length) return null;
  if (o.noms.length) {
    const groupes = o.noms.map((g, k) => { const d = designe(g, l), genre = o.genres[k] ?? ""; return { ...d, cartes: parGenre(d.cartes, genre), genre }; });
    if (groupes.some((g) => !g.cartes.length)) return null;
    l = [...new Set(groupes.flatMap((g) => g.cartes))];
    // « le mail de Nova » alors qu'il y en a deux : le choix est à lui.
    if (o.portee !== "tout" && groupes.some((g) => g.cartes.length > 1)) return lequel(l, `J'en ai ${l.length}`);
    // « Envoie la facture Filaya » : la facture elle même, ou le mail qui en parle ?
    const chose = !o.objet && o.noms.flat().some((x) => !l.some((c) => outilDe(c) || motsCarte(c).noms.has(x.mot)));
    if (chose || groupes.some((g) => !g.sur || g.cartes.some((c) => autreGenre(c, g.genre)))) return estCeBien(l);
    if (o.nombre && o.nombre !== l.length) return compte(l, o.nombre);
    // « Valide Nova » : sa facture, une suppression ou une signature attendent d'être dites.
    const muettes = l.filter((c) => aNommer(c) && !dite(c, o.noms.flat()));
    if (!muettes.length) return { cartes: l, restent: [] };
    return muettes.length < l.length ? { cartes: l.filter((c) => !muettes.includes(c)), restent: muettes } : estCeBien(l);
  }
  if (o.sauf.length) {
    const exclus = o.sauf.map((g) => designe(g, l));
    if (exclus.some((g) => !g.sur)) return null; // jamais « tout » quand l'exception n'est pas comprise
    const sans = new Set(exclus.flatMap((g) => g.cartes));
    l = l.filter((c) => !sans.has(c));
  }
  l = parGenre(l, o.genre);
  // « Envoie », « envoie tout », « envoie-les » sans dire quoi : ça parle de ce qu'il a sous les yeux. Si
  // Alfred vient de lui parler d'autre chose (« je t'envoie les fichiers de Léa ? »), ce n'est pas un mail.
  if (!ici) {
    const precis = o.portee === "tout" && !!o.objet; // « envoie tous les mails » se suffit
    const frais = dernier && maintenant - dernier.at < JOUR_MS / 2 ? dernier : null;
    const parle = PARLE_D_EUX.test(plat(frais?.texte));
    if ((o.oui && !parle) || (!precis && frais && questionAilleurs(frais.texte, l, !!o.objet))) return null;
    // Ce qui vient d'arriver passe avant ce que le message d'Alfred ne fait que citer.
    const neuves = l.filter((c) => (frais ? Date.parse(c.cree_le) > frais.at - 2 * 60_000 : age(c) < RECENT_MS));
    const citees = frais ? l.filter((c) => nommee(c, frais.texte)) : [];
    const deux = neuves.filter((c) => citees.includes(c));
    let vues = o.portee !== "derniere" ? l.filter((c) => neuves.includes(c) || citees.includes(c)) : deux.length ? deux : neuves.length ? neuves : citees;
    if (!vues.length && (parle || (o.portee === "tout" && !frais))) vues = l;
    if (o.portee === "derniere") {
      // « Valide » et « confirme » seuls répondent souvent à une question d'Alfred : jamais sans la carte sous les yeux.
      if (o.quoi === "valider" && !o.objet) return null;
      // « Envoie le mail », et rien de neuf n'est arrivé : celui qui attend est peut-être un autre.
      if (!vues.length) return !o.objet ? null : l.length > 1 ? lequel(l, `${l.length} attendent`) : { question: `Un seul attend : ${nomCarte(l[0])}. C'est lui ?`, parmi: l, oui: true };
      if (vues.length !== 1) return lequel(vues, `${vues.length} ${vues.every(estMail) ? "mails" : "envois"} attendent`);
      return aNommer(vues[0]) ? null : { cartes: vues, restent: [] };
    }
    if (!precis && !vues.length) return null;
    // « Envoie les deux », juste après deux nouveaux : ces deux là.
    if (o.portee === "recents" || o.nombre === vues.length) l = vues;
  }
  // Sa réponse à une seule carte la désigne ; un « tout » ne fait pas ce qui se nomme.
  if (ici && l.length === 1) return { cartes: l, restent: [] };
  const restent = l.filter(aNommer);
  l = l.filter((c) => !aNommer(c));
  if (!l.length) return null;
  if (o.nombre && o.nombre !== l.length) return compte(l, o.nombre);
  return { cartes: l, restent };
}

const RANGS = [ens("premier premiere 1er 1ere"), ens("deuxieme second seconde 2e 2eme"), ens("troisieme 3e 3eme"), ens("quatrieme 4e 4eme")];
const CHOIX_BANAL = ens("c est lui elle que qu et oui ouais ok okay");

/**
 * Sa réponse à une question du programme (« J'en ai 2 : … Lequel, ou tous ? ») : « les deux », « la
 * relance », « celui de Julie », « le premier », « oui ». null : il dit autre chose, Alfred le lit.
 */
export function lireChoix(texte: unknown, { parmi, oui }: Pick<Question, "parmi" | "oui">): Carte[] | null {
  const brut = nettoyer(String(texte ?? ""));
  const dits = motsDe(brut.replace(/[,.!?;:]+/g, " "));
  const l = !dits.length && estOui(texte) ? ["oui"] : dits; // « ok », « c'est bon » : des politesses partout ailleurs
  // « Tous ceux qui n'ont pas été envoyés » : un ordre entier, pas sa réponse.
  if (!parmi.length || !l.length || l.length > 10 || /\?/.test(brut) || l.includes("attente")) return null;
  // Au delà de quatre, la question n'a pas tout montré : ce qui engage se nomme.
  const tous = parmi.length > 4 ? parmi.filter((c) => !aNommer(c)) : parmi;
  const rangs = l.map((m) => (["dernier", "derniere"].includes(m) ? parmi.length - 1 : RANGS.findIndex((r) => r.has(m)))).filter((k) => k >= 0);
  const genre = l.some((m) => /^relances?$/.test(m)) ? "relance" : l.some((m) => /^reponses?$/.test(m)) ? "reponse" : "";
  const nombre = l.map(nombreDe).find((x) => x) ?? null;
  const groupes: Mot[][] = [[]];
  for (const m of l) {
    if (m === "et") groupes.push([]);
    else if (RANGS.some((r) => r.has(m)) || ["dernier", "derniere"].includes(m) || nombreDe(m) || CHOIX_BANAL.has(m) || OUI.has(m) || TOUT.has(m) || AVANT.has(m) || APRES.has(m) || PLURIEL.has(m) || SINGULIER.has(m) || VAGUES.has(m)) continue;
    else if (JAMAIS_UN_NOM.has(m)) return null;
    else groupes.at(-1)!.push({ mot: m, vers: false });
  }
  const noms = groupes.filter((g) => g.length);
  if (nombre && nombre !== parmi.length) return null;
  if (rangs.length) return noms.length || genre || rangs.some((k) => !parmi[k]) ? null : rangs.map((k) => parmi[k]);
  if (noms.length) {
    const vues = noms.map((g) => designe(g, genre ? parGenre(parmi, genre) : parmi));
    return vues.every((g) => g.sur && g.cartes.length === 1) ? [...new Set(vues.flatMap((g) => g.cartes))] : null;
  }
  if (genre) {
    const g = parmi.filter((c) => duGenre(c, genre));
    return g.length === 1 || (g.length && l.some((m) => /s$/.test(m) && PLURIEL.has(m))) ? g : null;
  }
  // « Envoie tous les mails » après « Lequel, ou tous ? » : ceux de la question. Après « X : c'est bien ça ? », non.
  if (nombre || l.some((m) => TOUT.has(m) || PLURIEL.has(m))) return parmi.length > 1 ? tous : null;
  return (oui || parmi.length === 1) && l.some((m) => OUI.has(m) || m === "lui" || m === "elle" || m === "ca") ? tous : null;
}

// ── La réponse, en une ligne ────────────────────────────────────────────────────────────────

/** Ce que Marc lit tout de suite : « 26 mails partent dans 20 secondes, dont 3 avec un prix. « Stop » pour arrêter. » */
export function texteFait(faites: Carte[], { refus = 0, restent = [] as Carte[], quand = "" } = {}): string {
  const mails = faites.filter(estMail), prospection = mails.filter((c) => estProspection(c.contexte)), directs = mails.filter((c) => !estProspection(c.contexte));
  const messages = faites.filter(estWhatsApp), actions = faites.filter((c) => !estMail(c) && !estWhatsApp(c));
  const out: string[] = [];
  const delai = quand ? `${quand} à 9 h` : "dans 20 secondes";
  if (directs.length === 1) out.push(`${nomCarte(directs[0])} : ça part ${delai}.`);
  else if (directs.length) {
    const forts = directs.map((c) => engagementsForts(c.contenu)).filter((e) => e.length);
    const prix = forts.length > 0 && forts.every((e) => e.some((x) => x.startsWith("un prix")));
    out.push(`${directs.length} mails partent ${delai}${forts.length ? `, dont ${forts.length} ${prix ? "avec un prix" : forts.length > 1 ? "qui engagent" : "qui engage"}` : ""}.`);
  }
  if (prospection.length) out.push(`${prospection.length} de prospection ${prospection.length > 1 ? "partent" : "part"} aux heures de bureau.`);
  if (messages.length) out.push(`${messages.length === 1 ? nomCarte(messages[0]) : `WhatsApp à ${messages.map((c) => c.cible).join(", ")}`} : ça part.`);
  if (actions.length === 1) out.push(`${nomCarte(actions[0])} : c'est fait dans 20 secondes.`);
  else if (actions.length) out.push(`${actions.length} actions se font dans 20 secondes.`);
  if (restent.length) out.push(`À me dire par son nom : ${liste(restent)}.`);
  if (refus) out.push(`${refus} à revoir dans la page Agents.`);
  if (directs.length + actions.length && !quand) out.push("« Stop » pour arrêter.");
  return out.join(" ");
}

/** « Arrêté : Réponse à Julie (Nova). » `autres` : ceux qu'il n'a pas visés, et qui partent ; `tropTard` : déjà partis. */
export function texteStop(arretes: Carte[], { tropTard = 0, autres = 0 } = {}): string {
  if (!arretes.length) return tropTard ? "Trop tard, c'est parti." : "";
  return [
    arretes.length < 3 ? `Arrêté : ${arretes.map(nomCarte).join(", ")}.` : autres || tropTard ? `Arrêté pour ${arretes.length} ${arretes.every(estMail) ? "mails" : "envois"}.` : "Arrêté, rien n'est parti.",
    autres ? (autres > 1 ? `Les ${autres} autres partent bien.` : "L'autre part bien.") : "",
    tropTard ? (tropTard > 1 ? `${tropTard} étaient déjà partis.` : "Un autre était déjà parti.") : "",
  ].filter(Boolean).join(" ");
}
