// ============================================================================
// sources.mjs : la vraie source, repliée sous la réponse d'Alfred (demande de Marc, 1er janvier 2027 :
// « un drop-down qui, si en cliquant, ça m'affiche tout le texte, que je puisse aussi lire le mail »).
//
// Alfred écrit seulement où elle est, une ligne par source, à la fin de son message :
//   Mail : 1a2b3c4d5e6f7a8b · talent          le dernier message reçu de ce fil
//   Mail : 1a2b3c4d5e6f7a8b · talent · 1      un message précis (1 = le premier)
//   Discussion WhatsApp : Léa                 ses derniers messages (discussion autorisée)
//   Compte rendu : <id de l'appel>            un bouton vers la page Appels (lire_appels, [appel …])
// Le programme va chercher le vrai texte et le met sous le message, replié, avec le bouton « Ouvrir le
// mail ». Alfred ne le recopie jamais : rien d'inventé, rien de raccourci, et aucun token dépensé. Un
// appel, lui, ne s'ouvre que dans l'app : elle sait qui a le droit de le lire.
// Le texte d'un mail vient de l'extérieur : il part vers Marc, jamais dans etat/conversation.md (Alfred
// la relit), où il ne reste que l'expéditeur, l'objet et le fil. Testé par tests/sources.test.ts.
// ============================================================================

const LIGNE_MAIL = /^\s*[-•]?\s*\**Mail\**\s*:\s*\[?(?:fil\s+)?([0-9a-f]{12,20})(?:\s*[·,]\s*(?:bo[iî]te\s+)?([\w.+-]{3,60}(?:@[\w.-]*)?))?(?:\s*[·,]\s*(?:message\s+|n°\s*)?(\d{1,3}))?\s*\]?\s*$/i;
const LIGNE_WA = /^\s*[-•]?\s*\**Discussion WhatsApp\**\s*:\s*([^\n:]{2,40}?)\s*$/i;
const LIGNE_CR = /^\s*[-•]?\s*\**Compte rendu\**\s*:\s*\[?(?:(?:appel|rdv)\s+)?([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\s*\]?\s*$/i;
/** Trois sources par message au plus : au delà, ce n'est plus une mise en contexte. */
const MAX = 3;

/** Le message sans ses lignes de source, et les sources demandées (trois au plus, sans doublon). */
export function extraireSources(texte) {
  const demandes = [];
  const reste = [];
  for (const l of String(texte ?? "").split("\n")) {
    const m = LIGNE_MAIL.exec(l);
    const w = m ? null : LIGNE_WA.exec(l);
    const c = m || w ? null : LIGNE_CR.exec(l);
    const d = m
      ? { sorte: "mail", fil: m[1].toLowerCase(), boite: (m[2] ?? "").toLowerCase().replace(/@(ttpcreators\.pro)?$/, ""), rang: Number(m[3] ?? 0) }
      : w ? { sorte: "whatsapp", nom: w[1].replace(/\*+$/, "").trim() } : c ? { sorte: "appel", id: c[1].toLowerCase() } : null;
    if (!d) reste.push(l);
    else if (demandes.length < MAX && !demandes.some((x) => JSON.stringify(x) === JSON.stringify(d))) demandes.push(d);
  }
  return { texte: demandes.length ? reste.join("\n").replace(/\n{3,}/g, "\n\n").trim() : String(texte ?? ""), demandes };
}

const net = (v, n) => String(v ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
/** « Julie Martin <julie@nova.test> » : « Julie Martin, nova.test » ; une messagerie gratuite ne dit rien de plus. */
export function expediteur(de) {
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(String(de ?? ""));
  const nom = net(m?.[1], 60), adresse = net(m?.[2] ?? de, 90);
  const site = adresse.split("@")[1] ?? "";
  if (!nom) return adresse;
  return /^(gmail|hotmail|outlook|live|yahoo|icloud|me|orange|free|sfr|laposte|wanadoo|proton|protonmail)\./i.test(site) || !site ? nom : `${nom}, ${site}`;
}
/** « aujourd'hui à 9 h 05 », « hier à 21 h 29 », « mardi 30 décembre à 21 h 29 ». */
export function quand(ts, maintenant = Date.now()) {
  if (!Number(ts)) return "";
  const zone = { timeZone: "Europe/Paris" };
  const jour = (t) => new Date(t).toLocaleDateString("sv-SE", zone);
  const d = new Date(Number(ts));
  const h = d.toLocaleTimeString("fr-FR", { ...zone, hour: "numeric", minute: "2-digit" }).replace(":", " h ");
  const quel = jour(ts) === jour(maintenant) ? "aujourd'hui" : jour(ts) === jour(maintenant - 86_400_000) ? "hier" : d.toLocaleDateString("fr-FR", { ...zone, weekday: "long", day: "numeric", month: "long", ...(jour(ts).slice(0, 4) === jour(maintenant).slice(0, 4) || maintenant - ts < 120 * 86_400_000 ? {} : { year: "numeric" }) });
  return `${quel} à ${h}`;
}

/** Va chercher chaque source. `mail(d)` : la réponse du pont ; `whatsapp(nom)` : { nom, lignes } ou null. Une panne se dit, elle ne bloque rien. */
export async function chercherSources(demandes, { mail, whatsapp, maintenant = Date.now() }) {
  return Promise.all(demandes.map(async (d) => {
    try {
      if (d.sorte === "whatsapp") {
        const w = await whatsapp(d.nom);
        if (!w?.lignes?.length) return { erreur: `Pas de discussion WhatsApp à montrer pour ${d.nom}.`, journal: `(discussion WhatsApp non montrée : ${d.nom} n'est pas dans les discussions autorisées, ou rien dedans)` };
        return { icone: "💬", titre: "LES DERNIERS MESSAGES", sous: `${w.nom}, WhatsApp`, texte: w.lignes.join("\n\n"), journal: `(ses derniers messages WhatsApp montrés à Marc, repliés sous ce message : ${w.nom})` };
      }
      if (d.sorte === "appel") return { bouton: { text: "Lire le compte rendu", url: `https://app.ttpcreators.pro/?open=view&view=appels&item=${d.id}` }, journal: `(bouton vers le compte rendu montré à Marc [appel ${d.id}])` };
      const r = await mail(d);
      if (!r?.ok) return { erreur: `Le mail ne s'affiche pas ici${d.boite ? `, il est dans la boîte ${d.boite.includes("@") ? d.boite : `${d.boite}@`}` : ""}.`, journal: `(mail non montré : fil ${d.fil}, ${net(r?.error, 120) || "pont muet"} ; vérifie le fil et la boîte avec rechercher_mails)` };
      const qui = expediteur(r.de), objet = net(r.objet, 90), pieces = (r.pieces ?? []).map((p) => net(p, 60)).filter(Boolean);
      return {
        icone: "✉️", titre: "LE MAIL", sous: [qui, quand(r.ts, maintenant)].filter(Boolean).join(", "),
        detail: [objet && `« ${objet} »`, r.total > 1 && `message ${r.rang} sur ${r.total}`, pieces.length && `${pieces.length > 1 ? `${pieces.length} pièces jointes` : "pièce jointe"} : ${pieces.slice(0, 3).join(", ")}`].filter(Boolean).join(" · "),
        texte: String(r.texte ?? "").trim() || "(mail sans texte)",
        bouton: /^https:\/\//.test(String(r.url ?? "")) ? { text: "Ouvrir le mail", url: String(r.url) } : null, qui: net(String(r.de).replace(/<.*/, "").replace(/"/g, ""), 20),
        journal: `(le vrai mail montré à Marc, replié sous ce message : ${qui}, « ${objet} » [fil ${d.fil} · boîte ${net(r.boite ?? d.boite, 60)}])`,
      };
    } catch (e) {
      return { erreur: "La source ne s'affiche pas ici.", journal: `(source non montrée : ${net(e?.message, 120)})` };
    }
  }));
}

/** Ce que Marc voit d'un texte HTML : Telegram compte les caractères affichés, pas les balises. */
export const visible = (html) => String(html ?? "").replace(/<[^>]+>/g, "").replace(/&(amp|lt|gt|quot);/g, "x").length;

/**
 * Ajoute les sources sous les messages d'Alfred, repliées : la première place libre du dernier message,
 * sinon un message de plus. Un mail très long continue dans deux messages au plus, puis renvoie au bouton.
 * `limite` : caractères par message ; `decouper(texte, n)` : coupe entre deux lignes ; `echapper` : HTML.
 */
export function avecSources(messages, sources, { limite, decouper, echapper }) {
  if (!sources.length) return messages;
  const out = [...messages];
  const nouveau = () => out.push({ text: "", html: true, plain: "", journal: "" });
  const ajouter = (m, html, plain, journal) => {
    const entre = m.text.trim() && html ? "\n\n" : "";
    Object.assign(m, { text: `${m.text}${entre}${html}`, plain: `${m.plain ?? ""}${entre}${plain}`, journal: [m.journal ?? m.plain ?? "", journal].filter((x) => String(x).trim()).join("\n") });
  };
  const boutons = [];
  if (!out.length || !out.at(-1).html || out.at(-1).file) nouveau();
  for (const s of sources) {
    if (s.erreur) {
      if (visible(out.at(-1).text) + s.erreur.length > limite - 60) nouveau();
      ajouter(out.at(-1), `<i>${echapper(s.erreur)}</i>`, s.erreur, s.journal);
      continue;
    }
    if (!s.texte) {
      // Seulement un bouton : il lui faut au moins une ligne au dessus.
      const seul = visible(out.at(-1).text) ? "" : "Le compte rendu est dans l'app.";
      ajouter(out.at(-1), seul, seul, s.journal);
      boutons.push(s.bouton);
      continue;
    }
    const tete = `${s.icone ? `${s.icone} ` : ""}<b>${s.titre}</b> · ${echapper(s.sous)}${s.detail ? `\n<i>${echapper(s.detail)}</i>` : ""}`;
    let place = limite - visible(out.at(-1).text) - visible(tete) - 80;
    // Trop peu de place pour que ça vaille la peine : un message rien que pour lui.
    if (place < Math.min(900, s.texte.length) && visible(out.at(-1).text)) {
      nouveau();
      place = limite - visible(tete) - 80;
    }
    const premier = decouper(s.texte, place)[0] ?? "";
    const reste = s.texte.slice(premier.length).trim();
    const suites = reste ? decouper(reste, limite - 200) : [];
    const coupe = suites.length > 2;
    const bloc = (t) => `<blockquote expandable>${echapper(t)}</blockquote>`;
    ajouter(out.at(-1), `${tete}\n${bloc(premier)}`, `${s.titre} · ${s.sous}\n${premier}`, s.journal);
    suites.slice(0, 2).forEach((t, i) => {
      nouveau();
      const fin = coupe && i === 1 ? "\n[la fin est dans le mail]" : "";
      ajouter(out.at(-1), `<b>LA SUITE</b>\n${bloc(`${t}${fin}`)}`, `LA SUITE\n${t}${fin}`, "");
    });
    if (s.bouton) boutons.push({ ...s.bouton, qui: s.qui });
  }
  if (boutons.length) {
    // Un seul mail : « Ouvrir le mail ». Plusieurs : le nom de chacun.
    const rangee = boutons.map((b) => [{ text: boutons.length > 1 && b.qui ? `Ouvrir : ${b.qui}` : b.text, url: b.url }]);
    // Les boutons d'Alfred restent sous SON texte ; celui du mail va sous le mail.
    const m = out.at(-1);
    m.boutons = [...rangee, ...(m.boutons ?? [])];
  }
  return out;
}
