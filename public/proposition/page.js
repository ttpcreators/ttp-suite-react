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
    "Un instant…": "One moment…", "Votre accord": "Your consent", "Oui": "Yes", "Non": "No", "Changer d’avis": "Change my mind",
    "Voir l’idée": "See the idea", "Voir les prix": "See the prices", "Voir les prix avec {c}": "See the prices with {c}",
    "Changer mon choix": "Change my choice", "Avec quel créateur": "With which creator", "La formule": "The package", "En option": "Optional",
    "Sans engagement.": "No commitment.", "Marc vous envoie le devis.": "Marc sends you the quote.",
    "Bonjour Marc,": "Hi Marc,", "votre question ici": "your question here", "Votre question à Marc": "Your question to Marc", "Signé": "From", "votre nom": "your name",
    "Envoyer à Marc": "Send to Marc", "ou en parler en visio": "or talk on a video call",
    "Page privée préparée par TTP Creators. Elle n’utilise pas de cookie et ne garde pas votre adresse IP. Votre réponse sur les ouvertures reste dans votre navigateur ; les ouvertures comptées sont effacées avec la proposition, ou dès que vous changez d’avis. Si vous choisissez une formule ou posez une question, nous gardons votre nom et votre message pour vous répondre. Pour les voir ou les effacer : partnerships@ttpcreators.pro.": "Private page prepared by TTP Creators. It uses no cookies and does not keep your IP address. Your answer about page visits stays in your browser; counted visits are deleted with the proposal, or as soon as you change your mind. If you choose a package or ask a question, we keep your name and message so we can reply. To see or delete them: partnerships@ttpcreators.pro.",
    "Revoir mon accord sur les ouvertures": "Review my consent on page visits",
    "Page privée préparée par TTP Creators. Elle n’utilise pas de cookie et ne garde pas votre adresse IP. Comme le lien vous a été envoyé par mail, nous notons le jour où vous l’ouvrez ; vous pouvez refuser ici, tout est alors effacé. Si vous choisissez une formule ou posez une question, nous gardons votre nom et votre message pour vous répondre. Pour les voir ou les effacer : partnerships@ttpcreators.pro.": "Private page prepared by TTP Creators. It uses no cookies and does not keep your IP address. As the link was emailed to you, we note the day you open it; you can refuse here, and everything is then deleted. If you choose a package or ask a question, we keep your name and message so we can reply. To see or delete them: partnerships@ttpcreators.pro.",
    "Ne pas suivre mes visites": "Do not track my visits", "C’est noté : vos visites ne sont plus suivies.": "Noted: your visits are no longer tracked.",
    "Vous ne signez rien ici.": "You sign nothing here.", "Marc vous envoie le devis, vous décidez ensuite.": "Marc sends you the quote, then you decide.",
    "Votre nom": "Your name", "Recevoir mon devis": "Get my quote", "Revenir à la page": "Back to the page",
    "Trop d’envois aujourd’hui. Écrivez-nous : partnerships@ttpcreators.pro": "Too many messages today. Write to us: partnerships@ttpcreators.pro",
    "Cette page vient d’être fermée. Écrivez-nous : partnerships@ttpcreators.pro": "This page has just been closed. Write to us: partnerships@ttpcreators.pro",
    "La proposition vient d’être mise à jour. Rechargez la page pour voir les montants à jour.": "The proposal has just been updated. Reload the page to see the latest prices.",
    "L’envoi n’est pas parti. Réessayez dans un instant.": "It didn't go through. Try again in a moment.",
    "Sur devis": "On request", "Demander le prix": "Ask for the price", "Je choisis « {f} »": "Choose “{f}”", "Déjà comprise": "Included",
    "Vous économisez {x}": "You save {x}", " par rapport à {n} fois « {f} ».": " compared with {n} times “{f}”.", " à chaque fois": " each time",
    "Pour {m}": "For {m}", "Proposition pour {m}": "Proposal for {m}", "Valable jusqu’au {d}": "Valid until {d}", "Portrait de {c}": "Portrait of {c}",
    "Avec {c}": "With {c}", "avec {c}": "with {c}", "Cette proposition est réservée à {m}, jusqu'au {d}.": "This proposal is for {m} only, until {d}.",
    "Vous êtes connecté à TTP Suite : rien n’est compté ni envoyé depuis cette page.": "You are signed in to TTP Suite: nothing is counted or sent from this page.",
    "La page ne": "The page is", "répond pas": "not responding", "Cette page": "This page", "n'est plus ouverte": "is no longer open",
    "Rechargez-la dans un instant, ou écrivez-nous : partnerships@ttpcreators.pro": "Reload it in a moment, or write to us: partnerships@ttpcreators.pro",
    "La proposition a expiré ou a été remplacée. Écrivez-nous et nous vous en préparons une à jour : partnerships@ttpcreators.pro": "The proposal has expired or been replaced. Write to us and we will prepare a new one: partnerships@ttpcreators.pro",
    "Merci. Marc est prévenu quand vous ouvrez cette page.": "Thank you. Marc is notified when you open this page.", "C’est noté : rien n’est compté.": "Noted: nothing is counted.",
    "Prévenir Marc de vos visites ?": "Let Marc know about your visits?",
    " Il voit le jour et le nombre, pour vous rappeler au bon moment. Si c’est non, rien n’est compté et la page reste la même.": " He sees the day and the number, to call you at the right moment. If not, nothing is counted and the page stays the same.",
    "Total": "Total",
    "Essai : {f} avec {c}, {x}. Rien n'est envoyé d'ici.": "Test: {f} with {c}, {x}. Nothing is sent from here.",
    "C'est noté : {f} avec {c}, {x}. Marc vous envoie le devis.": "Noted: {f} with {c}, {x}. Marc sends you the quote.",
    "Essai : rien n’est envoyé d’ici.": "Test: nothing is sent from here.", "Votre question est partie. Marc vous répond par mail.": "Your question has been sent. Marc will reply by email.",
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
      for (const a of document.querySelectorAll('a[href^="/rdv/"]')) ecrits.push(() => { a.href = en ? "/rdv/?l=en" : "/rdv/"; });
    }
    for (const f of ecrits) f();
  }
  /** Les espaces insécables et les apostrophes ; en anglais, les deux-points restent collés. */
  const fr = (s) => (en ? String(s ?? "") : String(s ?? "").replace(/ ([:?!;€%»])/g, "\u00a0$1").replace(/« /g, "«\u00a0")).replace(/(\d) (?=\p{L}{2})/gu, "$1\u00a0").replace(/(\p{L})'(?=\p{L})/gu, "$1’");
  const n = (v) => Math.round(v).toLocaleString(en ? "en-GB" : "fr-FR").replace(/\s/g, "\u00a0");
  const eur = (v) => (en ? `€${n(v)}` : `${n(v)}\u00a0€`);
  const jourFr = (iso) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString(en ? "en-GB" : "fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");
  const pose = (id, ...x) => $(id).replaceChildren(...x.flat().filter((y) => y !== "" && y !== null));
  const titre = (id, t) => pose(id, t.fin ? `${fr(t.fin)} ` : "", t.gras ? h("b", {}, fr(t.gras)) : "");
  /** « Abonnés » devient « abonnés » derrière son chiffre ; un nom de réseau et « J’aime » gardent leur majuscule. */
  const suite = (s) => (/^(Instagram|TikTok|YouTube|Facebook|Snapchat|Reels?\b|J’)|^.\p{Lu}/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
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
  const ERREURS = {
    trop: "Trop d’envois aujourd’hui. Écrivez-nous : partnerships@ttpcreators.pro",
    fermee: "Cette page vient d’être fermée. Écrivez-nous : partnerships@ttpcreators.pro",
    change: "La proposition vient d’être mise à jour. Rechargez la page pour voir les montants à jour.",
  };
  const dire = (id, e) => { $(id).textContent = e ? tr(ERREURS[e] || "L’envoi n’est pas parti. Réessayez dans un instant.") : ""; $(id).hidden = !e; };

  // ── Les montants : mêmes règles que le serveur, qui les recalcule ────────────
  let P = null, qui = "", f = "", opt = new Set();
  const createur = () => P.createurs.find((c) => c.cle === qui);
  const formule = (k) => P.formules.find((x) => x.id === k);
  const base = (k) => createur().prix[k] || 0;
  const plus = (k) => P.options.filter((o) => opt.has(o.id) && !o.incluse.includes(k)).map((o) => ({ nom: o.nom, montant: Math.round((base(k) * o.pct) / 100) }));
  const total = (k) => base(k) + plus(k).reduce((s, o) => s + o.montant, 0);
  function choixEnCours() {
    for (const e of document.querySelectorAll("[data-prix]")) e.textContent = base(e.dataset.prix) ? eur(base(e.dataset.prix)) : tr("Sur devis");
    const r = $(`r-${qui}`), rf = $(`f-${f}`);
    if (r) r.checked = true;
    if (rf) rf.checked = true;
    for (const e of document.querySelectorAll("[data-comparer]")) {
      const c = formule(e.dataset.comparer).comparer, x = c ? base(c.avec) * c.fois - base(e.dataset.comparer) : 0;
      e.replaceChildren(...(x > 0 && base(c.avec) ? [fort(tr("Vous économisez {x}", { x: eur(x) })), fr(tr(" par rapport à {n} fois « {f} ».", { n: c.fois, f: formule(c.avec).nom }))] : []));
    }
    for (const e of document.querySelectorAll("[data-li]")) e.classList.toggle("on", e.dataset.li === f);
    $("total").textContent = f && total(f) ? eur(total(f)) : tr("Sur devis");
    $("choisir").textContent = !f || !total(f) ? tr("Demander le prix") : fr(tr("Je choisis « {f} »", { f: formule(f).nom }));
    const x = formule(f);
    [...$("bob").children].forEach((e, i) => {
      const m = x && x.mois[i];
      e.classList.toggle("off", !m);
      if (m) e.querySelector("figcaption").replaceChildren(h("b", {}, fr(m)), fr(x.parMois));
    });
    for (const e of document.querySelectorAll("[data-e]")) {
      const o = P.options.find((y) => y.id === e.dataset.e);
      e.textContent = o.incluse.includes(f) ? tr("Déjà comprise") : f && base(f) ? `+ ${eur(Math.round((base(f) * o.pct) / 100))}` : en ? `+ ${o.pct}%` : `+ ${o.pct}\u00a0%`;
    }
  }

  // ── L'affichage ─────────────────────────────────────────────────────────────
  const image = (src, alt) => { const i = h("img", { src, alt, loading: "lazy", decoding: "async" }); i.onerror = () => i.remove(); return i; };
  const film = (src, poster, att) => { const v = h("video", { src, poster: poster || null, playsinline: true, loop: true, preload: "metadata", ...att }); v.muted = true; return v; };
  let zones = [];

  function dessine(page) {
    P = page;
    en = (P.langue || L) === "en";
    habiller();
    montreAccord(muet ? null : garde.lire());
    if (!P.createurs.some((c) => c.cle === qui)) qui = P.createurs[0]?.cle ?? "";
    if (!P.formules.some((x) => x.id === f)) f = P.formules[0]?.id ?? "";
    opt = new Set([...opt].filter((o) => P.options.some((x) => x.id === o)));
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
    $("voir").textContent = tr(T.length ? "Voir l’idée" : "Voir les prix");
    $("voirPrix").hidden = !T.length;
    $("voir").href = T.length ? "#idee" : "#formules";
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
        h("div", {}, h("h3", {}, fr(c.nom)), c.compte ? h("p", { class: "at" }, fr(c.compte)) : "", c.accroche ? h("p", { class: "pq" }, tete(c.accroche)) : ""),
        h("div", {}, h("ul", { class: "dits" }, (c.vues ? [{ valeur: c.vues, nom: c.vuesNom }] : []).concat(c.chiffres).map((x) => { const [un, ...r] = suite(fr(x.nom)).split(" "); return h("li", {}, fort(`${fr(x.valeur)} ${un}`), r.length ? ` ${r.join(" ")}` : ""); })),
          h("button", { class: "t", "data-qui": c.cle }, P.createurs.length > 1 ? tr("Voir les prix avec {c}", { c: court(c) }) : tr("Voir les prix")))))));
    pose("source", tons(P.source));

    // Les formules
    titre("tFormules", P.titres.formules);
    $("avec").hidden = P.createurs.length < 2;
    pose("avec", P.createurs.map((c) => h("label", {}, h("input", { type: "radio", name: "qui", value: c.cle, id: `r-${c.cle}` }), h("span", {}, tr("Avec {c}", { c: court(c) })))));
    const visuels = [...T.map((t) => t.image), ...P.createurs.map((c) => c.photo)].filter(Boolean);
    $("dvPour").textContent = tr("Proposition pour {m}", { m: P.marque });
    pose("dvDate", P.validite ? tons(tr("Valable jusqu’au {d}", { d: jourFr(P.validite) })) : "");
    pose("liste", P.formules.map((x) => h("label", { class: "li", "data-li": x.id },
      h("input", { type: "radio", name: "formule", value: x.id, id: `f-${x.id}` }),
      h("span", { class: "nom" }, fr(x.nom)), h("span", { class: "prix", "data-prix": x.id }),
      x.contenu ? h("span", { class: "quoi" }, tons(x.contenu)) : "",
      h("span", { class: "plus" }, x.phrase ? h("span", {}, tete(x.phrase)) : "", x.comparer ? h("span", { "data-comparer": x.id }) : "",
        x.mois.length > 1 ? h("span", { class: "bande" }, x.mois.map((m, i) => h("span", {}, visuels.length ? image(visuels[i % visuels.length], "") : "", fr(m)))) : "",
        x.mois.length > 1 && x.parMois ? h("span", { class: "rythme" }, tons(x.parMois), tr(" à chaque fois")) : ""))));
    const mois = Math.max(0, ...P.formules.map((x) => x.mois.length));
    pose("bob", Array.from({ length: mois }, (_, i) => h("figure", {}, h("div", {}, visuels.length ? image(visuels[i % visuels.length], "") : h("span", { class: "num" }, String(i + 1))), h("figcaption"))));
    $("blocOpt").hidden = !P.options.length;
    pose("opts", P.options.map((x) => { const c = h("input", { type: "checkbox", value: x.id }); c.checked = opt.has(x.id); return h("label", {}, c, h("b", {}, fr(x.nom)), h("small", {}, tons(x.detail)), h("i", { "data-e": x.id })); }));

    // La suite
    titre("tSuite", P.titres.suite);
    pose("suite", P.suite.map((e) => h("li", {}, h("h3", {}, fr(e.titre)), h("p", {}, tons(e.texte)))));
    const cond = [...P.conditions, P.validite ? tr("Cette proposition est réservée à {m}, jusqu'au {d}.", { m: P.marque, d: jourFr(P.validite) }) : ""].filter(Boolean);
    pose("cond", tons(cond.join(" ")));
    titre("tQuestion", P.titres.question);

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

  // ── L'accord sur les ouvertures ─────────────────────────────────────────────
  const CLE = `ttp:page-vente:${jeton.length === 64 ? jeton.slice(0, 12) : jeton.slice(-12)}`;
  const garde = { lire: () => { try { return localStorage.getItem(CLE); } catch { return null; } }, poser: (v) => { try { v ? localStorage.setItem(CLE, v) : localStorage.removeItem(CLE); } catch { /* cette visite seulement */ } } };
  const avecSuivi = !muet && !!suivi;
  function montreAccord(v) {
    // Lien envoyé par mail : pas de question, la page dit en bas ce qui est noté et comment refuser.
    if (avecSuivi) {
      $("accord").hidden = true;
      $("infos").textContent = fr(tr("Page privée préparée par TTP Creators. Elle n’utilise pas de cookie et ne garde pas votre adresse IP. Comme le lien vous a été envoyé par mail, nous notons le jour où vous l’ouvrez ; vous pouvez refuser ici, tout est alors effacé. Si vous choisissez une formule ou posez une question, nous gardons votre nom et votre message pour vous répondre. Pour les voir ou les effacer : partnerships@ttpcreators.pro."));
      $("revoir").textContent = tr(suivi ? "Ne pas suivre mes visites" : "C’est noté : vos visites ne sont plus suivies.");
      $("revoir").disabled = !suivi;
      return;
    }
    if (v) $("acTexte").textContent = tr(v === "oui" ? "Merci. Marc est prévenu quand vous ouvrez cette page." : "C’est noté : rien n’est compté.");
    else pose("acTexte", h("strong", {}, fr(tr("Prévenir Marc de vos visites ?"))), tr(" Il voit le jour et le nombre, pour vous rappeler au bon moment. Si c’est non, rien n’est compté et la page reste la même."));
    $("acBoutons").hidden = !!v;
    $("acChange").hidden = !v;
  }
  function accord(v) {
    const avant = garde.lire();
    if (!muet) garde.poser(v);
    montreAccord(v);
    if (v === "oui") void envoyer({ type: "ouverture" });
    else if (avant === "oui") void envoyer({ type: "retrait" });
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
  const neuf = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16)));
  let envoi = "", envoiQ = neuf();
  $("avec").onchange = (e) => { qui = e.target.value; choixEnCours(); };
  $("liste").onchange = (e) => { f = e.target.value; choixEnCours(); };
  $("opts").onchange = (e) => { e.target.checked ? opt.add(e.target.value) : opt.delete(e.target.value); choixEnCours(); };
  document.addEventListener("click", (e) => {
    const g = (s) => e.target.closest(s), q = g("[data-qui]"), c = g("#choisir"), a = g("[data-ac]");
    if (q) { qui = q.dataset.qui; choixEnCours(); $("formules").scrollIntoView(); }
    if (a) accord(a.dataset.ac);
    if (c) {
      if (!f || !total(f)) { $("q").focus(); return; }
      envoi = neuf();
      dire("fdErr", "");
      pose("dt", `${fr(formule(f).nom)} `, h("b", {}, tr("avec {c}", { c: court(createur()) })));
      const l = (a1, b1, cl) => h("div", { class: cl || null }, h("dt", {}, fr(a1)), h("dd", {}, eur(b1)));
      pose("dl", l(formule(f).nom, base(f)), plus(f).map((x) => l(x.nom, x.montant)), l("Total", total(f), "tot"));
      $("dia").showModal();
    }
  });
  $("retour").onclick = () => $("dia").close();
  $("fd").onsubmit = async (e) => {
    e.preventDefault();
    if ($("oui").disabled) return;
    $("oui").disabled = true;
    const t = total(f);
    const r = await envoyer({ type: "choix", envoi, createur: qui, formule: f, options: [...opt], total: t, nom: $("nom").value, site: $("site").value });
    $("oui").disabled = false;
    if (r.erreur) { dire("fdErr", r.erreur); return; }
    $("dia").close();
    $("faitTexte").textContent = fr(tr(muet ? "Essai : {f} avec {c}, {x}. Rien n'est envoyé d'ici." : "C'est noté : {f} avec {c}, {x}. Marc vous envoie le devis.", { f: formule(f).nom, c: court(createur()), x: eur(t) }));
    $("fait").hidden = false;
    $("fait").scrollIntoView({ block: "center" });
  };
  $("faitChange").onclick = () => { $("fait").hidden = true; $("formules").scrollIntoView(); };
  $("acChange").onclick = () => montreAccord(null);
  $("revoir").onclick = async () => {
    if (avecSuivi) {
      const c = suivi;
      $("revoir").disabled = true;
      const r = await envoyer({ type: "retrait", c });
      if (!r.erreur) suivi = "";
      montreAccord(null);
      return;
    }
    montreAccord(null);
    $("accord").scrollIntoView({ block: "center" });
  };
  $("fq").onsubmit = async (e) => {
    e.preventDefault();
    const b = $("fq").querySelector("button");
    if (b.disabled) return;
    b.disabled = true;
    const r = await envoyer({ type: "question", envoi: envoiQ, message: $("q").value, nom: $("qnom").value, site: $("site").value });
    b.disabled = false;
    dire("fqErr", r.erreur);
    $("fqok").textContent = r.erreur ? "" : tr(muet ? "Essai : rien n’est envoyé d’ici." : "Votre question est partie. Marc vous répond par mail.");
    if (!r.erreur) { $("q").value = ""; envoiQ = neuf(); }
  };

  // ── Le contenu ──────────────────────────────────────────────────────────────
  habiller();
  montreAccord(muet ? null : garde.lire());
  if (apercu) {
    addEventListener("message", (e) => { if (e.origin === location.origin && e.source === window.parent && e.data?.type === "ttp-page" && e.data.page) dessine(e.data.page); });
    window.parent.postMessage({ type: "ttp-page-prete" }, location.origin);
  } else {
    fetch(`${API}?p=${encodeURIComponent(jeton)}`).then(async (r) => {
      if (r.status === 404) return fermee(false);
      if (!r.ok) return fermee(true);
      dessine((await r.json()).page);
      if (avecSuivi) compterLecture();
      else if (garde.lire() === "oui") void envoyer({ type: "ouverture" });
    }).catch(() => fermee(true));
  }
})();
