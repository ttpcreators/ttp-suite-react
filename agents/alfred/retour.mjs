// Marc revient après plusieurs heures : un petit résumé, tout de suite, sans lancer Claude (sa demande du
// 1er janvier 2027 : « imaginons, pendant 6 heures, j'ai pas été disponible […] que tu puisses vite me
// remettre dans le bain, afin que je sois pas hors sujet »). L'écoute le voit revenir (moments.mjs), l'app
// dit ce qui a bougé (alfred-pont, retour.ts) : qui a répondu, qui a écrit, ce qui attend son oui, la
// première chose à faire. Rien de neuf : aucun message. Il demande lui même où il en est : Alfred répond,
// avec l'heure de départ. Jamais pendant un rendez-vous. Testé par tests/retour.test.ts.

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parisMaintenant } from "./alarmes.mjs";
import { jourFr } from "./candidatures.mjs";
import { enCapitales } from "./mise-en-page.mjs";
import { enRendezVous } from "./moments.mjs";

/** Au delà, il est déjà passé à autre chose. */
const VALABLE_MS = 30 * 60_000;
const fichier = (here) => join(here, "etat/retour.json");
const html = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const plat = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/[’ʼ]/g, "'").toLowerCase();

const DEBRIEF = /^\/(?:point|tour)\b|\b(?:debrief\w*|quoi de neuf|du nouveau|tiens[- ]moi au courant|remets?[- ]moi dans le bain|fais[- ]moi (?:un|le) (?:point|resume)|ou (?:j'en suis|on en est|en est[- ]on)|ce que j'ai (?:rate|loupe|manque)|j'ai (?:rate|loupe|manque) quoi|s'est passe quoi)\b|\b(?:qu'est[- ]ce qu\w*|quoi|ce que|c'est quoi)\b[^.?!]{0,25}\b(?:je (?:dois|peux) faire|j'ai a faire|il me reste|j'ai (?:rate|loupe|manque)|s'est passe)\b/;
/** Il demande lui même où il en est : Alfred répond, le programme n'ajoute rien. */
export const demandeDebrief = (texte) => DEBRIEF.test(plat(texte).trim());

/** « 11 h 20 », « hier 18 h 05 », « le 4 janvier » : depuis quand, dit comme on le dit. */
function quand(depuis, maintenant) {
  const [d, n, hier] = [depuis, maintenant, maintenant - 86_400_000].map((t) => parisMaintenant(new Date(t)));
  const h = `${Number(d.heure.slice(0, 2))} h ${d.heure.slice(3)}`.replace(/ 00$/, "");
  return d.jour === n.jour ? h : d.jour === hier.jour ? `hier ${h}` : `le ${jourFr(d.jour)}`;
}

/** La ligne ajoutée à son message quand il demande un débrief : Alfred sait depuis quand regarder. */
export function ligneRetour(depuis, maintenant = Date.now()) {
  const d = parisMaintenant(new Date(depuis));
  const memeJour = d.jour === parisMaintenant(new Date(maintenant)).jour;
  return `(retour : sans nouvelles de lui depuis ${quand(depuis, maintenant)} ; a_faire avec depuis « ${memeJour ? d.heure : `${d.jour} ${d.heure}`} », et commence par ce qui a bougé)`;
}

/** L'écoute l'a vu revenir : le résumé part au tour suivant. */
export const noterRetour = (here, depuis, le = Date.now()) => writeFileSync(fichier(here), JSON.stringify({ depuis, le }));
function lireRetour(here) {
  try {
    const r = JSON.parse(readFileSync(fichier(here), "utf8"));
    return Number(r.depuis) > 0 && Number(r.le) > 0 ? r : null;
  } catch {
    return null;
  }
}

const suite = (l, max = 4) => {
  const x = l.length > max ? [...l.slice(0, max - 1), `${l.length - max + 1} autres`] : l;
  return x.length > 1 ? `${x.slice(0, -1).join(", ")} et ${x.at(-1)}` : (x[0] ?? "");
};
const ecrit = (l) => `${suite(l)} ${l.length > 1 ? "t'ont" : "t'a"} écrit.`;
/** « Appeler Léa » → « appeler Léa » ; un nom propre ou un sigle au début garde sa majuscule. */
const enSuite = (s) => (/^\p{Lu}\p{Ll}+er\b/u.test(s) || /^(?:Répondre|Décider|Choisir|Faire|Voir|Relire|Lire)\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/**
 * Le message, ou null s'il n'y a rien à dire. `r` : la réponse de l'app ; `rdv` : son prochain rendez-vous du
 * jour ; `whatsapp` : les noms des discussions arrivées depuis. `journal` : ce qu'Alfred garde, sans un mot
 * venu de l'extérieur.
 */
export function messageRetour(r, { depuis, maintenant = Date.now(), rdv = null, whatsapp = [] }) {
  const marques = Array.isArray(r?.marques) ? r.marques : [];
  const createurs = Array.isArray(r?.createurs) ? r.createurs : [];
  if (!r?.neuf && !whatsapp.length) return null;
  const chaudes = marques.filter((m) => m.interessee).map((m) => m.nom);
  const autres = marques.filter((m) => !m.interessee).map((m) => m.nom);
  const oui = Number(r.oui) || 0;
  const neuves = Math.min(oui, Number(r.nouveaux) || 0);
  const lignes = [
    chaudes.length ? `${suite(chaudes)} ${chaudes.length > 1 ? "sont intéressées" : "est intéressée"}.` : "",
    autres.length ? `${suite(autres)} ${autres.length > 1 ? "ont" : "a"} répondu.` : "",
    createurs.length ? ecrit(createurs) : "",
    whatsapp.length ? `Sur WhatsApp : ${suite(whatsapp)}.` : "",
    oui ? `${oui} carte${oui > 1 ? "s attendent" : " attend"} ton oui${neuves && neuves < oui ? `, dont ${neuves} nouvelle${neuves > 1 ? "s" : ""}` : ""}.` : "",
    rdv ? `Prochain rendez-vous à ${rdv.heure.replace(":", " h ").replace(/ 00$/, "")} : ${String(rdv.titre ?? "").slice(0, 80)}.` : "",
  ].filter(Boolean);
  const p = r.premier?.texte ? r.premier : null;
  const premier = p ? `${enSuite(String(p.texte))}${p.raison ? ` (${p.raison})` : ""}.` : "";
  const titre = enCapitales(`Depuis ${quand(depuis, maintenant)}`);
  return {
    text: `👋 <b>${html(titre)}</b>\n${lignes.map(html).join("\n")}${premier ? `\n\n👉 <b>En premier :</b> ${html(premier)}` : ""}`,
    plain: [titre, ...lignes, ...(premier ? ["", `En premier : ${premier}`] : [])].join("\n"),
    journal: `(Marc est revenu : résumé envoyé, depuis ${quand(depuis, maintenant)} : ${marques.length} marque(s), ${createurs.length} créateur(s), ${whatsapp.length} sur WhatsApp, ${oui} carte(s) à valider${p ? ", et sa première tâche" : ""}. Ne le redis pas.)`,
    html: true,
    boutons: [[
      ...(oui ? [{ text: oui > 1 ? `Voir les ${oui} cartes` : "Voir la carte", callback_data: "retour-cartes" }] : []),
      { text: "Ma liste", callback_data: "retour-liste" },
    ]],
  };
}

const DEMANDES = { "retour-cartes": "/valider", "retour-liste": "Dis moi ce que je dois faire, dans l'ordre." };
/** Un bouton du résumé touché : ce qu'Alfred reçoit, sinon null. */
export const boutonRetour = (data) => (Object.hasOwn(DEMANDES, String(data)) ? DEMANDES[data] : null);

/**
 * Un essai (dès son retour, puis chaque minute pendant une demi heure si l'app ne répond pas ou s'il est en
 * rendez-vous). `demander(corps)` : l'app ; `envoyer(msg)` ; `rdvs()` : ses rendez-vous du jour ;
 * `whatsapp(depuis)` : les discussions arrivées depuis ; `occupe()` : Alfred lui répond déjà.
 */
export function creerRetour({ here, demander, envoyer, rdvs = () => [], whatsapp = () => [], absent = () => false, occupe = () => false }) {
  let enCours = false;
  return async (now = new Date()) => {
    const f = enCours ? null : lireRetour(here);
    if (!f) return false;
    const t = now.getTime();
    const { jour, heure } = parisMaintenant(now);
    if (t - f.le > VALABLE_MS || absent(jour)) {
      rmSync(fichier(here), { force: true });
      return false;
    }
    if (occupe() || enRendezVous(rdvs(), heure)) return false;
    enCours = true;
    try {
      const r = await demander({ action: "retour", depuis: f.depuis }).catch(() => null);
      if (!r?.ok) return false;
      let noms = [];
      try {
        noms = whatsapp(f.depuis);
      } catch {
        // WhatsApp illisible : déjà dit chaque jour par les pannes, le résumé part sans lui
      }
      const suivant = (rdvs() ?? []).filter((x) => /^\d{2}:\d{2}$/.test(x?.heure ?? "") && x.heure > heure).sort((a, b) => a.heure.localeCompare(b.heure))[0] ?? null;
      const msg = messageRetour(r, { depuis: f.depuis, maintenant: t, rdv: suivant, whatsapp: noms });
      if (msg) await envoyer(msg);
      rmSync(fichier(here), { force: true });
      return !!msg;
    } finally {
      enCours = false;
    }
  };
}
