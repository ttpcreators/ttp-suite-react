// La page de vente privée d'une marque (docs/pages-de-vente.md). Le contenu vient de la fonction
// `proposition` ; en aperçu (?apercu=1, dans l'éditeur de TTP Suite), il vient de la fenêtre qui
// l'affiche, et rien ne part. Tout texte est posé avec textContent, jamais en HTML.
"use strict";
(() => {
  const API = "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/proposition";
  const $ = (i) => document.getElementById(i);
  const par = new URLSearchParams(location.search);
  const apercu = par.get("apercu") === "1" && window.parent !== window;
  const jeton = par.get("p") || "";
  const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Sur téléphone, les formules sont des cartes toutes ouvertes (style.css, 700px).
  const petit = matchMedia("(max-width:700px)");

  /** Un élément : h("p", { class: "x" }, "texte", autre). */
  const h = (tag, att, ...enfants) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(att || {})) if (v !== null && v !== undefined && v !== false) v === true ? e.setAttribute(k, "") : e.setAttribute(k, v);
    e.append(...enfants.flat().filter((x) => x !== null && x !== undefined && x !== ""));
    return e;
  };
  /** Les espaces insécables et les apostrophes du français. */
  const fr = (s) => String(s ?? "").replace(/ ([:?!;€%»])/g, "\u00a0$1").replace(/« /g, "«\u00a0").replace(/(\p{L})'(?=\p{L})/gu, "$1’");
  const n = (v) => Math.round(v).toLocaleString("fr-FR").replace(/\s/g, "\u00a0");
  const eur = (v) => `${n(v)}\u00a0€`;
  const jourFr = (iso) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "");
  const pose = (id, ...x) => $(id).replaceChildren(...x.flat().filter((y) => y !== "" && y !== null));
  const titre = (id, t) => pose(id, t.fin ? `${fr(t.fin)} ` : "", t.gras ? h("b", {}, fr(t.gras)) : "");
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
  const dire = (id, e) => { $(id).textContent = e ? ERREURS[e] || "L’envoi n’est pas parti. Réessayez dans un instant." : ""; $(id).hidden = !e; };

  // ── Les montants : mêmes règles que le serveur, qui les recalcule ────────────
  let P = null, qui = "", f = "", opt = new Set();
  const createur = () => P.createurs.find((c) => c.cle === qui);
  const formule = (k) => P.formules.find((x) => x.id === k);
  const base = (k) => createur().prix[k] || 0;
  const plus = (k) => P.options.filter((o) => opt.has(o.id) && !o.incluse.includes(k)).map((o) => ({ nom: o.nom, montant: Math.round((base(k) * o.pct) / 100) }));
  const total = (k) => base(k) + plus(k).reduce((s, o) => s + o.montant, 0);
  const affiche = {};
  function prix(e, k) {
    const a = affiche[k] ?? total(k), b = total(k), t0 = performance.now();
    affiche[k] = b;
    if (!b) { e.textContent = "Sur devis"; return; }
    if (calme || a === b) { e.textContent = eur(b); return; }
    const pas = (t) => {
      if (affiche[k] !== b || !e.isConnected) return;
      const x = Math.min(1, (t - t0) / 420), y = 1 - (1 - x) ** 4;
      e.textContent = eur(a + (b - a) * y);
      if (x < 1) requestAnimationFrame(pas);
    };
    requestAnimationFrame(pas);
  }

  function choixEnCours() {
    for (const e of document.querySelectorAll("[data-prix]")) prix(e, e.dataset.prix);
    const r = $(`r-${qui}`);
    if (r) r.checked = true;
    for (const e of document.querySelectorAll("[data-comparer]")) {
      const c = formule(e.dataset.comparer).comparer, x = c ? base(c.avec) * c.fois - base(e.dataset.comparer) : 0;
      e.textContent = x > 0 && base(c.avec) ? fr(`${eur(x)} de moins que ${c.fois} fois « ${formule(c.avec).nom} ».`) : "";
    }
    for (const e of document.querySelectorAll("[data-li]")) {
      const o = e.dataset.li === f;
      e.classList.toggle("on", o);
      e.querySelector("[data-f]").setAttribute("aria-expanded", o || petit.matches);
    }
    const x = formule(f);
    [...$("bob").children].forEach((e, i) => {
      const m = x && x.mois[i];
      e.classList.toggle("off", !m);
      if (m) e.querySelector("figcaption").replaceChildren(h("b", {}, fr(m)), fr(x.parMois));
    });
    for (const e of document.querySelectorAll("[data-e]")) {
      const o = P.options.find((y) => y.id === e.dataset.e);
      e.textContent = o.incluse.includes(f) ? "Déjà comprise" : opt.has(o.id) ? "Ajoutée" : "Ajouter";
    }
  }

  // ── L'affichage ─────────────────────────────────────────────────────────────
  const image = (src, alt) => { const i = h("img", { src, alt, loading: "lazy", decoding: "async" }); i.onerror = () => i.remove(); return i; };
  const film = (src, poster, att) => { const v = h("video", { src, poster: poster || null, playsinline: true, loop: true, preload: "metadata", ...att }); v.muted = true; return v; };
  let zones = [];

  function dessine(page) {
    P = page;
    if (!P.createurs.some((c) => c.cle === qui)) qui = P.createurs[0]?.cle ?? "";
    if (!P.formules.some((x) => x.id === f)) f = P.formules[0]?.id ?? "";
    opt = new Set([...opt].filter((o) => P.options.some((x) => x.id === o)));
    document.title = `Pour ${P.marque} · TTP Creators`;

    const o = P.ouverture;
    for (const e of [...$("une").querySelectorAll(".fond")]) e.remove();
    const fond = o.video ? film(o.video, o.image, { class: "fond", autoplay: !calme }) : o.image ? h("img", { class: "fond", src: o.image, alt: "" }) : null;
    if (fond) {
      $("une").prepend(fond);
      if (o.video && !calme) new IntersectionObserver(([x]) => (x.isIntersecting ? fond.play().catch(() => {}) : fond.pause())).observe(fond);
    }
    $("pour").textContent = `Pour ${P.marque}`;
    pose("titre", o.fin ? h("span", {}, fr(o.fin)) : "", o.fin && o.gras ? " " : "", o.gras ? h("b", {}, fr(o.gras)) : "");
    // Un grand titre long rapetisse au lieu de déborder.
    const long = Math.max(...`${o.fin} ${o.gras}`.split(/\s+/).map((m) => m.length), (o.fin.length + o.gras.length) / 3.4);
    $("titre").style.setProperty("--t", Math.min(1, 11 / Math.max(1, long)).toFixed(3));
    $("phrase").textContent = fr(o.phrase);
    pose("mentions", o.legende ? fr(o.legende) : "", o.legende && P.validite ? h("br") : "", P.validite ? `Valable jusqu’au ${jourFr(P.validite)}` : "");

    // L'idée
    const T = P.idee.temps;
    $("idee").hidden = !T.length;
    $("voir").textContent = T.length ? "Voir l’idée" : "Voir les formules";
    $("voirPrix").hidden = !T.length;
    $("voir").href = T.length ? "#idee" : "#formules";
    titre("tIdee", P.idee);
    $("idee").style.setProperty("--n", T.length);
    const repli = P.createurs[0]?.photo || "";
    pose("ecran", T.map((t, i) => (t.video ? film(t.video, t.image) : t.image || repli ? image(t.image || repli, "") : h("div", { class: "mot" }, String(i + 1)))));
    pose("temps", T.map((t) => h("li", {}, h("h3", {}, fr(t.titre)), h("p", {}, fr(t.texte)))));
    pose("regle", T.map(() => h("i")));
    const secondes = T.reduce((s, t) => s + t.secondes, 0);
    let reste = secondes;
    zones = T.map((t, i) => { const de = reste; reste -= t.secondes; return { a: i / T.length, b: (i + 1) / T.length, de, vers: reste }; });
    $("chrono").hidden = !secondes || calme;

    // Les créateurs
    titre("tCreateurs", P.titres.createurs);
    pose("qui", P.createurs.map((c) => h("section", { class: "qui" },
      h("figure", {}, c.photo ? image(c.photo, `Portrait de ${c.nom}`) : h("div", { class: "att" }, h("span", {}, ""), h("b", { "aria-hidden": "true" }, court(c)))),
      h("div", { class: "dit" },
        h("div", {}, h("h3", {}, fr(c.nom)), c.compte ? h("p", { class: "at" }, fr(c.compte)) : "", c.accroche ? h("p", { class: "pq" }, fr(c.accroche)) : ""),
        c.vues ? h("p", { class: "vues" }, h("strong", {}, fr(c.vues)), h("span", {}, fr(c.vuesNom))) : "",
        h("div", {}, h("dl", {}, c.chiffres.map((x) => h("div", {}, h("dt", {}, fr(x.nom)), h("dd", {}, fr(x.valeur))))),
          h("button", { class: "t", "data-qui": c.cle }, P.createurs.length > 1 ? `Voir les formules avec ${court(c)}` : "Voir les formules"))))));
    $("source").textContent = fr(P.source);

    // Les formules
    titre("tFormules", P.titres.formules);
    $("avec").hidden = P.createurs.length < 2;
    pose("avec", P.createurs.map((c) => h("label", {}, h("input", { type: "radio", name: "qui", value: c.cle, id: `r-${c.cle}` }), h("span", {}, `Avec ${court(c)}`))));
    pose("liste", P.formules.map((x) => h("div", { class: "li", "data-li": x.id },
      h("h3", {}, h("button", { "data-f": x.id, "aria-controls": `p-${x.id}` }, h("span", {}, fr(x.nom)), h("span", { "data-prix": x.id }))),
      h("div", { class: "pli", id: `p-${x.id}` }, h("div", {}, x.phrase ? h("p", {}, fr(x.phrase)) : "", h("p", {}, x.contenu ? `${fr(x.contenu)} ` : "", h("span", { "data-comparer": x.comparer ? x.id : null })),
        x.mois.length > 1 ? h("p", { class: "mens" }, fr(`${x.mois.join(", ")}${x.parMois ? ` : ${x.parMois}${/mois/i.test(x.parMois) ? "" : " par mois"}` : ""}.`)) : "",
        h("button", { class: "b p", "data-choix": x.id }, "Je choisis celle-ci"))))));
    const mois = Math.max(0, ...P.formules.map((x) => x.mois.length));
    const visuels = [...T.map((t) => t.image), ...P.createurs.map((c) => c.photo)].filter(Boolean);
    pose("bob", Array.from({ length: mois }, (_, i) => h("figure", {}, h("div", {}, visuels.length ? image(visuels[i % visuels.length], "") : h("span", { class: "num" }, String(i + 1))), h("figcaption"))));
    $("blocOpt").hidden = !P.options.length;
    pose("opts", P.options.map((x) => { const c = h("input", { type: "checkbox", value: x.id }); c.checked = opt.has(x.id); return h("label", {}, c, h("b", {}, fr(x.nom)), h("small", {}, fr(x.detail)), h("i", {}, h("span", {}, `+ ${x.pct}\u00a0%`), h("span", { "data-e": x.id }))); }));

    // La suite
    titre("tSuite", P.titres.suite);
    pose("suite", P.suite.map((e) => h("li", {}, h("h3", {}, fr(e.titre)), h("p", {}, fr(e.texte)))));
    pose("cond", [...P.conditions, P.validite ? `Cette proposition est réservée à ${P.marque}, jusqu'au ${jourFr(P.validite)}.` : ""].filter(Boolean).map((c) => h("li", {}, fr(c))));
    titre("tQuestion", P.titres.question);

    $("attente").hidden = true;
    $("coupe").hidden = true;
    $("page").hidden = false;
    if (maison && !apercu) { $("equipe").textContent = "Vous êtes connecté à TTP Suite : rien n’est compté ni envoyé depuis cette page."; $("equipe").hidden = false; }
    choixEnCours();
    avance();
  }

  function fermee(panne) {
    titre("coupeTitre", panne ? { fin: "La page ne", gras: "répond pas" } : { fin: "Cette page", gras: "n'est plus ouverte" });
    $("coupeTexte").textContent = panne ? "Rechargez-la dans un instant, ou écrivez-nous : partnerships@ttpcreators.pro" : "La proposition a expiré ou a été remplacée. Écrivez-nous et nous vous en préparons une à jour : partnerships@ttpcreators.pro";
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
  const CLE = `ttp:page-vente:${jeton.slice(0, 12)}`;
  const garde = { lire: () => { try { return localStorage.getItem(CLE); } catch { return null; } }, poser: (v) => { try { v ? localStorage.setItem(CLE, v) : localStorage.removeItem(CLE); } catch { /* cette visite seulement */ } } };
  function montreAccord(v) {
    if (v) $("acTexte").textContent = v === "oui" ? "Merci. Marc est prévenu quand vous ouvrez cette page." : "C’est noté : rien n’est compté.";
    else pose("acTexte", h("strong", {}, "Prévenir Marc quand vous ouvrez cette page\u00a0?"), " Il saura quel jour et combien de fois, pour vous rappeler au bon moment. Sans votre accord, rien n’est compté, et la page reste la même.");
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

  // ── Les gestes ──────────────────────────────────────────────────────────────
  const neuf = () => (crypto.randomUUID ? crypto.randomUUID() : "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16)));
  let envoi = "", envoiQ = neuf();
  $("avec").onchange = (e) => { qui = e.target.value; choixEnCours(); };
  $("opts").onchange = (e) => { e.target.checked ? opt.add(e.target.value) : opt.delete(e.target.value); choixEnCours(); };
  document.addEventListener("click", (e) => {
    const g = (s) => e.target.closest(s), q = g("[data-qui]"), c = g("[data-choix]"), a = g("[data-ac]"), o = g("[data-f]");
    if (o) { f = o.dataset.f; choixEnCours(); }
    if (q) { qui = q.dataset.qui; choixEnCours(); $("formules").scrollIntoView(); }
    if (a) accord(a.dataset.ac);
    if (c) {
      f = c.dataset.choix;
      if (!total(f)) { $("q").focus(); return; }
      envoi = neuf();
      dire("fdErr", "");
      pose("dt", `${fr(formule(f).nom)} `, h("b", {}, `avec ${court(createur())}`));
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
    $("faitTexte").textContent = fr(muet ? `Essai : ${formule(f).nom} avec ${court(createur())}, ${eur(t)}. Rien n'est envoyé d'ici.` : `C'est noté : ${formule(f).nom} avec ${court(createur())}, ${eur(t)}. Marc est prévenu et vous envoie le devis.`);
    $("fait").hidden = false;
    $("fait").scrollIntoView({ block: "center" });
  };
  $("faitChange").onclick = () => { $("fait").hidden = true; $("formules").scrollIntoView(); };
  $("acChange").onclick = () => montreAccord(null);
  $("revoir").onclick = () => { montreAccord(null); $("accord").scrollIntoView({ block: "center" }); };
  $("fq").onsubmit = async (e) => {
    e.preventDefault();
    const b = $("fq").querySelector("button");
    if (b.disabled) return;
    b.disabled = true;
    const r = await envoyer({ type: "question", envoi: envoiQ, message: $("q").value, nom: $("qnom").value, site: $("site").value });
    b.disabled = false;
    dire("fqErr", r.erreur);
    $("fqok").textContent = r.erreur ? "" : muet ? "Essai : rien n’est envoyé d’ici." : "Votre question est partie. Marc vous répond par mail.";
    if (!r.erreur) { $("q").value = ""; envoiQ = neuf(); }
  };

  // ── Le contenu ──────────────────────────────────────────────────────────────
  montreAccord(muet ? null : garde.lire());
  if (apercu) {
    addEventListener("message", (e) => { if (e.origin === location.origin && e.source === window.parent && e.data?.type === "ttp-page" && e.data.page) dessine(e.data.page); });
    window.parent.postMessage({ type: "ttp-page-prete" }, location.origin);
  } else {
    fetch(`${API}?p=${encodeURIComponent(jeton)}`).then(async (r) => {
      if (r.status === 404) return fermee(false);
      if (!r.ok) return fermee(true);
      dessine((await r.json()).page);
      if (garde.lire() === "oui") void envoyer({ type: "ouverture" });
    }).catch(() => fermee(true));
  }
})();
