// Page publique « Réserver une visio avec Marc » : créneaux et réservation via la fonction
// Supabase `rdv` (supabase/functions/rdv). Aucune donnée n'est gardée dans le navigateur.
(function () {
  var API = "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/rdv";
  var zone = document.getElementById("creneaux");
  var formZone = document.getElementById("formulaire");
  var form = document.getElementById("form");
  var choisiEl = document.getElementById("choisi");
  var erreur = document.getElementById("erreur");
  var envoyer = document.getElementById("envoyer");
  var ok = document.getElementById("ok");
  var choix = null;
  var calme = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (text) e.textContent = text;
    return e;
  }
  function message(texte) {
    zone.textContent = "";
    zone.appendChild(el("p", { class: "note" }, texte));
  }

  function afficher(d) {
    zone.textContent = "";
    if (!d.jours || !d.jours.length) {
      message("Plus aucun créneau libre ces deux prochaines semaines. Écrivez-nous à partnerships@ttpcreators.pro.");
      return;
    }
    var duree = d.duree || 30;
    deuxTons(document.getElementById("sous"), ["", duree + " minutes", " pour parler de ", "votre projet", " et des ", "créateurs", " qui y correspondent."]);
    zone.appendChild(el("h2", {}, "Quel jour vous arrange ?"));
    var jours = el("div", { class: "jours" });
    var heures = el("div", {});
    d.jours.forEach(function (j, i) {
      // « jeudi 7 janvier » : le chiffre en grand, le jour au-dessus, le mois dessous.
      var m = j.label.split(" ");
      var b = el("button", { type: "button", "aria-pressed": "false", "aria-label": j.label });
      b.appendChild(el("span", {}, m[0]));
      b.appendChild(el("b", {}, m[1] || ""));
      b.appendChild(el("span", {}, m.slice(2).join(" ")));
      b.addEventListener("click", function () { presser(jours, b); oublier(); montrer(j, heures); });
      jours.appendChild(b);
      if (!i) { presser(jours, b); montrer(j, heures); }
    });
    zone.appendChild(jours);
    zone.appendChild(heures);
    zone.appendChild(el("p", { class: "note bas" }, "Heures de Paris."));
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
  function dire(h) { return h.replace(":00", " h").replace(":", " h ").replace(/^0/, "").replace(/ /g, "\u00a0"); }

  /** Les heures d'un jour, rangées par moment. */
  function montrer(j, cible) {
    cible.textContent = "";
    [["Matin", 0, 12], ["Après-midi", 12, 18], ["Soir", 18, 24]].forEach(function (p) {
      var libres = j.heures.filter(function (h) { var n = Number(h.slice(0, 2)); return n >= p[1] && n < p[2]; });
      if (!libres.length) return;
      var bloc = el("div", { class: "moment" });
      bloc.appendChild(el("h3", {}, p[0]));
      var grille = el("div", { class: "heures" });
      libres.forEach(function (h) {
        var b = el("button", { type: "button", "aria-pressed": "false" }, dire(h));
        b.addEventListener("click", function () {
          presser(cible, b);
          choix = { jour: j.jour, heure: h };
          erreur.textContent = "";
          choisiEl.textContent = j.label.charAt(0).toUpperCase() + j.label.slice(1) + " à " + dire(h);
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
        if (avis) zone.insertBefore(el("p", { class: "erreur", role: "alert" }, avis), zone.firstChild);
      })
      .catch(function () { message("Connexion impossible. Réessayez dans un moment."); });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    erreur.textContent = "";
    if (!choix) { erreur.textContent = "Choisissez d’abord un créneau."; return; }
    var f = new FormData(form);
    var corps = { jour: choix.jour, heure: choix.heure, nom: String(f.get("nom") || ""), marque: String(f.get("marque") || ""), email: String(f.get("email") || ""), message: String(f.get("message") || ""), site: String(f.get("site") || "") };
    if (!corps.nom.trim() || !corps.marque.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(corps.email.trim())) {
      erreur.textContent = "Il manque votre nom, votre marque ou un email valide.";
      return;
    }
    envoyer.disabled = true;
    envoyer.textContent = "Réservation…";
    fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); })
      .then(function (x) {
        if (x.status === 409) { oublier(); charger("Ce créneau vient d’être pris. Choisissez-en un autre."); return; }
        if (!x.d || !x.d.ok) { erreur.textContent = "La réservation n’a pas abouti. Réessayez, ou écrivez-nous à partnerships@ttpcreators.pro."; return; }
        zone.hidden = true;
        formZone.hidden = true;
        ok.hidden = false;
        ok.appendChild(el("h2", {}, "C’est réservé"));
        ok.appendChild(el("p", { class: "quand" }, x.d.quand || ""));
        ok.appendChild(deuxTons(el("p", { class: "note" }), ["", (x.d.duree || 30) + " minutes avec Marc", ", à l’heure de Paris."]));
        ok.appendChild(deuxTons(el("p", { class: "note" }), ["L’invitation est partie à ", corps.email, ", avec le lien de la visio."]));
        ok.scrollIntoView({ block: "center" });
      })
      .catch(function () { erreur.textContent = "Connexion impossible. Réessayez dans un moment."; })
      .then(function () { envoyer.disabled = false; envoyer.textContent = "Réserver la visio"; });
  });

  charger();
})();
