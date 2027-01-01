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
    "La première seconde": "The first second", "Ce qui se passe": "What happens", "Pourquoi ça marche avec {c}": "Why it works with {c}",
    "Sur devis": "On request", "Déjà comprise dans « {f} »": "Included in “{f}”", "+ {x} % du prix": "+ {x}% of the price",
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

  // ── Les prix : tous calculés par le serveur (P.tarifs), jamais ici ───────────
  let P = null, avec = new Set(), f = "";
  const formule = (k) => P.formules.find((x) => x.id === k);
  const pris = () => P.createurs.filter((c) => avec.has(c.cle));
  const tarif = (k) => (P.tarifs[pris().map((c) => c.cle).join("+")] || {})[k];
  const liste = (l) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")}${tr(" et ")}${l[l.length - 1]}`);
  function choixEnCours() {
    for (const c of P.createurs) $(`r-${c.cle}`).checked = avec.has(c.cle);
    if ($(`f-${f}`)) $(`f-${f}`).checked = true;
    for (const e of document.querySelectorAll("[data-prix]")) e.textContent = tarif(e.dataset.prix) ? eur(tarif(e.dataset.prix).total) : tr("Sur devis");
    for (const e of document.querySelectorAll("[data-comparer]")) {
      const c = formule(e.dataset.comparer).comparer, a = c && tarif(c.avec), b = tarif(e.dataset.comparer), x = a && b ? a.total * c.fois - b.total : 0;
      e.replaceChildren(...(x > 0 ? [fr(tr("{p} de moins que {n} fois « {f} ».", { p: eur(x), n: c.fois, f: formule(c.avec).nom }))] : []));
    }
    for (const e of document.querySelectorAll("[data-li]")) e.classList.toggle("on", e.dataset.li === f);
    const t = tarif(f), x = formule(f);
    $("total").textContent = t ? eur(t.total) : tr("Sur devis");
    $("totalNom").textContent = x ? fr(tr("{f}, avec {c}", { f: x.nom, c: liste(pris().map(court)) })) : "";
    pose("gagne", t && t.plein > t.total ? fr(tr("Au lieu de {p} : vous économisez {x}.", { p: eur(t.plein), x: eur(t.plein - t.total) })) : "", t && t.bonus ? fort(` ${fr(tr("Et une story offerte par chaque créateur."))}`) : "");
    [...$("bob").children].forEach((e, i) => {
      const m = x && x.mois[i];
      e.classList.toggle("off", !m);
      if (m) e.querySelector("figcaption").replaceChildren(h("b", {}, fr(m)), fr(x.parMois));
    });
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
    if (!P.formules.some((x) => x.id === f)) f = P.formules[0]?.id ?? "";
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
    const idees = P.createurs.filter((c) => c.idee.titre || c.idee.scene);
    $("voirIdee").hidden = !T.length && !idees.length;
    $("voirIdee").href = idees.length ? "#idees" : "#idee";
    $("voirIdee").textContent = tr(idees.length > 1 ? "Lire les idées" : "Lire l’idée");
    titre("tCompris", P.titres.compris);
    $("compris").hidden = !P.compris;
    pose("comprisTexte", fr(P.compris));
    titre("tIdees", P.titres.idees);
    $("idees").hidden = !idees.length;
    pose("lesIdees", idees.map((c) => h("article", {}, h("p", { class: "qui1" }, tr("Avec {c}", { c: court(c) })), h("h3", {}, fr(c.idee.titre)),
      [["La première seconde", c.idee.debut], ["Ce qui se passe", c.idee.scene], [tr("Pourquoi ça marche avec {c}", { c: court(c) }), c.idee.pourquoi]].filter(([, t]) => t).map(([a, t]) => h("div", {}, h("h4", {}, tr(a)), h("p", {}, fr(t)))))));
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
        h("div", {}, h("h3", {}, fr(c.nom)), c.role ? h("p", { class: "role" }, fr(c.role)) : "", c.compte ? h("p", { class: "at" }, fr(c.compte)) : "", c.accroche ? h("p", { class: "pq" }, fr(c.accroche)) : ""),
        h("div", {}, h("ul", { class: "forts" }, c.chiffres.map((x) => h("li", {}, h("b", {}, fr(x.valeur)), h("span", {}, fr(x.nom)), h("small", {}, fr(tr("{s}, {d}", { s: x.source, d: jourFr(x.date) })))))),
          h("button", { class: "t", "data-qui": c.cle }, tr("Voir les prix")))))));
    pose("source", tons(P.source));

    // Pourquoi ensemble
    titre("tEnsemble", P.titres.ensemble);
    $("ensemble").hidden = !P.ensemble.points.length && !P.ensemble.conseil;
    pose("raisons", P.ensemble.points.map((x) => h("div", {}, h("h3", {}, fr(x.titre)), h("p", {}, fr(x.texte)))));
    pose("conseil", fr(P.ensemble.conseil));

    // Les formules
    titre("tFormules", P.titres.formules);
    $("blocAvec").hidden = P.createurs.length < 2;
    pose("avec", P.createurs.map((c) => h("label", {}, h("input", { type: "checkbox", value: c.cle, id: `r-${c.cle}` }), h("span", {}, h("b", {}, fr(c.nom)), c.role ? h("small", {}, fr(c.role)) : ""))));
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
    pose("opts", P.options.map((x) => { const f1 = P.formules.filter((y) => x.incluse.includes(y.id)); return h("li", {}, h("span", { class: "n" }, fr(x.nom)), ` ${fr(x.detail ? `${x.detail}.` : "")} `, fr(tr("+ {x} % du prix", { x: x.pct })), f1.length ? `. ${fr(tr("Déjà comprise dans « {f} »", { f: f1.map((y) => y.nom).join(", ") }))}` : "", "."); }));

    // La suite
    titre("tSuite", P.titres.suite);
    pose("suite", P.suite.map((e) => h("li", {}, h("h3", {}, fr(e.titre)), h("p", {}, tons(e.texte)))));
    const cond = [...P.conditions, P.validite ? tr("Cette proposition est réservée à {m}, jusqu'au {d}.", { m: P.marque, d: jourFr(P.validite) }) : ""].filter(Boolean);
    pose("cond", tons(cond.join(" ")));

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
  $("avec").onchange = (e) => { const k = e.target.value; if (e.target.checked) avec.add(k); else if (avec.size > 1) avec.delete(k); choixEnCours(); };
  $("liste").onchange = (e) => { f = e.target.value; choixEnCours(); };
  document.addEventListener("click", (e) => {
    const q = e.target.closest("[data-qui]");
    if (q) { avec = new Set([q.dataset.qui]); choixEnCours(); $("formules").scrollIntoView(); }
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
