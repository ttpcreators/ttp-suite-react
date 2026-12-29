// Un créateur relie sa boîte Gmail ou son Instagram : /relier/?gmail-lea-3fa9c1d27b60 (lien court,
// fonction `lien`). La page dit ce qui va se passer, puis le bouton mène à Google ou à Instagram.
(function () {
  var API = "https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/";
  var en = !/^fr\b/i.test(navigator.language || "fr");
  if (en) document.documentElement.lang = "en";
  var t = function (fr, autre) { return en ? autre : fr; };
  var msg = document.getElementById("msg"), carte = document.getElementById("carte");
  msg.textContent = t("Un instant…", "One moment…");
  var TEXTES = {
    gmail: {
      titre: t("Relie ta boîte Gmail", "Link your Gmail inbox"),
      etapes: [
        t("Choisis ton adresse pro.", "Choose your work address."),
        t("Google affiche un avertissement : touche « Paramètres avancés », puis « Accéder à TTP Creators ».", "Google shows a warning: tap “Advanced”, then “Go to TTP Creators”."),
        t("Coche les deux cases, puis continue.", "Tick both boxes, then continue."),
      ],
      bouton: t("Continuer avec Google", "Continue with Google"),
      note: t("TTP Creators ne voit jamais ton mot de passe. Tu peux retirer l'accès quand tu veux.", "TTP Creators never sees your password. You can remove access anytime."),
    },
    instagram: {
      titre: t("Relie ton Instagram", "Link your Instagram"),
      etapes: [
        t("Connecte-toi. Instagram peut passer par Facebook.", "Log in. Instagram may go through Facebook."),
        t("Choisis ton compte pro, et la page Facebook qui va avec si on te la demande.", "Choose your professional account, and its Facebook page if asked."),
        t("Accepte tout, pour que tes statistiques arrivent.", "Accept everything so your stats come through."),
      ],
      bouton: t("Continuer avec Instagram", "Continue with Instagram"),
      note: t("TTP Creators ne voit jamais ton mot de passe. Tu peux retirer l'accès quand tu veux.", "TTP Creators never sees your password. You can remove access anytime."),
    },
  };
  var ferme = t("Ce lien est fermé. Demande-en un nouveau à TTP Creators.", "This link is closed. Ask TTP Creators for a new one.");
  var court = Array.from(new URLSearchParams(location.search).keys()).find(function (k) { return /^(?:[a-z0-9-]{1,30}-)?[0-9a-f]{12}$/.test(k); });
  if (!court) { msg.textContent = ferme; return; }
  fetch(API + "lien?c=" + encodeURIComponent(court))
    .then(function (r) {
      if (r.status === 404) { msg.textContent = ferme; return; }
      if (!r.ok) throw new Error(String(r.status));
      return r.json().then(function (d) {
        var x = TEXTES[d.type];
        // Le bouton ne mène que vers nos deux fonctions de connexion.
        if (!x || String(d.url).indexOf(API + (d.type === "gmail" ? "creator-box-callback?t=" : "ig-callback?lien=")) !== 0) { msg.textContent = ferme; return; }
        document.title = x.titre + " · TTP Creators";
        carte.textContent = "";
        var h = document.createElement("h1"); h.textContent = x.titre; carte.appendChild(h);
        var ol = document.createElement("ol");
        x.etapes.forEach(function (e) { var li = document.createElement("li"), s = document.createElement("span"); s.textContent = e; li.appendChild(s); ol.appendChild(li); });
        carte.appendChild(ol);
        var div = document.createElement("div"); div.className = "actions";
        var a = document.createElement("a"); a.className = "b p"; a.href = d.url; a.rel = "noreferrer"; a.textContent = x.bouton;
        div.appendChild(a); carte.appendChild(div);
        var p = document.createElement("p"); p.className = "g"; p.textContent = x.note; carte.appendChild(p);
      });
    })
    .catch(function () { msg.textContent = t("La page ne s'ouvre pas. Réessaie dans un instant.", "The page won't open. Try again in a moment."); });
})();
