// Page publique « Réserver une visio avec Marc » : créneaux et réservation via la fonction
// Supabase `rdv` (supabase/functions/rdv). Aucune donnée n'est gardée dans le navigateur.
// En français ou en anglais : ?l=en ou ?l=fr dans le lien, sinon la langue du navigateur ; un
// bouton en haut change à tout moment. Les heures sont celles de Paris : ailleurs dans le monde,
// l'heure du visiteur est écrite à côté.
(function () {
  var API = "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/rdv";
  var id = function (x) { return document.getElementById(x); };
  var zone = id("creneaux"), formZone = id("formulaire"), form = id("form"), choisiEl = id("choisi");
  var erreur = id("erreur"), envoyer = id("envoyer"), ok = id("ok"), langue = id("langue");
  var choix = null, recu = null, etat = "", fait = null;
  var MAIL = "partnerships@ttpcreators.pro";

  var voulue = new URLSearchParams(location.search).get("l");
  var en = voulue ? voulue === "en" : !/^fr\b/i.test(navigator.language || "fr");
  var EN = {
    "Réserver une visio · TTP Creators": "Book a call · TTP Creators",
    "Réserver une visio avec Marc": "Book a video call with Marc",
    "Choisis une heure. On t'envoie le lien de l'appel.": "Pick a time. We'll send you the call link.",
    "Choisis une heure. L'appel dure {n} minutes.": "Pick a time. The call lasts {n} minutes.",
    "Un instant…": "One moment…",
    "Ne pas remplir": "Leave empty",
    "Ton nom": "Your name",
    "Ta marque ou ton @": "Your brand or your @",
    "Ton email": "Your email",
    "Tu veux parler de quoi ? (facultatif)": "What would you like to talk about? (optional)",
    "Réserver": "Book",
    "Un instant": "One moment",
    "heure de Paris": "Paris time",
    "{h} chez toi": "{h} your time",
    "Tout est pris pour les deux semaines à venir. Écris-nous : {m}": "Everything is booked for the next two weeks. Write to us: {m}",
    "La réservation est fermée pour l'instant. Écris-nous : {m}": "Booking is closed for now. Write to us: {m}",
    "Les heures ne s'affichent pas. Réessaie dans un moment, ou écris-nous : {m}": "We can't show the times right now. Try again in a moment, or write to us: {m}",
    "Pas de connexion. Réessaie dans un moment.": "No connection. Try again in a moment.",
    "Choisis d'abord une heure.": "Pick a time first.",
    "Il manque ton nom, ta marque ou un email valide.": "Your name, your brand or a valid email is missing.",
    "Cette heure vient d'être prise. Choisis-en une autre.": "Someone just took that time. Pick another one.",
    "Ça n'a pas marché. Réessaie, ou écris-nous : {m}": "That didn't work. Try again, or write to us: {m}",
    "C'est réservé": "You're booked",
    "Le lien de l'appel est parti à {e}. Pense à regarder tes spams.": "The call link is on its way to {e}. Check your spam folder too."
  };
  function t(s, v) {
    return ((en && EN[s]) || s).replace(/\{(\w)\}/g, function (_, k) { return (v || {})[k] || ""; });
  }

  // Les textes de la page elle-même : l'original français est gardé pour pouvoir y revenir.
  var fixes = [];
  var marche = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
  while (marche.nextNode()) if (EN[marche.currentNode.data.trim()]) fixes.push([marche.currentNode, marche.currentNode.data]);

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text) e.textContent = text;
    return e;
  }

  // ── Les dates ──────────────────────────────────────────────────────────────
  var loc = function () { return en ? "en-GB" : "fr-FR"; };
  var maj = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  function jourLong(jour) {
    return maj(new Date(jour + "T12:00:00Z").toLocaleDateString(loc(), { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }));
  }
  var heure = function (h) { return en ? h : h.replace(":", " h "); };
  /** L'instant réel d'une heure de Paris (heure d'été comprise). */
  function instant(jour, h) {
    var vise = Date.parse(jour + "T" + h + ":00Z");
    var lu = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(vise));
    return new Date(vise - (Date.parse(lu.replace(" ", "T") + ":00Z") - vise));
  }
  /** « (heure de Paris) », et l'heure du visiteur quand elle n'est pas la même. */
  function fuseau(jour, h) {
    var d = instant(jour, h), o = { hour: "2-digit", minute: "2-digit" };
    var ici = d.toLocaleTimeString("fr-FR", o), jIci = d.toLocaleDateString("sv-SE");
    if (ici === h && jIci === jour) return " (" + t("heure de Paris") + ")";
    var ecrit = (jIci === jour ? "" : d.toLocaleDateString(loc(), { weekday: "long" }) + " ") + heure(ici);
    return " (" + t("heure de Paris") + ", " + t("{h} chez toi", { h: ecrit }) + ")";
  }

  // ── L'affichage ────────────────────────────────────────────────────────────
  function message(cle) {
    etat = cle;
    zone.textContent = "";
    zone.appendChild(el("p", { class: "note" }, t(cle, { m: MAIL })));
  }
  function choisi() {
    if (!choix) return;
    choisiEl.textContent = jourLong(choix.jour) + (en ? " at " : " à ") + heure(choix.heure);
    id("fuseau").textContent = fuseau(choix.jour, choix.heure);
  }
  function afficher(d) {
    recu = d;
    etat = "";
    zone.textContent = "";
    if (!d.jours || !d.jours.length) { message("Tout est pris pour les deux semaines à venir. Écris-nous : {m}"); return; }
    d.jours.forEach(function (j) {
      var bloc = el("div", { class: "jour" });
      bloc.appendChild(el("h2", {}, jourLong(j.jour)));
      var heures = el("div", { class: "heures" });
      j.heures.forEach(function (h) {
        var b = el("button", { type: "button", class: "h", "aria-pressed": String(!!choix && choix.jour === j.jour && choix.heure === h) }, heure(h));
        b.addEventListener("click", function () {
          var tous = zone.querySelectorAll("button.h");
          for (var i = 0; i < tous.length; i++) tous[i].setAttribute("aria-pressed", "false");
          b.setAttribute("aria-pressed", "true");
          choix = { jour: j.jour, heure: h };
          choisi();
          formZone.hidden = false;
          formZone.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        heures.appendChild(b);
      });
      bloc.appendChild(heures);
      zone.appendChild(bloc);
    });
    id("sous").textContent = t("Choisis une heure. L'appel dure {n} minutes.", { n: String(d.duree) });
  }
  function reserve() {
    ok.textContent = "";
    ok.appendChild(el("h2", {}, t("C'est réservé")));
    ok.appendChild(el("p", {}, jourLong(fait.jour) + (en ? " at " : " à ") + heure(fait.heure) + fuseau(fait.jour, fait.heure)));
    ok.appendChild(el("p", { class: "note" }, t("Le lien de l'appel est parti à {e}. Pense à regarder tes spams.", { e: fait.email })));
  }
  function habiller() {
    document.documentElement.lang = en ? "en" : "fr";
    document.title = t("Réserver une visio · TTP Creators");
    fixes.forEach(function (x) { x[0].data = x[1].replace(x[1].trim(), t(x[1].trim())); });
    langue.textContent = en ? "Français" : "English";
    langue.lang = en ? "fr" : "en";
    erreur.textContent = "";
    if (etat) message(etat);
    else if (recu) afficher(recu);
    choisi();
    if (fait) reserve();
  }
  langue.addEventListener("click", function () { en = !en; habiller(); });

  function charger() {
    fetch(API, { method: "GET" })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.actif === false) return message("La réservation est fermée pour l'instant. Écris-nous : {m}");
        if (!d || d.error) return message("Les heures ne s'affichent pas. Réessaie dans un moment, ou écris-nous : {m}");
        afficher(d);
      })
      .catch(function () { message("Pas de connexion. Réessaie dans un moment."); });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    erreur.textContent = "";
    if (!choix) { erreur.textContent = t("Choisis d'abord une heure."); return; }
    var f = new FormData(form);
    var lu = function (k) { return String(f.get(k) || ""); };
    var corps = { jour: choix.jour, heure: choix.heure, nom: lu("nom"), marque: lu("marque"), email: lu("email"), message: lu("message"), site: lu("site"), langue: en ? "en" : "fr" };
    if (!corps.nom.trim() || !corps.marque.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(corps.email.trim())) {
      erreur.textContent = t("Il manque ton nom, ta marque ou un email valide.");
      return;
    }
    envoyer.disabled = true;
    fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); })
      .then(function (x) {
        if (x.status === 409) { erreur.textContent = t("Cette heure vient d'être prise. Choisis-en une autre."); choix = null; charger(); return; }
        if (!x.d || !x.d.ok) { erreur.textContent = t("Ça n'a pas marché. Réessaie, ou écris-nous : {m}", { m: MAIL }); return; }
        fait = { jour: corps.jour, heure: corps.heure, email: corps.email };
        zone.hidden = true;
        formZone.hidden = true;
        id("sous").hidden = true;
        ok.hidden = false;
        reserve();
      })
      .catch(function () { erreur.textContent = t("Pas de connexion. Réessaie dans un moment."); })
      .then(function () { envoyer.disabled = false; });
  });

  habiller();
  charger();
})();
