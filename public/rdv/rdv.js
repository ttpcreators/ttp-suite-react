// Page publique « Réserver une visio avec Marc » : créneaux et réservation via la fonction
// Supabase `rdv` (supabase/functions/rdv). Aucune donnée n'est gardée dans le navigateur.
// En français ou en anglais : ?l=en ou ?l=fr dans le lien, sinon la langue du navigateur ; un
// bouton en haut change à tout moment. Les heures sont celles de Paris : ailleurs dans le monde,
// l'heure du visiteur est écrite à côté.
(function () {
  var API = "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/rdv";
  var zone = document.getElementById("creneaux");
  var formZone = document.getElementById("formulaire");
  var form = document.getElementById("form");
  var choisiEl = document.getElementById("choisi");
  var erreur = document.getElementById("erreur");
  var envoyer = document.getElementById("envoyer");
  var ok = document.getElementById("ok");
  var langue = document.getElementById("langue");
  var fuseauEl = document.getElementById("fuseau");
  var sous = document.getElementById("sous");
  var choix = null, recu = null, note = "", fait = null, jourVu = "";
  var calme = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text) e.textContent = text;
    return e;
  }
  function message(texte) {
    note = texte;
    zone.textContent = "";
    zone.appendChild(el("p", { class: "note" }, t(texte)));
  }

  // ── La langue ─────────────────────────────────────────────────────────────
  var voulue = new URLSearchParams(location.search).get("l");
  var en = voulue ? voulue === "en" : !/^fr\b/i.test(navigator.language || "fr");
  var EN = {
    "Réserver une visio · TTP Creators": "Book a video call · TTP Creators",
    "Réserver une visio avec Marc": "Book a video call with Marc",
    "Un instant…": "One moment…",
    "Ne pas remplir": "Leave empty",
    "Je suis": "I’m", "votre nom": "your name", "Votre nom": "Your name",
    "de": "from", "votre marque ou agence": "your brand or agency", "Votre marque ou agence": "Your brand or agency",
    "Envoyez-moi l’invitation à": "Send the invitation to", "votre email pro": "your work email", "Votre email pro": "Your work email",
    "Le projet en deux lignes, si vous voulez": "The project in two lines, if you like", "Votre projet, facultatif": "Your project, optional",
    "Réserver la visio": "Book the call",
    "Réservation…": "Booking…",
    "Quel jour vous arrange ?": "Which day suits you?",
    "Matin": "Morning", "Après-midi": "Afternoon", "Soir": "Evening",
    "Heures de Paris.": "Paris time.",
    "{h} chez vous": "{h} your time",
    "Plus aucun créneau libre ces deux prochaines semaines. Écrivez-nous à partnerships@ttpcreators.pro.": "Nothing left for the next two weeks. Write to us at partnerships@ttpcreators.pro.",
    "La prise de rendez-vous en ligne n’est pas ouverte pour l’instant. Écrivez-nous à partnerships@ttpcreators.pro.": "Online booking is closed for now. Write to us at partnerships@ttpcreators.pro.",
    "Les créneaux ne s’affichent pas pour l’instant. Réessayez dans un moment, ou écrivez-nous à partnerships@ttpcreators.pro.": "We can’t show the times right now. Try again in a moment, or write to us at partnerships@ttpcreators.pro.",
    "Connexion impossible. Réessayez dans un moment.": "No connection. Try again in a moment.",
    "Choisissez d’abord un créneau.": "Pick a time first.",
    "Il manque votre nom, votre marque ou un email valide.": "Your name, your brand or a valid email is missing.",
    "Ce créneau vient d’être pris. Choisissez-en un autre.": "Someone just took that time. Pick another one.",
    "La réservation n’a pas abouti. Réessayez, ou écrivez-nous à partnerships@ttpcreators.pro.": "The booking didn’t go through. Try again, or write to us at partnerships@ttpcreators.pro.",
    "C’est réservé": "You’re booked"
  };
  function t(s, v) { return ((en && EN[s]) || s).replace(/\{(\w)\}/g, function (_, k) { return (v || {})[k] || ""; }); }

  // Les textes de la page elle-même : l'original français est gardé pour pouvoir y revenir.
  var ecrits = [];
  (function () {
    var w = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
    while (w.nextNode()) (function (x, s) { if (EN[s.trim()]) ecrits.push(function () { x.data = s.replace(s.trim(), t(s.trim())); }); })(w.currentNode, w.currentNode.data);
    ["aria-label", "placeholder"].forEach(function (a) {
      document.querySelectorAll("main [" + a + "]").forEach(function (e) { var s = e.getAttribute(a); if (EN[s]) ecrits.push(function () { e.setAttribute(a, t(s)); }); });
    });
  })();
  function habiller() {
    document.documentElement.lang = en ? "en" : "fr";
    document.title = t("Réserver une visio · TTP Creators");
    ecrits.forEach(function (f) { f(); });
    langue.textContent = en ? "Français" : "English";
    langue.lang = en ? "fr" : "en";
    erreur.textContent = "";
    promesse();
    if (fait) reserve();
    else if (note) message(note);
    else if (recu) { afficher(recu); choisi(); }
  }
  /** La phrase sous le titre, avec la durée dès qu'on la connaît. */
  function promesse() {
    var d = recu && recu.duree ? recu.duree + " minutes" : "";
    deuxTons(sous, en ? (d ? ["", d, " to find ", "the creator", " you need."] : ["Let’s find ", "the creator", " you need."])
      : (d ? ["", d, " pour trouver ", "le créateur", " qu’il vous faut."] : ["Trouvons ", "le créateur", " qu’il vous faut."]));
  }

  // ── Les dates ─────────────────────────────────────────────────────────────
  /** « jeudi », « 7 », « janvier » : le jour en trois morceaux, dans la langue de la page. */
  function morceaux(jour) {
    var o = {};
    new Intl.DateTimeFormat(en ? "en-GB" : "fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).formatToParts(new Date(jour + "T12:00:00Z")).forEach(function (p) { o[p.type] = p.value; });
    return [o.weekday, o.day, o.month];
  }
  function quand(jour, h) { var s = morceaux(jour).join(" "); return s.charAt(0).toUpperCase() + s.slice(1) + (en ? " at " : " à ") + dire(h); }
  /** L'instant réel d'une heure de Paris (heure d'été comprise). */
  function instant(jour, h) {
    var vise = Date.parse(jour + "T" + h + ":00Z");
    var lu = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(vise));
    return new Date(vise - (Date.parse(lu.replace(" ", "T") + ":00Z") - vise));
  }
  /** L'heure du visiteur, seulement quand ce n'est pas la même qu'à Paris. */
  function chezVous(jour, h) {
    var d = instant(jour, h), ici = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }), jIci = d.toLocaleDateString("sv-SE");
    if (ici === h && jIci === jour) return "";
    return t("{h} chez vous", { h: (jIci === jour ? "" : morceaux(jIci)[0] + " ") + dire(ici) });
  }
  function choisi() {
    if (!choix) return;
    choisiEl.textContent = quand(choix.jour, choix.heure);
    var v = chezVous(choix.jour, choix.heure);
    fuseauEl.hidden = !v;
    fuseauEl.textContent = v ? (en ? "Paris time, " : "Heure de Paris, ") + v + "." : "";
  }

  function afficher(d) {
    recu = d;
    note = "";
    zone.textContent = "";
    if (!d.jours || !d.jours.length) {
      message("Plus aucun créneau libre ces deux prochaines semaines. Écrivez-nous à partnerships@ttpcreators.pro.");
      return;
    }
    promesse();
    zone.appendChild(el("h2", {}, t("Quel jour vous arrange ?")));
    var jours = el("div", { class: "jours" });
    var heures = el("div", {});
    var ouvert = d.jours.some(function (j) { return j.jour === jourVu; }) ? jourVu : d.jours[0].jour;
    d.jours.forEach(function (j) {
      // « jeudi 7 janvier » : le chiffre en grand, le jour au-dessus, le mois dessous.
      var m = morceaux(j.jour);
      var b = el("button", { type: "button", "aria-pressed": "false", "aria-label": m.join(" ") });
      b.appendChild(el("span", {}, m[0]));
      b.appendChild(el("b", {}, m[1]));
      b.appendChild(el("span", {}, m[2]));
      b.addEventListener("click", function () { presser(jours, b); oublier(); montrer(j, heures); });
      jours.appendChild(b);
      if (j.jour === ouvert) { presser(jours, b); montrer(j, heures); }
    });
    zone.appendChild(jours);
    zone.appendChild(heures);
    zone.appendChild(el("p", { class: "note bas" }, t("Heures de Paris.")));
  }

  /** Une phrase en deux tons : un morceau de liaison, un morceau fort, et ainsi de suite. */
  function deuxTons(p, morceaux) {
    p.textContent = "";
    morceaux.forEach(function (m, i) { if (m) p.appendChild(i % 2 ? el("span", { class: "n" }, m) : document.createTextNode(m)); });
    return p;
  }

  function presser(groupe, b) {
    var tous = groupe.querySelectorAll("button");
    for (var i = 0; i < tous.length; i++) tous[i].setAttribute("aria-pressed", tous[i] === b ? "true" : "false");
  }
  function oublier() { choix = null; formZone.hidden = true; erreur.textContent = ""; }
  function dire(h) { return en ? h : h.replace(":00", " h").replace(":", " h ").replace(/^0/, "").replace(/ /g, "\u00a0"); }

  /** Les heures d'un jour, rangées par moment. */
  function montrer(j, cible) {
    jourVu = j.jour;
    cible.textContent = "";
    [["Matin", 0, 12], ["Après-midi", 12, 18], ["Soir", 18, 24]].forEach(function (p) {
      var libres = j.heures.filter(function (h) { var n = Number(h.slice(0, 2)); return n >= p[1] && n < p[2]; });
      if (!libres.length) return;
      var bloc = el("div", { class: "moment" });
      bloc.appendChild(el("h3", {}, t(p[0])));
      var grille = el("div", { class: "heures" });
      libres.forEach(function (h) {
        var b = el("button", { type: "button", "aria-pressed": String(!!choix && choix.jour === j.jour && choix.heure === h) }, dire(h));
        b.addEventListener("click", function () {
          presser(cible, b);
          choix = { jour: j.jour, heure: h };
          erreur.textContent = "";
          choisi();
          formZone.hidden = false;
          formZone.scrollIntoView({ behavior: calme ? "auto" : "smooth", block: "nearest" });
        });
        grille.appendChild(b);
      });
      bloc.appendChild(grille);
      cible.appendChild(bloc);
    });
  }

  function charger(avis) {
    fetch(API, { method: "GET" })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.actif === false) return message("La prise de rendez-vous en ligne n’est pas ouverte pour l’instant. Écrivez-nous à partnerships@ttpcreators.pro.");
        if (!d || d.error) return message("Les créneaux ne s’affichent pas pour l’instant. Réessayez dans un moment, ou écrivez-nous à partnerships@ttpcreators.pro.");
        afficher(d);
        if (avis) zone.insertBefore(el("p", { class: "erreur", role: "alert" }, t(avis)), zone.firstChild);
      })
      .catch(function () { message("Connexion impossible. Réessayez dans un moment."); });
  }

  function reserve() {
    var v = chezVous(fait.jour, fait.heure), fin = v ? ", " + v + "." : ".";
    ok.textContent = "";
    ok.appendChild(el("h2", {}, t("C’est réservé")));
    ok.appendChild(el("p", { class: "quand" }, quand(fait.jour, fait.heure)));
    ok.appendChild(deuxTons(el("p", { class: "note" }), en ? ["", fait.duree + " minutes with Marc", ", Paris time" + fin] : ["", fait.duree + " minutes avec Marc", ", à l’heure de Paris" + fin]));
    ok.appendChild(deuxTons(el("p", { class: "note" }), en ? ["The invitation is on its way to ", fait.email, ", with the call link."] : ["L’invitation est partie à ", fait.email, ", avec le lien de la visio."]));
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    erreur.textContent = "";
    if (!choix) { erreur.textContent = t("Choisissez d’abord un créneau."); return; }
    var f = new FormData(form);
    var corps = { jour: choix.jour, heure: choix.heure, nom: String(f.get("nom") || ""), marque: String(f.get("marque") || ""), email: String(f.get("email") || ""), message: String(f.get("message") || ""), site: String(f.get("site") || ""), langue: en ? "en" : "fr" };
    if (!corps.nom.trim() || !corps.marque.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(corps.email.trim())) {
      erreur.textContent = t("Il manque votre nom, votre marque ou un email valide.");
      return;
    }
    envoyer.disabled = true;
    envoyer.textContent = t("Réservation…");
    fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); })
      .then(function (x) {
        if (x.status === 409) { oublier(); charger("Ce créneau vient d’être pris. Choisissez-en un autre."); return; }
        if (!x.d || !x.d.ok) { erreur.textContent = t("La réservation n’a pas abouti. Réessayez, ou écrivez-nous à partnerships@ttpcreators.pro."); return; }
        zone.hidden = true;
        formZone.hidden = true;
        ok.hidden = false;
        fait = { jour: corps.jour, heure: corps.heure, email: corps.email, duree: x.d.duree || 30 };
        reserve();
        ok.scrollIntoView({ block: "center" });
      })
      .catch(function () { erreur.textContent = t("Connexion impossible. Réessayez dans un moment."); })
      .then(function () { envoyer.disabled = false; envoyer.textContent = t("Réserver la visio"); });
  });

  langue.addEventListener("click", function () { en = !en; habiller(); });
  habiller();
  charger();
})();
