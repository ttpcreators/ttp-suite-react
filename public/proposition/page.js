// La page de vente privée d'une marque (docs/pages-de-vente.md). Le contenu vient de la fonction
// `proposition` ; en aperçu (?apercu=1, dans l'éditeur de TTP Suite), il vient de la fenêtre qui
// l'affiche, et rien ne part. Tout texte est posé avec textContent, jamais en HTML.
"use strict";
(() => {
  const API = "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/proposition";
  const $ = (i) => document.getElementById(i);
  const par = new URLSearchParams(location.search);
  const apercu = par.get("apercu") === "1" && window.parent !== window;
  // « ?neo-3fa9c1d27b60 » : le nom, puis le code. Un ancien lien : « ?p= » et 64 signes. Le reste (fbclid…) est ignoré.
  const jeton = par.get("p") || [...par.keys()].find((k) => /^(?:[a-z0-9-]{1,30}-)?[0-9a-f]{12}$/.test(k)) || "";
  // Lien venu d'un mail de l'agence : le code du contact (docs/suivi-liens.md). Retiré de l'adresse, pour
  // qu'un lien recopié vers un collègue ne porte pas le nom d'un autre.
  let suivi = !apercu && /^[0-9a-f]{12}$/.test(par.get("c") || "") ? par.get("c") : "";
  if (par.has("c") && !apercu) history.replaceState(null, "", location.pathname + location.search.replace(/([?&])c=[^&]*(&|$)/, (_, a, b) => (b ? a : "")) + location.hash);
  const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** Un élément : h("p", { class: "x" }, "texte", autre). */
  const h = (tag, att, ...enfants) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(att || {})) if (v !== null && v !== undefined && v !== false) v === true ? e.setAttribute(k, "") : e.setAttribute(k, v);
    e.append(...enfants.flat().filter((x) => x !== null && x !== undefined && x !== ""));
    return e;
  };
  // ── La langue : celle de la page ; avant de l'avoir lue, celle du lien, sinon du navigateur ──
  const L = par.get("l");
  let en = L === "en" || (!L && !apercu && !/^fr\b/i.test(navigator.language || "fr"));
  const EN = {
    "Un instant…": "One moment…", "Voir les prix": "See the prices", "Lire l’idée": "Read the idea", "Lire les idées": "Read the ideas",
    "Avec qui": "With whom", "Votre formule": "Your package", "En option, si vous en avez besoin": "Optional, if you need it",
    "Ça vous parle ?": "Does it speak to you?", "Répondez au mail de Marc, une phrase suffit.": "Reply to Marc’s email, one sentence is enough.",
    "La première seconde": "The first second", "Le déroulé": "How it unfolds", "Votre produit": "Your product", "Dans les stories": "In the stories", "Pourquoi ça marche avec {c}": "Why it works with {c}",
    "Idée {n}": "Idea {n}", "Dans quel ordre": "In what order", "Votre campagne sur mesure": "Your own campaign", "Ajustez comme vous voulez": "Adjust it your way", "Le nombre de contenus par créateur. Le prix suit.": "How many posts per creator. The price follows.", "Chaque créateur séparément": "Each creator separately", "{c} : {x}": "{c}: {x}", "Voir la publication": "See the post", "Vidéos UGC": "UGC videos", "{p} l’unité, sans publication": "{p} each, not posted", "{n} vidéo UGC": "{n} UGC video", "{n} vidéos UGC": "{n} UGC videos", "Ajoutez au moins un contenu.": "Add at least one piece of content.", "Le bon choix si": "The right choice if", "Environ {v} vues, d’après leurs vues habituelles. Une estimation, pas une promesse.": "About {v} views, based on their usual views. An estimate, not a promise.", "Environ {v} vues, d’après ses vues habituelles. Une estimation, pas une promesse.": "About {v} views, based on the usual views. An estimate, not a promise.", "Soit {p} pour 1 000 vues.": "That is {p} per 1,000 views.",
    "Reels": "Reels", "Carrousels": "Carousels", "Photos": "Photos", "Stories": "Stories", "Enlever : {x}": "Remove: {x}", "Ajouter : {x}": "Add: {x}", "{p} l’unité": "{p} each", "{p} les 3": "{p} for 3",
    "{n} Reel": "{n} Reel", "{n} Reels": "{n} Reels", "{n} carrousel": "{n} carousel", "{n} carrousels": "{n} carousels", "{n} photo": "{n} photo", "{n} photos": "{n} photos", "{n} stories": "{n} stories",
    "Sans": "None", "{n} mois": "{n} mo.", "compris": "included", "Le détail": "The details", "À l’unité": "Priced one by one", "Remise de {x} %": "{x}% off", "Votre prix": "Your price",
    "{o}, {n} mois": "{o}, {n} months", "{o}, 1 mois": "{o}, 1 month", "Une story en plus par créateur": "One extra story per creator", "offerte": "free", "offert": "free", "Le premier mois est offert": "The first month is free", "Les {n} premiers mois sont offerts": "The first {n} months are free", "Votre calendrier": "Your schedule", "Vidéo {n}": "Video {n}", "{c} : « {i} »": "{c}: “{i}”", "{c} : une suite de « {i} »": "{c}: a follow-up to “{i}”", "{c} : idée à choisir ensemble": "{c}: an idea to choose together", "Et aussi": "And also", "par créateur": "per creator",
    "Copier mon choix": "Copy my choice", "Copié, collez-le dans votre réponse": "Copied, paste it in your reply", "Ce qui nous intéresse : {x}": "What we are interested in: {x}", "Total : {p} HT": "Total: {p} excl. VAT",
    "Sur devis": "On request", 
    "{f}, avec {c}": "{f}, with {c}", "Au lieu de {p} : vous économisez {x}.": "Instead of {p}: you save {x}.", "Et une story offerte par chaque créateur.": "Plus one free story from each creator.",
    "{p} de moins que {n} fois « {f} ».": "{p} less than {n} times “{f}”.", " et ": " and ",
    " à chaque fois": " each time", "relevé le {d}": "read on {d}", "{s}, {d}": "{s}, {d}",
    "Pour {m}": "For {m}", "Proposition pour {m}": "Proposal for {m}", "Valable jusqu’au {d}": "Valid until {d}", "Portrait de {c}": "Portrait of {c}",
    "Avec {c}": "With {c}", "Cette proposition est réservée à {m}, jusqu'au {d}.": "This proposal is for {m} only, until {d}.",
    "Vous êtes connecté à TTP Suite : rien n’est compté ni envoyé depuis cette page.": "You are signed in to TTP Suite: nothing is counted or sent from this page.",
    "La page ne": "The page is", "répond pas": "not responding", "Cette page": "This page", "n'est plus ouverte": "is no longer open",
    "Rechargez-la dans un instant, ou écrivez-nous : partnerships@ttpcreators.pro": "Reload it in a moment, or write to us: partnerships@ttpcreators.pro",
    "La proposition a expiré ou a été remplacée. Écrivez-nous et nous vous en préparons une à jour : partnerships@ttpcreators.pro": "The proposal has expired or been replaced. Write to us and we will prepare a new one: partnerships@ttpcreators.pro",
    "Page privée préparée par TTP Creators. Elle n’utilise pas de cookie, ne garde pas votre adresse IP et ne compte pas votre visite.": "Private page prepared by TTP Creators. It uses no cookies, does not keep your IP address and does not count your visit.",
    "Page privée préparée par TTP Creators. Elle n’utilise pas de cookie et ne garde pas votre adresse IP. Comme le lien vous a été envoyé par mail, nous notons le jour où vous l’ouvrez ; vous pouvez refuser ici, tout est alors effacé.": "Private page prepared by TTP Creators. It uses no cookies and does not keep your IP address. As the link was emailed to you, we note the day you open it; you can refuse here, and everything is then deleted.",
    "Ne pas suivre mes visites": "Do not track my visits", "C’est noté : vos visites ne sont plus suivies.": "Noted: your visits are no longer tracked.",
  };
  const tr = (s, v = {}) => ((en && EN[s]) || s).replace(/\{(\w)\}/g, (_, k) => v[k] ?? "");
  // Les textes écrits dans index.html : l'original est gardé, une page d'aperçu peut changer de langue.
  let ecrits = null;
  function habiller() {
    document.documentElement.lang = en ? "en" : "fr";
    if (!ecrits) {
      ecrits = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (w.nextNode()) { const x = w.currentNode, s = x.data; if (EN[s.trim()]) ecrits.push(() => { x.data = s.replace(s.trim(), tr(s.trim())); }); }
      for (const a of ["aria-label", "placeholder"]) for (const e of document.querySelectorAll(`[${a}]`)) { const s = e.getAttribute(a); if (EN[s]) ecrits.push(() => e.setAttribute(a, tr(s))); }
    }
    for (const f of ecrits) f();
  }
  /** Les espaces insécables et les apostrophes ; en anglais, les deux-points restent collés. */
  const fr = (s) => (en ? String(s ?? "") : String(s ?? "").replace(/ ([:?!;€%»])/g, "\u00a0$1").replace(/« /g, "«\u00a0")).replace(/(\d) (?=\p{L}{2})/gu, "$1\u00a0").replace(/(\p{L})'(?=\p{L})/gu, "$1’");
  const n = (v) => Math.round(v).toLocaleString(en ? "en-GB" : "fr-FR").replace(/\s/g, "\u00a0");
  const eur = (v) => (en ? `€${n(v)}` : `${n(v)}\u00a0€`);
  const jourFr = (iso) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString(en ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).replace(/^1 /, en ? "1 " : "1er ") : "");
  const pose = (id, ...x) => $(id).replaceChildren(...x.flat().filter((y) => y !== "" && y !== null));
  const titre = (id, t) => pose(id, t.fin ? `${fr(t.fin)} ` : "", t.gras ? h("b", {}, fr(t.gras)) : "");
  // Deux tons dans une phrase : l'information en noir, les mots de liaison en gris.
  const fort = (s) => h("span", { class: "n" }, s);
  /** Les quantités et les dates ressortent : « 3 Reels et 9 stories », « pendant 3 mois ». « 293 B du CGI » n'en est pas une. */
  const tons = (s) => fr(s).split(/(\d[\d\s.,]*(?:er\b)?\s?(?:%|€|[MkK]\b(?:\s(?:de\s)?\p{L}{3,})?|\p{L}{3,}|ans?\b)(?:\s\d{4}\b)?)/u).map((x, i) => (i % 2 ? fort(x.replace(/\s/g, "\u00a0")) : x));
  /** La première phrase en noir, la suite en gris (avec ses quantités en noir). */
  const tete = (s) => { const m = /^(.+?[.!?…])\s+(.+)$/su.exec(String(s ?? "").trim()); return m ? [fort(fr(m[1])), " ", tons(m[2])].flat() : [fort(fr(s))]; };
  const court = (c) => c.nom.split(" ")[0];

  // Un visiteur connecté à TTP Suite est de la maison : rien n'est compté ni envoyé.
  let maison = false;
  try {
    for (const s of [localStorage, sessionStorage]) for (let i = 0; i < s.length; i++) if (/^sb-.+-auth-token$/.test(s.key(i) || "")) maison = true;
  } catch { /* stockage fermé */ }
  const muet = apercu || maison;

  async function envoyer(corps) {
    if (muet) return { ok: true };
    try {
      const r = await fetch(API, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ p: jeton, ...corps }) });
      return r.ok ? { ok: true } : { erreur: (await r.json().catch(() => ({}))).error || "panne" };
    } catch {
      return { erreur: "reseau" };
    }
  }

  // ── Les prix : ceux des formules viennent du serveur (P.tarifs), le sur mesure de calcul.js ──
  let P = null, avec = new Set(), f = "", opt = {};
  // Ce que chaque créateur publie. `separe` : un réglage par créateur ; sinon, le même pour tous ceux choisis.
  let qs = {}, separe = false;
  const K = window.TTP_CALCUL, MAXI = { reel: 6, carrousel: 4, post: 4, lots: 6, ugc: 10 };
  const formule = (k) => P.formules.find((x) => x.id === k);
  const pris = () => P.createurs.filter((c) => avec.has(c.cle));
  const tarif = (k) => (P.tarifs[pris().map((c) => c.cle).join("+")] || {})[k];
  const liste = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")}${tr(" et ")}${l[l.length - 1]}`);
  const surMesure = () => P.createurs.every((c) => c.unites);
  /** La formule qui contient exactement ce choix, s'il y en a une. */
  const jumelle = () => P.formules.find((y) => y.q && tarif(y.id) && pris().every((c) => K.FORMATS.every((k) => y.q[k] === qs[c.cle][k])));
  const publie = (x) => x.reel + x.carrousel + x.post > 0;
  /** « 2 Reels, 1 carrousel et 6 stories ». */
  const contenu = (x) => liste([["reel", "Reel"], ["carrousel", "carrousel"], ["post", "photo"], ["ugc", "vidéo UGC"]].filter(([k]) => x[k]).map(([k, m]) => tr(`{n} ${k === "ugc" ? (x[k] > 1 ? "vidéos UGC" : m) : `${m}${x[k] > 1 ? "s" : ""}`}`, { n: x[k] })).concat(x.lots ? [tr("{n} stories", { n: x.lots * 3 })] : []));
  /** Les vidéos UGC : en plus d'une formule ou du sur mesure. Réglées pour tous, elles ne se montrent que si chacun en fait. */
  const faitUgc = (c) => !!(c.unites && c.unites.ugc);
  const montreUgc = (c) => (c ? faitUgc(c) : pris().every(faitUgc));
  const ugcDe = (c) => (surMesure() && montreUgc(separe && avec.size > 1 ? c : null) ? qs[c.cle].ugc || 0 : 0);
  /** Le choix en cours : son prix, ce qu'il contient, ses options. Sur mesure et formule au même contenu : le même prix. */
  function calcul() {
    const x = formule(f), mesure = f === "mesure";
    // Qui publie quoi. Un créateur sans contenu ne compte pas.
    const par = pris().map((c) => ({ c, quoi: mesure ? qs[c.cle] : x && x.q, ugc: ugcDe(c) })).filter((y) => !mesure || K.contenus(y.quoi) || y.ugc);
    const ugc = par.reduce((s, y) => s + (y.ugc ? y.ugc * y.c.unites.ugc : 0), 0);
    if (mesure && !ugc && !par.some((y) => publie(y.quoi))) return null;
    // L'UGC ne compte ni dans la remise ni dans le geste : `t` est le prix des contenus publiés.
    const t = mesure ? K.campagne(par.map((y) => y.c.unites), par.map((y) => y.quoi), P.geste) || { plein: 0, total: 0, pct: 0, bonus: false } : tarif(f);
    if (!t) return null;
    // La publicité se paie aussi sur l'UGC ; l'exclusivité et la republication, seulement sur ce qui est publié.
    const options = P.options.map((o) => { const pub = o.id === "pub", ferme = !pub && !t.total, deja = o.incluse.includes(f) ? 1 : 0, n = ferme ? 0 : Math.max(deja, opt[o.id] || 0); return { o, n, deja, ferme, prix: K.option(t.total, o.pct, n, Math.max(deja, o.offerts || 0)) + (pub ? K.option(ugc, o.pct, n, o.offerts) : 0) }; });
    return { t, par, ugc, options, total: t.total + ugc + options.reduce((s, y) => s + y.prix, 0) };
  }
  /** « + 1 080 € », « offert » (les premiers mois) ou « compris » (dans la formule). */
  const prixOption = (n, deja, prix) => (prix ? `+ ${eur(prix)}` : n > deja ? tr("offert") : deja ? tr("compris") : "");
  const nomFormule = () => (f === "mesure" ? tr("Votre campagne sur mesure") : (formule(f) || {}).nom || "");
  function choixEnCours() {
    if (!separe) for (const c of P.createurs) qs[c.cle].ugc = qs[pris()[0].cle].ugc || 0; // le même nombre pour tous
    for (const c of P.createurs) $(`r-${c.cle}`).checked = avec.has(c.cle);
    for (const x of P.formules) $(`f-${x.id}`).checked = x.id === f;
    for (const e of document.querySelectorAll("[data-prix]")) { const t = tarif(e.dataset.prix); e.textContent = t ? eur(t.total) : tr("Sur devis"); }
    for (const e of document.querySelectorAll("[data-comparer]")) {
      const c = formule(e.dataset.comparer).comparer, a = c && tarif(c.avec), b = tarif(e.dataset.comparer), x = a && b ? a.total * c.fois - b.total : 0;
      e.replaceChildren(...(x > 0 ? [fr(tr("{p} de moins que {n} fois « {f} ».", { p: eur(x), n: c.fois, f: formule(c.avec).nom }))] : []));
    }
    for (const e of document.querySelectorAll("[data-li]")) e.classList.toggle("on", e.dataset.li === f);
    if ($("separe")) $("separe").checked = separe;
    $("blocSepare").hidden = pris().length < 2;
    dessinePas();
    for (const e of document.querySelectorAll("[data-pas]")) {
      const k = e.dataset.pas, qui = pris().filter((c) => !e.dataset.c || c.cle === e.dataset.c), v = qs[qui[0].cle][k] || 0, l = qui.map((c) => c.unites && c.unites[k]);
      e.querySelector("output").textContent = k === "lots" ? v * 3 : v;
      e.querySelector("small").textContent = l.every(Boolean) ? tr(k === "lots" ? "{p} les 3" : k === "ugc" ? "{p} l’unité, sans publication" : "{p} l’unité", { p: eur(l.reduce((a, b) => a + b, 0)) }) : "";
      e.querySelector("[data-moins]").disabled = v <= 0;
      e.querySelector("[data-plus]").disabled = v >= MAXI[k];
    }
    const r = calcul();
    $("total").textContent = r ? eur(r.total) : f === "mesure" ? "" : tr("Sur devis");
    $("totalNom").textContent = !r && f === "mesure" ? tr("Ajoutez au moins un contenu.") : fr(tr("{f}, avec {c}", { f: nomFormule(), c: liste((r ? r.par.map((y) => y.c) : pris()).map(court)) }));
    for (const { o, n, deja, ferme, prix } of r ? r.options : P.options.map((o) => ({ o, n: 0, deja: 0, prix: 0 }))) {
      const e = $(`o-${o.id}`);
      e.hidden = !!ferme; // rien de publié : seule la publicité a un sens
      e.querySelector(".prix").textContent = prixOption(n, deja, prix);
      for (const i of e.querySelectorAll("input")) { i.checked = +i.value === n; i.disabled = +i.value < deja; }
    }
    // Le détail : rien que des lignes vraies, dans l'ordre où le prix se calcule.
    const ligne = (a, b, c) => h("div", { class: c }, h("dt", {}, fr(a)), h("dd", {}, b));
    const pct = r && r.t.plein > r.t.total ? Math.round((1 - r.t.total / r.t.plein) * 100) : 0;
    pose("detail", r ? [
      ...r.par.filter(({ quoi }) => !quoi || K.contenus(quoi)).map(({ c, quoi }) => ligne(quoi ? tr("{c} : {x}", { c: court(c), x: contenu(quoi) }) : court(c), c.unites && quoi ? eur(K.FORMATS.reduce((s, k) => s + c.unites[k] * quoi[k], 0)) : "")),
      pct ? ligne(tr("Remise de {x} %", { x: pct }), `− ${eur(r.t.plein - r.t.total)}`, "moins") : "",
      r.t.bonus ? ligne(tr("Une story en plus par créateur"), tr("offerte"), "moins") : "",
      ...r.par.filter((y) => y.ugc).map(({ c, ugc }) => ligne(tr("{c} : {x}", { c: court(c), x: contenu({ ugc }) }), eur(ugc * c.unites.ugc))),
      ...r.options.filter((x) => x.n).map((x) => ligne(tr(x.n * x.o.pas === 1 ? "{o}, 1 mois" : "{o}, {n} mois", { o: x.o.nom, n: x.n * x.o.pas }), prixOption(x.n, x.deja, x.prix))),
    ] : []);
    pose("gagne", r && r.t.plein > r.t.total ? fr(tr("Au lieu de {p} : vous économisez {x}.", { p: eur(r.total + r.t.plein - r.t.total), x: eur(r.t.plein - r.t.total) })) : "");
    // Les vues attendues : seulement si chaque créateur choisi a des vues prouvées et montrées sur la page.
    const l = r ? r.par.filter((y) => y.quoi && y.quoi.reel) : [], v = l.every((y) => y.c.vues) ? l.reduce((s, y) => s + y.c.vues * y.quoi.reel, 0) : 0;
    const pour1000 = v ? (r.t.total / v) * 1000 : 0;
    pose("vues", v ? fr(tr(l.length > 1 ? "Environ {v} vues, d’après leurs vues habituelles. Une estimation, pas une promesse." : "Environ {v} vues, d’après ses vues habituelles. Une estimation, pas une promesse.", { v: n(v) })) : "", v && pour1000 <= 25 ? ` ${fr(tr("Soit {p} pour 1 000 vues.", { p: en ? `€${pour1000.toFixed(2)}` : `${pour1000.toFixed(2).replace(".", ",")}\u00a0€` }))}` : "");
    calendrier(r);
    $("copier").disabled = !r;
    $("copier").textContent = tr("Copier mon choix");
  }
  /** Les boutons + et − : une fois pour tous, ou une fois par créateur choisi. Redessinés seulement si les créateurs changent. */
  let vusPas = "";
  function dessinePas() {
    if (!surMesure()) return;
    const l = separe && avec.size > 1 ? pris() : [null], vue = l.map((c) => `${c ? c.cle : "tous"}${montreUgc(c) ? "+" : ""}`).join();
    if (vue === vusPas) return;
    vusPas = vue;
    pose("pas", l.map((c) => [c ? h("h4", {}, fr(court(c))) : "", [["reel", "Reels"], ["carrousel", "Carrousels"], ["post", "Photos"], ["lots", "Stories"], ...(montreUgc(c) ? [["ugc", "Vidéos UGC"]] : [])].map(([k, m]) => h("div", { "data-pas": k, "data-c": c ? c.cle : "" }, h("span", {}, tr(m), h("small", {})),
      h("button", { type: "button", "data-moins": k, "aria-label": `${tr("Enlever : {x}", { x: tr(m) })}${c ? `, ${court(c)}` : ""}` }, "−"), h("output", { "aria-live": "polite" }), h("button", { type: "button", "data-plus": k, "aria-label": `${tr("Ajouter : {x}", { x: tr(m) })}${c ? `, ${court(c)}` : ""}` }, "+")))]).flat(3));
  }
  /** Tout le monde publie la même chose : celle d'une formule, ou celle du premier créateur choisi. */
  const egaliser = (v) => { const x = { ...(v || qs[pris()[0].cle]) }; for (const c of P.createurs) qs[c.cle] = { ...x, ugc: (v ? qs[c.cle].ugc : x.ugc) || 0 }; };
  const NOMS = { fr: ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"], en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] };
  /** Une vidéo par mois, chacune avec l'idée de chaque créateur : les idées de la page deviennent un programme. */
  function calendrier(r) {
    const x = formule(f), par = r ? r.par.filter((y) => y.quoi || y.ugc) : [], n = Math.max(0, ...par.map((y) => (y.quoi ? y.quoi.reel : 0))), mois = (x && x.mois.length ? x : P.formules.reduce((a, y) => (y.mois.length > a.mois.length ? y : a), { mois: [] })).mois;
    const noms = NOMS[en ? "en" : "fr"], d = noms.indexOf(mois[0]);
    const quand = (i) => mois[i] || (d >= 0 ? noms[(d + i) % 12] : "");
    // Les autres contenus : une ligne pour tous s'ils sont identiques, sinon une par créateur.
    const autres = par.map((y) => ({ c: y.c, t: contenu({ ...y.quoi, reel: 0, ugc: y.ugc }) })).filter((y) => y.t), pareil = autres.length === par.length && autres.every((y) => y.t === autres[0].t);
    $("plan").hidden = !n && !autres.length;
    const video = (c, i) => { const l = c.idees, id = l[i % Math.max(1, l.length)]; return h("li", {}, c.photo ? image(c.photo, "") : "", h("span", {}, fr(!id ? tr("{c} : idée à choisir ensemble", { c: court(c) }) : tr(i < l.length ? "{c} : « {i} »" : "{c} : une suite de « {i} »", { c: court(c), i: id.titre })))); };
    pose("mois", Array.from({ length: n }, (_, i) => h("li", {}, h("b", {}, fr(quand(i) || tr("Vidéo {n}", { n: i + 1 }))), h("ul", {}, par.filter((y) => y.quoi && y.quoi.reel > i).map((y) => video(y.c, i))))),
      autres.length ? h("li", { class: "aussi" }, h("b", {}, tr("Et aussi")), pareil ? h("p", {}, `${fr(autres[0].t)}${autres.length > 1 ? ` ${tr("par créateur")}` : ""}`) : autres.map((y) => h("p", {}, fr(tr("{c} : {x}", { c: court(y.c), x: y.t }))))) : "");
  }

  // ── L'affichage ─────────────────────────────────────────────────────────────
  const image = (src, alt) => { const i = h("img", { src, alt, loading: "lazy", decoding: "async" }); i.onerror = () => i.remove(); return i; };
  const film = (src, poster, att) => { const v = h("video", { src, poster: poster || null, playsinline: true, loop: true, preload: "metadata", ...att }); v.muted = true; return v; };
  let zones = [];

  function dessine(page) {
    P = page;
    en = (P.langue || L) === "en";
    habiller();
    infos();
    avec = new Set([...avec].filter((k) => P.createurs.some((c) => c.cle === k)));
    if (!avec.size) avec = new Set(P.createurs.map((c) => c.cle));
    for (const c of P.createurs) c.idees ||= []; // une page lue par l'ancienne fonction
    if (f !== "mesure" || !surMesure()) { if (!P.formules.some((x) => x.id === f)) f = P.formules[0]?.id ?? ""; }
    for (const c of P.createurs) qs[c.cle] ||= { ...((formule(f) || {}).q || { reel: 1, carrousel: 0, post: 0, lots: 1 }) };
    document.title = `${tr("Pour {m}", { m: P.marque })} · TTP Creators`;

    const o = P.ouverture;
    for (const e of [...$("une").querySelectorAll(".fond")]) e.remove();
    const fond = o.video ? film(o.video, o.image, { class: "fond", autoplay: !calme }) : o.image ? h("img", { class: "fond", src: o.image, alt: "" }) : null;
    if (fond) {
      $("une").prepend(fond);
      if (o.video && !calme) new IntersectionObserver(([x]) => (x.isIntersecting ? fond.play().catch(() => {}) : fond.pause())).observe(fond);
    }
    $("pour").textContent = tr("Pour {m}", { m: P.marque });
    pose("titre", o.fin ? h("span", {}, fr(o.fin)) : "", o.fin && o.gras ? " " : "", o.gras ? h("b", {}, fr(o.gras)) : "");
    // Un grand titre long rapetisse au lieu de déborder.
    const long = Math.max(...`${o.fin} ${o.gras}`.split(/\s+/).map((m) => m.length), (o.fin.length + o.gras.length) / 3.4);
    $("titre").style.setProperty("--t", Math.min(1, 11 / Math.max(1, long)).toFixed(3));
    pose("phrase", tete(o.phrase));
    pose("mentions", o.legende ? fr(o.legende) : "", o.legende && P.validite ? h("br") : "", P.validite ? tons(tr("Valable jusqu’au {d}", { d: jourFr(P.validite) })) : "");

    // L'idée
    const T = P.idee.temps;
    $("idee").hidden = !T.length;
    const idees = P.createurs.filter((c) => c.idees.length);
    $("voirIdee").hidden = !T.length && !idees.length;
    $("voirIdee").href = idees.length ? "#idees" : "#idee";
    $("voirIdee").textContent = tr(P.createurs.reduce((n, c) => n + c.idees.length, 0) > 1 ? "Lire les idées" : "Lire l’idée");
    titre("tCompris", P.titres.compris);
    $("compris").hidden = !P.compris;
    pose("comprisTexte", fr(P.compris));
    titre("tIdees", P.titres.idees);
    $("idees").hidden = !idees.length;
    // Chaque idée se lit en deux phrases ; le détail s'ouvre d'un toucher. La première de chaque créateur est ouverte sur grand écran.
    const bloc = (a, t) => (t ? h("div", {}, h("h4", {}, tr(a)), h("p", {}, fr(t))) : "");
    const grandEcran = matchMedia("(min-width:901px)").matches;
    pose("lesIdees", idees.map((c) => h("div", { class: "pourQui" },
      h("div", { class: "qui1" }, c.photo ? image(c.photo, "") : "", h("p", {}, h("b", {}, tr("Avec {c}", { c: court(c) })), c.role ? h("span", {}, fr(c.role)) : "")),
      c.idees.map((i, k) => h("details", { class: "uneIdee", open: k === 0 && grandEcran },
        h("summary", {}, h("span", { class: "no" }, tr("Idée {n}", { n: k + 1 })), h("span", { class: "ti" }, fr(i.titre)), i.resume ? h("span", { class: "re" }, fr(i.resume)) : ""),
        h("div", { class: "fond2" },
          h("div", {}, bloc("La première seconde", i.debut), i.deroule.length ? h("div", {}, h("h4", {}, tr("Le déroulé")), h("ol", { class: "plans" }, i.deroule.map((d) => h("li", {}, d.moment ? h("b", {}, fr(d.moment)) : "", h("span", {}, fr(d.texte)))))) : ""),
          h("div", {}, bloc("Votre produit", i.produit), bloc("Dans les stories", i.stories), bloc(tr("Pourquoi ça marche avec {c}", { c: court(c) }), i.pourquoi), i.format ? h("p", { class: "fo" }, fr(i.format)) : "")))))));
    titre("tIdee", P.idee);
    $("idee").style.setProperty("--n", T.length);
    const repli = P.createurs[0]?.photo || "";
    pose("ecran", T.map((t, i) => (t.video ? film(t.video, t.image) : t.image || repli ? image(t.image || repli, "") : h("div", { class: "mot" }, String(i + 1)))));
    pose("temps", T.map((t) => h("li", {}, h("h3", {}, fr(t.titre)), h("p", {}, tons(t.texte)))));
    pose("regle", T.map(() => h("i")));
    const secondes = T.reduce((s, t) => s + t.secondes, 0);
    let reste = secondes;
    zones = T.map((t, i) => { const de = reste; reste -= t.secondes; return { a: i / T.length, b: (i + 1) / T.length, de, vers: reste }; });
    $("chrono").hidden = !secondes || calme;

    // Les créateurs
    titre("tCreateurs", P.titres.createurs);
    pose("qui", P.createurs.map((c) => h("section", { class: "qui" },
      h("figure", {}, c.photo ? image(c.photo, tr("Portrait de {c}", { c: c.nom })) : h("div", { class: "att" }, h("span", {}, ""), h("b", { "aria-hidden": "true" }, court(c)))),
      h("div", { class: "dit" },
        h("div", {}, h("h3", {}, fr(c.nom)), c.role ? h("p", { class: "role" }, fr(c.role)) : "", c.compte ? h("p", { class: "at" }, fr(c.compte)) : "", c.accroche ? h("p", { class: "pq" }, fr(c.accroche)) : "",
          (c.atouts || []).length ? h("ul", { class: "atouts" }, c.atouts.map((x) => h("li", {}, fr(x)))) : "", c.choisir && P.createurs.length > 1 ? h("p", { class: "choisir" }, h("span", {}, tr("Le bon choix si")), " ", fr(c.choisir)) : ""),
        h("div", {}, h("ul", { class: c.chiffres.length > 3 ? "forts serre" : "forts" }, c.chiffres.map((x) => h("li", {}, h("b", {}, fr(x.valeur)), h("span", {}, fr(x.nom)), h("small", {}, fr(tr("{s}, {d}", { s: x.source, d: jourFr(x.date) })))))),
          h("button", { class: "t", "data-qui": c.cle }, tr("Voir les prix")))))));
    pose("source", tons(P.source));

    // Ce qu'ils ont déjà fait pour d'autres marques : rempli par Marc, jamais inventé
    const faits = P.createurs.flatMap((c) => (c.collabs || []).map((x) => ({ c, x })));
    $("preuves").hidden = !faits.length;
    if (P.titres.preuves) titre("tPreuves", P.titres.preuves);
    pose("faits", faits.map(({ c, x }) => h("li", {}, x.video ? film(x.video, x.image, { controls: true, loop: false, preload: "none" }) : x.image ? image(x.image, "") : "",
      h("h3", {}, fr(x.marque)), h("p", { class: "role" }, tr("Avec {c}", { c: court(c) })), x.quoi ? h("p", {}, fr(x.quoi)) : "",
      x.resultat ? h("p", { class: "res" }, h("b", {}, fr(x.resultat)), h("small", {}, fr(tr("{s}, {d}", { s: x.source, d: jourFr(x.date) })))) : "",
      x.avis ? h("blockquote", {}, h("p", {}, fr(en ? `“${x.avis}”` : `« ${x.avis} »`)), h("small", {}, fr(x.auteur))) : "", x.lien ? h("a", { class: "t", href: x.lien, target: "_blank", rel: "noopener noreferrer" }, tr("Voir la publication")) : "")));

    // Pourquoi ensemble
    titre("tEnsemble", P.titres.ensemble);
    $("ensemble").hidden = !P.ensemble.points.length && !P.ensemble.conseil;
    const ordre = P.ensemble.ordre || [];
    $("blocOrdre").hidden = !ordre.length;
    pose("ordre", ordre.map((x) => h("li", {}, h("b", {}, fr(x.titre)), h("p", {}, fr(x.texte)))));
    pose("raisons", P.ensemble.points.map((x) => h("div", {}, h("h3", {}, fr(x.titre)), h("p", {}, fr(x.texte)))));
    pose("conseil", fr(P.ensemble.conseil));

    // Les formules
    titre("tFormules", P.titres.formules);
    $("blocAvec").hidden = P.createurs.length < 2;
    pose("avec", P.createurs.map((c) => h("label", {}, h("input", { type: "checkbox", value: c.cle, id: `r-${c.cle}` }), h("span", {}, h("b", {}, fr(c.nom)), c.role ? h("small", {}, fr(c.role)) : ""))));
    $("dvPour").textContent = tr("Proposition pour {m}", { m: P.marque });
    pose("dvDate", P.validite ? tons(tr("Valable jusqu’au {d}", { d: jourFr(P.validite) })) : "");
    pose("liste", P.formules.map((x) => h("label", { class: "li", "data-li": x.id },
      h("input", { type: "radio", name: "formule", value: x.id, id: `f-${x.id}` }),
      h("span", { class: "nom" }, fr(x.nom)), h("span", { class: "prix", "data-prix": x.id }),
      x.contenu ? h("span", { class: "quoi" }, tons(x.contenu)) : "",
      h("span", { class: "plus" }, x.phrase ? h("span", {}, tete(x.phrase)) : "", x.comparer ? h("span", { "data-comparer": x.id }) : ""))));
    $("blocPas").hidden = !surMesure();
    vusPas = "";
    $("blocOpt").hidden = !P.options.length;
    opt = Object.fromEntries(Object.entries(opt).filter(([k]) => P.options.some((o) => o.id === k)));
    pose("opts", P.options.map((o) => h("fieldset", { class: "opt", id: `o-${o.id}` }, h("legend", {}, fr(o.nom)), h("span", { class: "prix" }), o.detail ? h("p", {}, fr(o.detail)) : "", o.offerts ? h("p", { class: "cadeau" }, fr(o.offerts * o.pas === 1 ? tr("Le premier mois est offert") : tr("Les {n} premiers mois sont offerts", { n: o.offerts * o.pas }))) : "",
      h("div", { class: "durees" }, Array.from({ length: o.max + 1 }, (_, n) => h("label", {}, h("input", { type: "radio", name: `o-${o.id}`, value: n }), h("span", {}, n ? tr("{n} mois", { n: n * o.pas }) : tr("Sans"))))))));

    // La suite
    titre("tSuite", P.titres.suite);
    pose("suite", P.suite.map((e) => h("li", {}, h("h3", {}, fr(e.titre)), h("p", {}, tons(e.texte)))));
    const cond = [...P.conditions, P.validite ? tr("Cette proposition est réservée à {m}, jusqu'au {d}.", { m: P.marque, d: jourFr(P.validite) }) : ""].filter(Boolean);
    pose("cond", tons(cond.join(" ")));
    const questions = P.questions || [];
    $("faq").hidden = !questions.length;
    if (P.titres.questions) titre("tQuestions", P.titres.questions);
    pose("questions", questions.map((x) => h("details", {}, h("summary", {}, fr(x.titre)), h("p", {}, fr(x.texte)))));

    $("attente").hidden = true;
    $("coupe").hidden = true;
    $("page").hidden = false;
    if (maison && !apercu) { $("equipe").textContent = tr("Vous êtes connecté à TTP Suite : rien n’est compté ni envoyé depuis cette page."); $("equipe").hidden = false; }
    choixEnCours();
    avance();
  }

  function fermee(panne) {
    titre("coupeTitre", panne ? { fin: tr("La page ne"), gras: tr("répond pas") } : { fin: tr("Cette page"), gras: tr("n'est plus ouverte") });
    $("coupeTexte").textContent = tr(panne ? "Rechargez-la dans un instant, ou écrivez-nous : partnerships@ttpcreators.pro" : "La proposition a expiré ou a été remplacée. Écrivez-nous et nous vous en préparons une à jour : partnerships@ttpcreators.pro");
    $("attente").hidden = true;
    $("page").hidden = true;
    $("coupe").hidden = false;
  }

  // ── L'idée, au fil du défilement ────────────────────────────────────────────
  function avance() {
    if (!P || !zones.length) return;
    const r = $("idee").getBoundingClientRect();
    const p = calme ? 0 : Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
    const visible = r.top < innerHeight && r.bottom > 0;
    zones.forEach((z, i) => {
      const q = Math.min(1, Math.max(0, (p - z.a) / (z.b - z.a))), la = p >= z.a && (p < z.b || i === zones.length - 1);
      $("regle").children[i].style.setProperty("--p", q);
      $("temps").children[i].classList.toggle("on", la);
      const e = $("ecran").children[i];
      if (e) {
        e.classList.toggle("on", la);
        if (e.tagName === "VIDEO") la && visible && !calme ? e.play().catch(() => {}) : e.pause();
      }
      if (la) {
        const s = Math.ceil(z.de + (z.vers - z.de) * q);
        $("chrono").replaceChildren(String(Math.floor(s / 60)), h("i", {}, ":"), String(s % 60).padStart(2, "0"));
      }
    });
  }
  let prevu = false;
  const bouge = () => { if (!prevu) { prevu = true; requestAnimationFrame(() => { prevu = false; avance(); }); } };
  addEventListener("scroll", bouge, { passive: true });
  addEventListener("resize", bouge);

  // ── La visite : comptée seulement si le lien vient d'un mail, et refusable en un clic ─
  const avecSuivi = !muet && !!suivi;
  function infos() {
    $("infos").textContent = fr(tr(avecSuivi
      ? "Page privée préparée par TTP Creators. Elle n’utilise pas de cookie et ne garde pas votre adresse IP. Comme le lien vous a été envoyé par mail, nous notons le jour où vous l’ouvrez ; vous pouvez refuser ici, tout est alors effacé."
      : "Page privée préparée par TTP Creators. Elle n’utilise pas de cookie, ne garde pas votre adresse IP et ne compte pas votre visite."));
    $("revoir").hidden = !avecSuivi;
    $("revoir").textContent = tr(suivi ? "Ne pas suivre mes visites" : "C’est noté : vos visites ne sont plus suivies.");
    $("revoir").disabled = !suivi;
  }

  /** Une vraie lecture : 5 secondes de page affichée et un geste (un antivirus ouvre la page, il ne la lit pas). */
  function compterLecture() {
    if (!avecSuivi || navigator.webdriver || navigator.globalPrivacyControl === true || navigator.doNotTrack === "1") return;
    let vu = 0, geste = false;
    const gestes = ["scroll", "pointermove", "pointerdown", "touchstart", "keydown"];
    const bougeIci = (e) => { if (e.isTrusted) geste = true; };
    for (const g of gestes) addEventListener(g, bougeIci, { passive: true });
    const t = setInterval(() => {
      if (document.visibilityState === "visible") vu++;
      if (!suivi || (vu >= 5 && geste)) {
        clearInterval(t);
        for (const g of gestes) removeEventListener(g, bougeIci);
        if (suivi) void envoyer({ type: "ouverture", c: suivi });
      }
    }, 1000);
  }

  // ── Les gestes ──────────────────────────────────────────────────────────────
  // Au moins un créateur reste choisi : décocher le dernier ne fait rien.
  $("avec").onchange = (e) => {
    const k = e.target.value;
    if (e.target.checked) avec.add(k); else if (avec.size > 1) avec.delete(k);
    if (!separe || avec.size < 2) { if (f === "mesure") egaliser(); separe = false; }
    if (f === "mesure" || separe) f = (jumelle() || { id: "mesure" }).id;
    choixEnCours();
  };
  $("liste").onchange = (e) => { f = e.target.value; const x = formule(f); if (x && x.q) egaliser(x.q); choixEnCours(); };
  $("separe").onchange = (e) => { separe = e.target.checked; if (!separe) { egaliser(); f = (jumelle() || { id: "mesure" }).id; } choixEnCours(); };
  $("pas").onclick = (e) => {
    const b = e.target.closest("[data-moins],[data-plus]");
    if (!b) return;
    const k = b.dataset.moins || b.dataset.plus, seul = b.closest("[data-pas]").dataset.c;
    for (const c of pris()) if (!seul || c.cle === seul) qs[c.cle] = { ...qs[c.cle], [k]: Math.max(0, Math.min(MAXI[k], (qs[c.cle][k] || 0) + (b.dataset.plus ? 1 : -1))) };
    // Une vidéo UGC s'ajoute à la formule choisie, sans la changer.
    if (k !== "ugc") f = (jumelle() || { id: "mesure" }).id;
    choixEnCours();
  };
  $("opts").onchange = (e) => { opt[e.target.name.slice(2)] = +e.target.value; choixEnCours(); };
  // Rien ne part d'ici : le choix se copie, et la marque le colle dans sa réponse si elle veut.
  $("copier").onclick = async () => {
    const r = calcul();
    if (!r) return;
    const l = [tr("Ce qui nous intéresse : {x}", { x: $("totalNom").textContent }), ...[...$("detail").children].map((d) => `- ${d.querySelector("dt").textContent}${d.querySelector("dd").textContent ? ` : ${d.querySelector("dd").textContent}` : ""}`), tr("Total : {p} HT", { p: eur(r.total) })].join("\n").replace(/\u00a0/g, " ");
    try { await navigator.clipboard.writeText(l); } catch {
      const z = h("textarea", { class: "cache" }); z.value = l; document.body.append(z); z.select(); document.execCommand("copy"); z.remove();
    }
    $("copier").textContent = tr("Copié, collez-le dans votre réponse");
  };
  document.addEventListener("click", (e) => {
    const z = e.target.closest("[data-qui]");
    if (z) { avec = new Set([z.dataset.qui]); separe = false; if (f === "mesure") f = (jumelle() || { id: "mesure" }).id; choixEnCours(); $("formules").scrollIntoView(); }
  });
  $("revoir").onclick = async () => {
    if (!suivi) return;
    $("revoir").disabled = true;
    const r = await envoyer({ type: "retrait", c: suivi });
    if (!r.erreur) suivi = "";
    infos();
  };

  // ── Le contenu ──────────────────────────────────────────────────────────────
  habiller();
  if (apercu) {
    addEventListener("message", (e) => { if (e.origin === location.origin && e.source === window.parent && e.data?.type === "ttp-page" && e.data.page) dessine(e.data.page); });
    window.parent.postMessage({ type: "ttp-page-prete" }, location.origin);
  } else {
    fetch(`${API}?p=${encodeURIComponent(jeton)}`).then(async (r) => {
      if (r.status === 404) return fermee(false);
      if (!r.ok) return fermee(true);
      const { page } = await r.json();
      if (!page || !page.tarifs) return fermee(true);
      dessine(page);
      if (avecSuivi) compterLecture();
    }).catch(() => fermee(true));
  }
})();
