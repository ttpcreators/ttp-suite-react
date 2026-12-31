// La page d'un document envoyé par l'agence : /recu/?facture-2026-014-<code> (fonction `envoi`).
// Le visiteur choisit : ouvrir et confirmer (l'agence voit son nom et l'heure), ou ouvrir sans confirmer
// (rien ne part). Lire cette page n'écrit rien : aucun cookie, aucun compteur. Voir docs/envois.md.
(function () {
  var API = "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/envoi";
  var $ = function (id) { return document.getElementById(id); };
  // Ce qu'une messagerie ajoute derrière (fbclid…) est ignoré.
  var code = Array.from(new URLSearchParams(location.search).keys()).find(function (k) { return /^(?:[a-z0-9-]{1,40}-)?[0-9a-f]{24}$/.test(k); });
  var en = !/^fr\b/i.test(navigator.language || "fr");
  var d = null, etat = "attente", erreur = "", nom = "", occupe = false, lu = 0;

  var CRAYON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.952 3.048a3.58 3.58 0 0 0-5.06 0L3.94 15a3.1 3.1 0 0 0-.825 1.476L2.02 21.078a.75.75 0 0 0 .904.903l4.601-1.096a3.1 3.1 0 0 0 1.477-.825l11.95-11.95a3.58 3.58 0 0 0 0-5.06m-4 1.06a2.078 2.078 0 1 1 2.94 2.94L19 7.939L16.06 5zM15 6.062L17.94 9l-10 10c-.21.21-.474.357-.763.426l-3.416.814l.813-3.416c.069-.29.217-.554.427-.764z"/></svg>';
  var el = function (tag, texte, classe) {
    var n = document.createElement(tag);
    if (texte) n.textContent = texte;
    if (classe) n.className = classe;
    return n;
  };
  var date = function (iso, heure) {
    var x = new Date(iso), l = en ? "en-GB" : "fr-FR";
    var jour = x.toLocaleDateString(l, { day: "numeric", month: "long" }).replace(/^1 /, en ? "1 " : "1er ");
    if (!heure) return jour;
    var h = x.toLocaleTimeString(l, { hour: "2-digit", minute: "2-digit" });
    return en ? "on " + jour + " at " + h : "le " + jour + " à " + h.replace(":", " h ").replace(/^0/, "");
  };
  /** « Bien reçue par » pour une facture, « Bien reçu par » pour le reste. */
  var accord = function () { return d.type === "facture" ? "reçue" : "reçu"; };
  /** Prénom de la personne attendue, pour la saluer. */
  var prenom = function (x) { return (x || "").trim().split(/\s+/)[0]; };

  function deux(a, b) {
    var h = $("titre");
    h.textContent = "";
    if (a) { h.appendChild(el("span", a, "doux")); h.appendChild(document.createTextNode(" ")); }
    h.appendChild(el("span", b));
  }

  function montre() {
    document.documentElement.lang = en ? "en" : "fr";
    $("langue").textContent = en ? "Français" : "English";
    $("langue").hidden = !d;
    if (!d) {
      document.body.className = "seul";
      $("feuille").hidden = true;
      if (etat === "attente") return deux("", en ? "One moment…" : "Un instant…");
      deux("", etat === "ferme" ? (en ? "This link is closed." : "Ce lien est fermé.") : (en ? "The document won't open." : "Le document ne s'ouvre pas."));
      $("sous").textContent = etat === "ferme" ? (en ? "Ask TTP Creators for a new one." : "Demandez-en un nouveau à TTP Creators.") : (en ? "Try again in a moment." : "Réessayez dans un instant.");
      return;
    }
    var fini = !!d.recu, qui = d.expediteur || "TTP Creators", agence = qui === "TTP Creators";
    var objet = en ? d.en : d.fr;
    document.body.className = fini ? "apres" : "";
    document.title = objet.charAt(0).toUpperCase() + objet.slice(1) + " · TTP Creators";
    $("feuille").hidden = false;

    var p = prenom(fini ? d.recu.par : d.nom);
    if (fini) deux(en ? "Thank you" + (p ? " " + p : "") + "," : "Merci" + (p ? " " + p : "") + ",", en ? (agence ? "we know." : qui + " knows.") : (agence ? "nous sommes au courant." : qui + " est au courant."));
    else deux(en ? (p ? p + ", here is" : "Here is") : (p ? p + ", voici" : "Voici"), objet + ".");

    var s = $("sous");
    s.textContent = "";
    if (fini) s.textContent = en ? "No need to reply to the email." : "Pas besoin de répondre au mail.";
    else {
      var b = function (x) { return el("b", x); };
      s.append(en ? "From " : "De la part de ", b(qui));
      if (!agence) s.append(en ? " at " : ", chez ", b("TTP Creators"));
      s.append(".");
    }

    // La première page du document, quand l'app a pu en faire une image.
    var img = $("vue");
    if (d.apercu && img.getAttribute("data-de") !== d.apercu) {
      img.setAttribute("data-de", d.apercu);
      img.onload = function () { $("cadre").classList.remove("nue"); };
      img.src = d.apercu;
    }
    $("gestes").hidden = etat === "avant" && !fini;
    $("rouvrir").href = d.vue;
    $("rouvrir").textContent = en ? "Open" : "Ouvrir";
    $("telecharger").href = d.telecharger;
    $("telecharger").textContent = en ? "Download" : "Télécharger";

    var t = $("talon");
    t.textContent = "";
    if (fini) {
      var bloc = el("div", "", "recu"), ligne = el("p");
      bloc.setAttribute("role", "status");
      ligne.append((en ? "Received by " : "Bien " + accord() + " par "), el("b", d.recu.par), el("br"), date(d.recu.le, true));
      var non = el("button", en ? "Undo" : "Annuler", "lien");
      non.type = "button";
      non.onclick = annuler;
      bloc.append(ligne, non);
      t.append(bloc);
    } else {
      var lab = el("label", "", "phrase"), champ = el("span", "", "champ"), i = el("input");
      i.id = "nom";
      i.value = nom;
      i.maxLength = 80;
      i.autocomplete = "name";
      i.setAttribute("aria-label", en ? "Your name" : "Votre nom");
      i.placeholder = en ? "Your name" : "Votre nom";
      i.oninput = function () { nom = i.value; };
      champ.appendChild(i);
      champ.insertAdjacentHTML("beforeend", CRAYON);
      lab.append(el("span", en ? "Received by" : "Bien " + accord() + " par"), champ);
      var choix = el("div", "", "choix");
      var bouton = function (titre, dessous, lien, action) {
        var a = el(lien ? "a" : "button");
        // Un vrai lien : l'iPhone refuse un onglet ouvert par un script après une attente.
        if (lien) { a.href = d.vue; a.target = "_blank"; a.rel = "noopener noreferrer"; } else a.type = "button";
        a.append(el("strong", titre), el("span", dessous));
        a.onclick = action;
        choix.append(a);
      };
      var voit = en ? (agence ? "We see your name and the time." : qui + " sees your name and the time.") : (agence ? "Nous voyons votre nom et l'heure." : qui + " voit votre nom et l'heure.");
      if (etat === "sans") bouton(en ? "Confirm receipt" : "Confirmer la réception", voit, false, confirmer);
      else {
        bouton(en ? "Open and confirm" : "Ouvrir et confirmer", voit, true, confirmer);
        bouton(en ? "Open without confirming" : "Ouvrir sans confirmer", en ? (agence ? "We see nothing." : qui + " sees nothing.") : (agence ? "Nous ne voyons rien." : qui + " ne voit rien."), true, function () { setTimeout(function () { etat = "sans"; erreur = ""; montre(); }, 60); });
      }
      t.append(lab, choix);
    }
    if (erreur) { var e = el("p", erreur, "erreur"); e.setAttribute("role", "alert"); t.append(e); }

    var pied = $("pied");
    pied.textContent = "";
    pied.append(en ? "Private link, open until " : "Lien privé, ouvert jusqu'au ", el("b", date(d.expire)), en ? ". No cookies. A confirmation is kept for 12 months and can be undone here." : ". Pas de cookie. Une confirmation est gardée 12 mois et s'annule ici.");
  }

  function poste(corps) {
    return fetch(API, { method: "POST", keepalive: true, headers: { "content-type": "application/json" }, body: JSON.stringify(Object.assign({ c: code }, corps)) }).then(function (r) {
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    });
  }
  function confirmer(ev) {
    if (!nom.trim()) {
      ev.preventDefault();
      erreur = en ? "Write your name first." : "Écrivez d'abord votre nom.";
      montre();
      $("nom").focus();
      return;
    }
    if (occupe) return;
    occupe = true;
    poste({ geste: "confirmer", nom: nom }).then(function (r) {
      d.recu = r.recu || { le: new Date().toISOString(), par: nom.trim() };
      erreur = "";
    }).catch(function () {
      etat = "sans";
      erreur = en ? "The confirmation did not go through. Try again." : "La confirmation n'est pas partie. Réessayez.";
    }).then(function () { occupe = false; montre(); });
  }
  function annuler() {
    if (occupe) return;
    occupe = true;
    poste({ geste: "annuler" }).then(function () {
      nom = d.recu.par || nom;
      d.recu = null;
      etat = "sans";
      erreur = "";
    }).catch(function () {
      erreur = en ? "Not undone. Try again." : "Pas annulé. Réessayez.";
    }).then(function () { occupe = false; montre(); });
  }

  function charge() {
    if (!code) { etat = "ferme"; return montre(); }
    fetch(API + "?c=" + encodeURIComponent(code)).then(function (r) {
      if (r.status === 404) { d = null; etat = "ferme"; return; }
      if (!r.ok) throw new Error(String(r.status));
      return r.json().then(function (x) {
        if (!d) { en = x.langue === "en"; nom = x.nom || ""; etat = "avant"; }
        d = x;
        lu = Date.now();
      });
    }).catch(function () { if (!d) etat = "panne"; }).then(montre);
  }
  $("langue").onclick = function () { en = !en; erreur = ""; montre(); };
  // Les adresses du document valent 2 heures : relues quand on revient sur une page laissée ouverte.
  document.addEventListener("visibilitychange", function () { if (!document.hidden && d && Date.now() - lu > 3600000) charge(); });
  montre();
  charge();
})();
