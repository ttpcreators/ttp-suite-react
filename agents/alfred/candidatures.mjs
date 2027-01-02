// Les candidatures présentées à Marc par l'écoute, sans lancer Claude (demande de Marc, 1er janvier
// 2027 : « tant que j'ai pas mis non ou oui, que ça me le remette. Comme ça, je suis sûr de pas passer
// à côté »). L'app garde la liste et choisit (alfred-pont, _shared/candidature.ts) : trois au plus par
// jour de travail, jamais deux jours de suite la même. Ici : l'heure (moments.mjs), le message, ses
// boutons. Un profil qu'Alfred n'a pas encore lu : il le lit d'abord (les nouvelles de l'app) ; sans sa
// lecture au bout d'une heure, Marc voit quand même ce que l'app sait. Ce qui est fait dans la journée
// est gardé dans etat/alarmes.json. Testé par tests/candidatures.test.ts.

import { lireFaits, noterFait, parisMaintenant } from "./alarmes.mjs";

const MINUTE = 60_000;
/** Rien à montrer : on redemande à l'app au bout de deux heures ; en panne ou lecture en cours : 15 minutes. */
const RIEN_MS = 120 * MINUTE;
const ESSAI_MS = 15 * MINUTE;
const LECTURE_MS = 60 * MINUTE;

const html = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « 1er janvier » ; court : « 11 janv. » (un bouton). */
export const jourFr = (j, court = false) => {
  const [m, d] = [MOIS[Number(j.slice(5, 7)) - 1], Number(j.slice(8, 10))];
  return `${d === 1 ? "1er" : d} ${court && m.length > 4 ? `${m.slice(0, m === "juillet" ? 5 : 4)}.` : m}`;
};
const PAR = { site: "par le site", mail: "par mail", dm: "en DM", whatsapp: "sur WhatsApp", recommandation: "sur recommandation" };
const AVIS = { oui: "oui", a_revoir: "à revoir", non: "non" };
const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** Le message d'une candidature : qui, depuis quand, l'avis, la lecture repliée, trois réponses. */
export function messageCandidature(c, reste = 0) {
  const titre = `CANDIDATURE · ${String(c.nom ?? "").toLocaleUpperCase("fr-FR").slice(0, 60)}`;
  // Le @ d'abord (demande de Marc, 2 janvier 2027 : « comme ça je peux regarder rapidement qui c'est ») : il s'ouvre
  // d'un toucher (mise-en-page.mjs). Pas de compte dans sa candidature : il le lit, au lieu de le chercher des yeux.
  const compte = c.compte ? `${c.compte}${/tiktok\.com/.test(c.lien ?? "") ? " (TikTok)" : ""}` : "@ pas encore trouvé";
  const qui = [compte, c.abonnes != null ? `${Number(c.abonnes).toLocaleString("fr-FR")} abonnés` : "", c.niche].filter(Boolean).join(" · ");
  const recue = `Reçue le ${jourFr(c.recue)} ${PAR[c.canal] ?? ""}`.trim();
  const etat = [
    c.montrees > 0 ? `${recue}, elle attend toujours ta réponse.` : `${recue}.`,
    c.avant ? `Déjà ${c.avant.replace(/[.\s]+$/, "")}.` : "",
    c.ecrit ? `Notre dernier message : le ${jourFr(c.ecrit)}.` : "Je ne retrouve aucune réponse de notre part.",
  ].filter(Boolean).join(" ");
  const avis = c.avis ? `Mon avis : ${AVIS[c.avis]}.` : c.lecture ? "" : "Je n'ai pas encore lu son profil.";
  const raison = c.raison ? ` ${c.raison}` : "";
  const detail = c.lecture || c.note || "";
  const suite = reste > 0 ? `\n${reste === 1 ? "Une autre attend" : `${reste} autres attendent`} derrière.` : "";
  const tete = `🙋 <b>${html(titre)}</b>\n${qui ? `${html(qui)}\n` : ""}${html(etat)}`;
  const avisHtml = avis ? `\n\n<b>${html(avis)}</b>${html(raison)}` : "";
  return {
    text: `${tete}${avisHtml}${detail ? `\n<blockquote expandable>${html(detail)}</blockquote>` : ""}${suite}`,
    plain: [titre, qui, etat, "", `${avis}${raison}`, detail, suite.trim()].filter((x, i) => x || i === 3).join("\n"),
    // Dans sa conversation : qui et l'avis. La lecture est dans l'app (candidatures), la note vient du créateur.
    journal: [titre, qui, etat, `${avis}${raison}`, `[scouting ${c.id}]`].filter(Boolean).join("\n"),
    html: true,
    boutons: [
      [{ text: "Ça m'intéresse", callback_data: `cand-oui:${c.id}` }, { text: "Pas pour nous", callback_data: `cand-non:${c.id}` }],
      [{ text: `Revoir le ${jourFr(c.revient, true)}`, callback_data: `cand-tard:${c.id}` }, ...(/^https:\/\//.test(c.lien ?? "") ? [{ text: "Voir son compte", url: c.lien }] : [])],
    ],
  };
}

const GESTES = { oui: "oui", non: "non", tard: "plus_tard" };
/** Un bouton de candidature touché : { id, geste }, sinon null. */
export function boutonCandidature(data) {
  const m = new RegExp(`^cand-(oui|non|tard):(${ID})$`, "i").exec(String(data ?? ""));
  return m ? { id: m[2], geste: GESTES[m[1]] } : null;
}

const DIT = { oui: "ça m'intéresse", non: "pas pour nous", plus_tard: "plus tard" };
const OUTIL = { oui: "interesse", non: "pas_interesse", plus_tard: "plus_tard" };
const SUITE = {
  oui: "Prépare la suite : sa réponse avec l'appel de 15 minutes et deux créneaux libres, dans le canal où il nous a écrit, en une seule carte.",
  non: "Prépare le refus, court et chaleureux, avec la vraie raison, en une seule carte.",
  plus_tard: "Personne ne lui a encore répondu : prépare deux lignes, on regarde son profil et on revient vers lui.",
};
/**
 * Après le toucher : ce qui s'affiche à la place des boutons, et ce qu'Alfred reçoit (null : rien à faire). `r` :
 * la réponse de l'app, null si elle n'a pas répondu. Le nom vient du créateur : jamais recopié dans un
 * message de Marc, Alfred relit la fiche.
 */
export function apresToucher({ id, geste }, r) {
  const note = r?.ok === true;
  const bouton = geste === "plus_tard" ? (note && r.revient ? `🕘 Revient le ${jourFr(r.revient, true)}` : "🕘 Plus tard") : geste === "oui" ? "✅ Ça m'intéresse" : "✅ Pas pour nous";
  // « Plus tard », et on lui a déjà répondu : rien à préparer.
  if (note && geste === "plus_tard" && r.ecrit) return { bouton, demande: null };
  return { bouton, demande: `(candidature) [scouting ${id}] : ${DIT[geste]}. ${note ? "C'est déjà noté dans l'app." : `L'app n'a pas pu le noter : fais le d'abord (noter_candidature, decision ${OUTIL[geste]}).`} ${SUITE[geste]}` };
}

/** La nouvelle qui demande à Alfred de lire des profils (elle le réveille, telegram.mjs presse). */
export const nouvelleALire = (ids) => ({ type: "candidatures à lire", detail: `${ids.map((id) => `[scouting ${id}]`).join(" ")} : lis le profil, puis noter_candidature (lecture, avis, raison). L'app les présente à Marc ensuite.` });

/**
 * Un tour (chaque minute). `demander(corps)` : l'app, null si elle ne répond pas ; `envoyer(msg, silence)` ;
 * `moment(now)` : est-ce le bon moment ; `faireLire(ids)` : Alfred doit lire ces profils. Renvoie le nombre de
 * candidatures montrées. Une seule fois par jour ; rien n'est compté comme vu si Telegram a refusé.
 */
export function creerCandidatures({ here, demander, envoyer, moment, faireLire, absent = () => false }) {
  let enCours = false;
  return async (now = new Date()) => {
    if (enCours) return 0;
    const { jour } = parisMaintenant(now);
    const cle = `${jour} candidatures`;
    const t = now.getTime();
    const f = lireFaits(here)[cle] ?? {};
    const vu = async (ids) => noterFait(here, cle, "aNoter", (await demander({ action: "candidature", geste: "montree", ids }).catch(() => null))?.ok ? [] : ids);
    if (!f.aNoter?.length && (f.fait || (f.attendre && t < f.attendre) || absent(jour) || !moment(now))) return 0;
    enCours = true;
    try {
      // Montrées, mais l'app ne répondait pas au moment de le noter : sinon elles reviendraient demain.
      if (f.aNoter?.length) {
        await vu(f.aNoter);
        return 0;
      }
      const sansAttendre = !!f.lecture && t - f.lecture >= LECTURE_MS;
      const r = await demander({ action: "candidatures", ...(sansAttendre ? { sansAttendre } : {}) }).catch(() => null);
      if (!r?.ok || r.jour !== jour) {
        noterFait(here, cle, "attendre", t + ESSAI_MS);
        return 0;
      }
      const liste = (Array.isArray(r.aMontrer) ? r.aMontrer : []).filter((c) => new RegExp(`^${ID}$`, "i").test(c?.id ?? "") && c.nom && c.recue && c.revient);
      if (!liste.length) {
        const aLire = (Array.isArray(r.aLire) ? r.aLire : []).slice(0, 3);
        if (aLire.length && !f.lecture) {
          await faireLire(aLire);
          noterFait(here, cle, "lecture", t);
        }
        noterFait(here, cle, "attendre", t + (aLire.length ? ESSAI_MS : RIEN_MS));
        return 0;
      }
      const vues = [];
      for (const [i, c] of liste.entries()) {
        try {
          await envoyer(messageCandidature(c, i === liste.length - 1 ? Number(r.reste) || 0 : 0), i > 0);
          vues.push(c.id);
        } catch (e) {
          console.error(`${new Date().toISOString()} candidature ${c.id} : ${e.message}`);
        }
      }
      if (!vues.length) {
        noterFait(here, cle, "attendre", t + ESSAI_MS);
        return 0;
      }
      noterFait(here, cle, "fait", t);
      await vu(vues);
      return vues.length;
    } finally {
      enCours = false;
    }
  };
}
