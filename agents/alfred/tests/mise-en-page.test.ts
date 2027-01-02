// La mise en page des messages d'Alfred (2 janvier 2027) : titres en capitales et leur icône, cases et
// numéros, message épinglé, et le @ d'un créateur qui ouvre son profil. Des noms inventés seulement.
import { afterEach, describe, expect, it, vi } from "vitest";
import * as serveur from "../../../supabase/functions/_shared/miseEnPageTelegram.ts";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { avecCalendrier, comptesCliquables, enCapitales, enHtml, enteteCarte, epingleHtml, habiller, iconeHeure, insecables, messageProgramme } from "../mise-en-page.mjs";
// @ts-expect-error : module JavaScript d'Alfred, sans types.
import { send } from "../telegram.mjs";

const insta = (c: string) => `<a href="https://www.instagram.com/${c}/">@${c}</a>`;
const tiktok = (c: string) => `<a href="https://www.tiktok.com/@${c}">@${c}</a>`;

describe("les titres", () => {
  it("une rubrique se lit seule sur sa ligne, en capitales, son texte dessous", () => {
    expect(enHtml("**Argent** : rien en retard.\n**Ce qui avance** : eNova signe lundi.")).toBe("💰 <b>ARGENT</b>\nRien en retard.\n\n📈 <b>CE QUI AVANCE</b>\neNova signe lundi.");
    expect(enHtml("✅ **Fait** : le mail est parti.")).toBe("✅ <b>FAIT</b>\nLe mail est parti.");
  });

  it("une alerte se lit d'un trait, et la première ligne garde sa précision en italique", () => {
    expect(enHtml("VIGILANCE : Nova n'a pas payé.")).toBe("🔴 <b>VIGILANCE</b> : Nova n'a pas payé.");
    expect(enHtml("**1 mail à confirmer** · sans risque\nJulie (Nova) attend sa vidéo.")).toBe("✉️ <b>1 MAIL À CONFIRMER</b> · <i>sans risque</i>\nJulie (Nova) attend sa vidéo.");
  });

  it("une phrase entière n'est pas un titre, et un titre garde un @, une adresse et une durée", () => {
    expect(enHtml("**Nova veut Léa pour un Reel avant le printemps et demande un prix avant vendredi**\nJe réponds ?")).toContain("<b>Nova veut Léa pour un Reel");
    expect(enCapitales("Mail à julie@nova.test")).toBe("MAIL À julie@nova.test");
    expect(enCapitales("Zoé Test (@zoe.test) à 14 h, le 1er")).toBe("ZOÉ TEST (@zoe.test) À 14 h, LE 1er");
  });

  it("les jours d'une semaine : une liste sous leur titre, avec ou sans gras ; un jour seul est un titre", () => {
    const semaine = "📅 <b>CETTE SEMAINE</b>\n• <b>Lundi</b> : visio avec Nova\n• <b>Mardi</b> : tournage de Léa";
    expect(enHtml("**Cette semaine**\n**Lundi** : visio avec Nova\n**Mardi** : tournage de Léa")).toBe(semaine);
    expect(enHtml("**Cette semaine**\nLundi : visio avec Nova\n\nMardi : tournage de Léa")).toBe(semaine);
    expect(enHtml("**Demain** : rien de prévu")).toBe("📅 <b>DEMAIN</b>\nRien de prévu");
  });

  it("l'argent en tête de « À toi » reste d'un trait, et une raison n'est pas une chose à faire", () => {
    expect(enHtml("**À toi**\nARGENT : 3 300 € dorment, 2 collabs à facturer.\nRépondre à Nova pour le devis")).toMatch(/^👉 <b>À TOI<\/b>\n💰 .*ARGENT.* : 3 300 € dorment/);
    expect(enHtml("**À toi** : envoyer les stats à Nova · promis il y a 3 jours")).toBe("👉 <b>À TOI</b>\nEnvoyer les stats à Nova · promis il y a 3 jours");
  });

  it("plusieurs choses à faire, plusieurs questions : une par ligne", () => {
    expect(enHtml("**À toi** : valider le mail de Nova · Léa : choisir la date")).toBe("👉 <b>À TOI</b>\n• Valider le mail de Nova\n• <b>Léa</b> : choisir la date");
    expect(enHtml("**Tes questions**\n- On garde Nova ?\n- Tu valides le prix ?")).toBe("❓ <b>TES QUESTIONS</b>\n• <b>On garde Nova ?</b>\n• <b>Tu valides le prix ?</b>");
  });
});

describe("les tâches", () => {
  it("une case devant chaque tâche, un numéro devant chaque priorité", () => {
    expect(enHtml("**3 tâches en retard**\n- Relancer Nova\n- Léa : envoyer le brief\n- Lumio : facturer\nJe m'occupe du reste.")).toBe(
      "📋 <b>3 TÂCHES EN RETARD</b>\n☐ Relancer Nova\n☐ <b>Léa</b> : envoyer le brief\n☐ <b>Lumio</b> : facturer\n\nJe m'occupe du reste.",
    );
    expect(enHtml("**Tes 2 priorités**\n- Nova : valider la vidéo\n- Léa : choisir la date")).toBe("🎯 <b>TES 2 PRIORITÉS</b>\n1️⃣ <b>Nova</b> : valider la vidéo\n2️⃣ <b>Léa</b> : choisir la date");
  });

  it("une heure garde son icône, et une liste qui n'est pas à faire garde ses puces", () => {
    expect(enHtml("**Aujourd'hui**\n10 h : visio avec Nova\n14 h 30 : rendez-vous de Léa\n17 h : tournage Lumio")).toBe(
      "📅 <b>AUJOURD'HUI</b>\n🎥 <b>10 h</b> : visio avec Nova\n🕝 <b>14 h 30</b> : rendez-vous de Léa\n🎬 <b>17 h</b> : tournage Lumio",
    );
    expect([["9 h", ""], ["12:50", ""], ["0 h", ""], ["11 h", "appel de Julie"], ["tôt", ""]].map(([h, t]) => iconeHeure(h, t))).toEqual(["🕘", "🕐", "🕛", "📞", "🕐"]);
    expect(enHtml("**À vérifier**\n- Nova : la date\n- Lumio : le montant")).toBe("🔎 <b>À VÉRIFIER</b>\n• <b>Nova</b> : la date\n• <b>Lumio</b> : le montant");
  });

  it("sous un jour, des cases seulement quand les boutons cochent des tâches", () => {
    expect(enHtml("**Aujourd'hui**\nRelancer Nova\nEnvoyer le brief", { taches: true })).toBe("📅 <b>AUJOURD'HUI</b>\n☐ Relancer Nova\n☐ Envoyer le brief");
    expect(enHtml("**Aujourd'hui**\nRelancer Nova\nEnvoyer le brief")).not.toContain("☐");
  });
  it("un numéro écrit par Alfred reste un numéro : Marc répond « fais la 2 »", () => {
    expect(enHtml("**À faire**\n1. Relancer Nova\n2. Appeler Léa\nDis moi laquelle je prends.")).toBe("👉 <b>À FAIRE</b>\n1️⃣ Relancer Nova\n2️⃣ Appeler Léa\n\nDis moi laquelle je prends.");
    // Plus de neuf : la liste garde son écriture, pas deux sortes de numéros.
    const dix = Array.from({ length: 10 }, (_, i) => `${i + 1}. Relancer Nova`).join("\n");
    expect(enHtml(`**À faire**\n${dix}`)).toBe(`👉 <b>À FAIRE</b>\n${dix}`);
    // Même devant un rendez-vous ou une heure.
    expect(enHtml("**Demain**\n1. Nova : visio à 10 h\n2. 15 h : tournage Léa\n3. Relancer Lumio", { taches: true })).toBe("📅 <b>DEMAIN</b>\n1️⃣ <b>Nova</b> : visio à 10 h\n2️⃣ <b>15 h</b> : tournage Léa\n3️⃣ Relancer Lumio");
  });
  it("une tâche faite porte ✅, un rendez-vous l'icône de son heure, et « Aucune facture en retard » n'a pas de case", () => {
    expect(enHtml("**3 tâches terminées**\n- Nova : facture envoyée\n- Léa : stats reçues")).toBe("📋 <b>3 TÂCHES TERMINÉES</b>\n✅ <b>Nova</b> : facture envoyée\n✅ <b>Léa</b> : stats reçues");
    expect(enHtml("**Aucune facture en retard**\nLumio : payé lundi.")).not.toContain("☐");
    expect(enHtml("**Demain**\nNova : visio à 10 h\nJulie : l'appeler, 11 h proposé\nRelancer Lumio avant 18 h", { taches: true })).toBe("📅 <b>DEMAIN</b>\n🎥 <b>Nova</b> : visio à 10 h\n☐ <b>Julie</b> : l'appeler, 11 h proposé\n☐ Relancer Lumio avant 18 h");
  });
  it("un nom suivi de son @ compte comme les autres", () => {
    expect(enHtml("**Tes 2 priorités**\nZoé Test (@zoe.test) : répondre à sa candidature\nLéa : choisir la date")).toBe(
      "🎯 <b>TES 2 PRIORITÉS</b>\n1️⃣ <b>Zoé Test (@zoe.test)</b> : répondre à sa candidature\n2️⃣ <b>Léa</b> : choisir la date",
    );
    expect(enHtml("Zoé Test (@zoe.test, TikTok) : elle veut nous rejoindre.")).toBe("<b>Zoé Test (@zoe.test, TikTok)</b> : elle veut nous rejoindre.");
  });
  it("une date du calendrier n'a pas de case : son 📅 et sa couleur restent", () => {
    const point = enHtml("**À toi**\nRépondre à Nova\n\n**À L'AGENDA**\nÀ l'agenda : visio Nova jeudi 15 h, conflit avec le tournage de Léa", { taches: true });
    expect(avecCalendrier(point)).toContain("📅 🔴 ");
    expect(point).not.toContain("☐");
    // Un message dont les boutons touchent au calendrier : sa couleur, quel que soit son titre.
    const bouton = [[{ text: "Ajouter", callback_data: "agenda : ajoute la visio Nova" }]];
    const vu = (t: string) => avecCalendrier(enHtml(t), bouton).split("\n")[0];
    expect(vu("**Visio Nova** : jeudi 15 h, conflit avec le tournage de Léa")).toBe("📅 🔴 <b>Visio Nova</b> : jeudi 15 h, conflit avec le tournage de Léa");
    expect(vu("**Jeudi 8 janvier** : visio Nova à 15 h, conflit avec le tournage de Léa")).toBe("📅 🔴 <b>JEUDI 8 JANVIER</b>");
    expect(vu("**Rappel** : visio Nova jeudi 15 h, à confirmer")).toBe("📅 🟠 <b>RAPPEL</b>");
  });
  it("jamais un ✅ devant ce qui reste à faire, même après « Fait aujourd'hui »", () => {
    const suite = "Velta : relancer la facture\nRappeler Claire chez Kora";
    const faire = "☐ <b>Velta</b> : relancer la facture\n☐ Rappeler Claire chez Kora";
    for (const titre of ["Reste à faire", "Encore à faire", "2 tâches en retard", "Tâches du jour", "Nouvelles tâches", "Tâches créées", "3 tâches pas faites", "Tâches non faites", "Tâches pas encore terminées", "2 tâches presque finies", "Tâches à faire"]) {
      const html = enHtml(`**Fait aujourd'hui**\nNova : devis envoyé.\n\n**${titre}**\n${suite}`);
      expect(html, titre).toContain(faire);
      expect(html.match(/✅/g), titre).toHaveLength(1); // celui du titre « Fait aujourd'hui »
    }
    for (const titre of ["3 tâches terminées", "Tâches faites", "2 tâches cochées", "Tâches faites sans toi", "Tâches cochées à l'instant"]) expect(enHtml(`**${titre}**\n${suite}`), titre).toContain("✅ <b>Velta</b> : relancer la facture\n✅ Rappeler Claire chez Kora");
  });
  it("« Fait seul aujourd'hui », puis ses groupes : ni case ni ✅ ; « À faire » remet des cases", () => {
    expect(enHtml("**Fait seul aujourd'hui**\n**Tâches**\nNova : stats envoyées\n\n**À faire**\nRelancer Lumio")).toBe("✅ <b>FAIT SEUL AUJOURD'HUI</b>\n📋 <b>TÂCHES</b>\n<b>Nova</b> : stats envoyées\n\n👉 <b>À FAIRE</b>\n☐ Relancer Lumio");
  });
  it("une phrase, un total et une précision ne sont pas des tâches", () => {
    expect(enHtml("**Aujourd'hui**\nSuper journée en vue.\nVelta : relancer la facture", { taches: true })).toBe("📅 <b>AUJOURD'HUI</b>\nSuper journée en vue.\n\n☐ <b>Velta</b> : relancer la facture");
    expect(enHtml("**En retard**\nNova : 600 € TTC, 12 jours\nKora : 900 € TTC, 3 jours\nTotal : 1 500 € TTC")).toBe("⏰ <b>EN RETARD</b>\n☐ <b>Nova</b> : 600 € TTC, 12 jours\n☐ <b>Kora</b> : 900 € TTC, 3 jours\n\n<b>Total</b> : 1 500 € TTC");
    expect(enHtml("**À faire**\nNova : envoyer le devis\nPourquoi maintenant : son budget ferme vendredi.\nKora : rappeler Claire\nEnsuite : on cale la visio lundi.")).toBe(
      "👉 <b>À FAIRE</b>\n☐ <b>Nova</b> : envoyer le devis\n<i>Pourquoi maintenant : son budget ferme vendredi.</i>\n\n☐ <b>Kora</b> : rappeler Claire\n→ Ensuite : on cale la visio lundi.",
    );
    // « Ensuite » dans la raison : chacune sa ligne, et jamais une étoile visible.
    expect(enHtml("**Tes 2 priorités**\n1. Nova : envoyer le devis\nJulie attend depuis mardi. Ensuite : on cale la visio.\n2. Léa : ses stats")).toBe(
      "🎯 <b>TES 2 PRIORITÉS</b>\n1️⃣ <b>Nova</b> : envoyer le devis\n<i>Julie attend depuis mardi.</i>\n→ Ensuite : on cale la visio.\n\n2️⃣ <b>Léa</b> : ses stats",
    );
  });
  it("une tâche écrite sans verbe a sa case comme les autres, et compte dans les priorités", () => {
    expect(enHtml("**À faire**\nRelancer Nova\nDevis Kora à envoyer\nAppeler Léa")).toBe("👉 <b>À FAIRE</b>\n☐ Relancer Nova\n☐ Devis Kora à envoyer\n☐ Appeler Léa");
    expect(enHtml("**Tes 3 priorités**\nSigner le contrat Nova\nStats de Léa avant 18 h\nAppeler Claire")).toBe("🎯 <b>TES 3 PRIORITÉS</b>\n1️⃣ Signer le contrat Nova\n2️⃣ Stats de Léa avant 18 h\n3️⃣ Appeler Claire");
    // Le compte y est déjà : la phrase du dessous dit pourquoi.
    expect(enHtml("**Tes 2 priorités**\nRelancer Nova\nJulie attend depuis mardi\nAppeler Léa")).toBe("🎯 <b>TES 2 PRIORITÉS</b>\n1️⃣ Relancer Nova\n<i>Julie attend depuis mardi</i>\n\n2️⃣ Appeler Léa");
  });
  it("dans une journée, chaque rendez-vous a l'icône de son heure, même écrit en une phrase", () => {
    expect(enHtml("**Demain**\n10 h : visio Nova\nLéa publie son Reel Lumio à 12 h.\nKora : tournage à Lyon, 15 h 30")).toBe("📅 <b>DEMAIN</b>\n🎥 <b>10 h</b> : visio Nova\n🕛 Léa publie son Reel Lumio à 12 h.\n🎬 <b>Kora</b> : tournage à Lyon, 15 h 30");
  });
  it("une raison très longue se replie, et jamais une étoile ne se voit", () => {
    const raison = `Julie attend le devis depuis mardi, ${"parce que son budget se ferme, ".repeat(7)}vendredi. Après cette date, plus rien ne bouge avant le mois de mars chez eux, elle l'a redit ce matin dans son mail.`;
    const html = enHtml(`**À faire**\nNova : envoyer le devis\n${raison}\nKora : rappeler Claire`);
    expect(html).toContain("<blockquote expandable>");
    expect(html).not.toContain("*");
  });
  it("le minutage d'une vidéo reste un minutage", () => {
    expect(enHtml("**Retours sur la vidéo de Léa**\n0:03 : le logo Nova est coupé\n12:30 : le prix est faux")).toContain("0:03 : le logo Nova est coupé");
    expect(enHtml("**Retours sur la vidéo de Léa**\n0:03 : le logo Nova est coupé\n12:30 : le prix est faux")).toContain("12:30 : le prix est faux");
    expect(enHtml("**À faire**\n0:12 : le prix est faux\n14:30 : appeler Nova")).toBe("👉 <b>À FAIRE</b>\n0:12 : le prix est faux\n\n📞 <b>14 h 30</b> : appeler Nova");
  });
  it("un « Détail » suivi de beaucoup d'espaces ne fige rien", () => {
    const debut = performance.now();
    enHtml(`Détail${" ".repeat(3000)}x`);
    expect(performance.now() - debut).toBeLessThan(500);
  });
  it("14:30 s'écrit 14 h 30, avec la bonne icône", () => {
    expect(enHtml("**Aujourd'hui**\n9:00 : appel Kora\n14:30 : tournage Léa")).toBe("📅 <b>AUJOURD'HUI</b>\n📞 <b>9 h</b> : appel Kora\n🎬 <b>14 h 30</b> : tournage Léa");
    expect(epingleHtml("14:30 : tournage Léa")).toBe("🎬 <b>14 h 30</b> : tournage Léa");
  });
  it("deux lignes par tâche : la raison reste collée à la sienne, en italique", () => {
    expect(enHtml("**Nouvelles tâches**\nNova : envoyer les stats, vendredi 9\nJulie les attend pour son bilan.\nLéa : choisir la date, lundi 5\nKora lui a proposé trois dates.")).toBe(
      "📋 <b>NOUVELLES TÂCHES</b>\n☐ <b>Nova</b> : envoyer les stats, vendredi 9\n<i>Julie les attend pour son bilan.</i>\n\n☐ <b>Léa</b> : choisir la date, lundi 5\n<i>Kora lui a proposé trois dates.</i>",
    );
    // Telles que l'outil creer_tache les annonce. « Claire » finit comme un verbe : ce n'est pas une tâche.
    expect(enHtml("**Nouvelles tâches**\n**Rappeler Julie (Nova)** · demain\nElle attend le devis. *mail du 2 janvier*\n**Relancer Kora** · lundi\nClaire attend notre retour.")).toBe(
      "📋 <b>NOUVELLES TÂCHES</b>\n☐ <b>Rappeler Julie (Nova)</b> · demain\n<i>Elle attend le devis.</i> <i>mail du 2 janvier</i>\n\n☐ <b>Relancer Kora</b> · lundi\n<i>Claire attend notre retour.</i>",
    );
    // Une seule tâche : pareil.
    expect(enHtml("**Nouvelles tâches**\n**Rappeler Julie (Nova)** · demain\nElle attend le devis.")).toBe("📋 <b>NOUVELLES TÂCHES</b>\n☐ <b>Rappeler Julie (Nova)</b> · demain\n<i>Elle attend le devis.</i>");
  });
  it("un feu de couleur ou une icône d'Alfred ne disparaît jamais de la première ligne", () => {
    expect(enHtml("🔴 **Tom** · rien depuis 21 jours\n🟠 **Zoé** · 2 jours de retard")).toBe("🔴 <b>Tom</b> · rien depuis 21 jours\n🟠 <b>Zoé</b> · 2 jours de retard");
    expect(enHtml("🔴 **Tom** · rien depuis 21 jours")).toBe("🔴 <b>Tom</b> · rien depuis 21 jours");
    expect(enHtml("⚠️ **Nova** · le contrat expire demain")).toBe("⚠️ <b>NOVA</b> · <i>le contrat expire demain</i>");
  });
  it("une seule icône par titre, même si Alfred a écrit la sienne, et jamais de majuscule sur une adresse", () => {
    expect(enHtml("**🎯 Tes 2 priorités**\nNova : signer\nLéa : appeler")).toBe("🎯 <b>TES 2 PRIORITÉS</b>\n1️⃣ <b>Nova</b> : signer\n2️⃣ <b>Léa</b> : appeler");
    expect(enHtml("📈 **Ce qui avance**\nNova a signé.")).toBe("📈 <b>CE QUI AVANCE</b>\nNova a signé.");
    expect(enHtml("**À toi** : julie@nova.test attend ta réponse")).toBe("👉 <b>À TOI</b>\njulie@nova.test attend ta réponse");
    expect(enHtml("**À vérifier** : https://exemple.test/page")).toBe("🔎 <b>À VÉRIFIER</b>\nhttps://exemple.test/page");
  });
});

describe("rien ne se perd", () => {
  it("une ligne pleine d'espaces (un tableau collé d'un mail) ne bloque jamais Alfred", () => {
    const debut = Date.now();
    for (const l of [`Son mail :${" ".repeat(4000)}fin`, `${" ".repeat(4000)}fin`, `URGENT${" ".repeat(4000)}fin`, `**Nova**${" ".repeat(4000)}fin`]) expect(enHtml(l)).toContain("fin");
    expect(Date.now() - debut).toBeLessThan(3000);
  });

  it("deux affaires sur une même ligne gardent chacune leur « Ensuite »", () => {
    expect(enHtml("Nova : elle accepte. Ensuite : j'envoie le contrat. Lumio : refusé. Ensuite : je relance lundi."))
      .toBe("<b>Nova</b> : elle accepte.\n→ Ensuite : j'envoie le contrat. Lumio : refusé.\n→ Ensuite : je relance lundi.");
  });

  it("un gras jamais refermé : le texte reste, sans ses étoiles ; une adresse garde les siennes", () => {
    expect(enHtml("Le devis de **Nova est prêt.")).toBe("Le devis de Nova est prêt.");
    expect(enHtml("Voir https://exemple.test/a**b")).toBe("Voir https://exemple.test/a**b");
  });
});

describe("les autres messages", () => {
  it("le message épinglé : la date en titre, une icône par ligne", () => {
    expect(epingleHtml("**Samedi 2 janvier**\nAgenda : rien aujourd'hui\nArgent : **900 €** à encaisser\nLéa : tournage lundi\n14 h : visio avec Nova\n\nMis à jour à 9 h")).toBe(
      "📅 <b>SAMEDI 2 JANVIER</b>\n\n📅 <b>Agenda</b> : rien aujourd'hui\n💰 <b>Argent</b> : <b>900 €</b> à encaisser\n▫️ <b>Léa</b> : tournage lundi\n🎥 <b>14 h</b> : visio avec Nova\n\nMis à jour à 9 h",
    );
  });

  it("l'en-tête d'un texte prêt à envoyer dit pour qui et sur quel réseau", () => {
    expect(["Pour Léa sur WhatsApp", "DM pour Zoé sur Instagram", "Pour Gianni"].map(enteteCarte)).toEqual(["💬 <b>POUR LÉA</b> · WhatsApp", "📸 <b>DM POUR ZOÉ</b> · Instagram", "📝 <b>POUR GIANNI</b>"]);
  });

  it("un message du programme a la même allure, et son texte simple en secours", () => {
    expect(messageProgramme("**Rappel**\nAppeler Julie")).toEqual({ text: "⏰ <b>RAPPEL</b>\nAppeler Julie", html: true, plain: "Rappel\nAppeler Julie" });
  });
});

/** Ce qui s'écrit vraiment : un réseau dit ou pas, des balises, des adresses, des nombres. */
const COMPTES: [string, string][] = [
  ["@zoe.test veut nous rejoindre", `${insta("zoe.test")} veut nous rejoindre`],
  ["Zoé Test (@zoe.test)", `Zoé Test (${insta("zoe.test")})`],
  ["@zoe.test, @lea_b et @nino.", `${insta("zoe.test")}, ${insta("lea_b")} et ${insta("nino")}.`],
  ["Zoé Test (@zoe.test, TikTok)", `Zoé Test (${tiktok("zoe.test")}, TikTok)`],
  ["TikTok : @zoe.test", `TikTok : ${tiktok("zoe.test")}`],
  ["<b>@zoe.test</b> (TikTok)", `<b>${tiktok("zoe.test")}</b> (TikTok)`],
  ["@zoe.test sur YouTube", '<a href="https://www.youtube.com/@zoe.test">@zoe.test</a> sur YouTube'],
  // Un créateur donne ses réseaux dans son mail : chaque @ va sur le sien, jamais sur celui d'à côté.
  ["Instagram : @zoe.test\nTikTok : @zoe.tt\nYouTube : Zoé", `Instagram : ${insta("zoe.test")}\nTikTok : ${tiktok("zoe.tt")}\nYouTube : Zoé`],
  ["TikTok : @zoe.tt\nInstagram : @zoe.test", `TikTok : ${tiktok("zoe.tt")}\nInstagram : ${insta("zoe.test")}`],
  ["Instagram @zoe.test, TikTok @zoe.tt", `Instagram ${insta("zoe.test")}, TikTok ${tiktok("zoe.tt")}`],
  ["Insta : @zoe.test (TikTok : @zoe.tt)", `Insta : ${insta("zoe.test")} (TikTok : ${tiktok("zoe.tt")})`],
  ["@zoe.test (Instagram), @zoe.tt (TikTok)", `${insta("zoe.test")} (Instagram), ${tiktok("zoe.tt")} (TikTok)`],
  ['{"instagram":"@zoe.test","tiktok":"@zoe.tt"}', `{"instagram":"${insta("zoe.test")}","tiktok":"${tiktok("zoe.tt")}"}`],
  ["Sur TikTok, @zoe.tt a percé", `Sur TikTok, ${tiktok("zoe.tt")} a percé`],
  ["Zoé Test (@zoe.tt) sur TikTok veut nous rejoindre", `Zoé Test (${tiktok("zoe.tt")}) sur TikTok veut nous rejoindre`],
  ["Son compte TikTok est @zoe.tt", `Son compte TikTok est ${tiktok("zoe.tt")}`],
  ["Sur TikTok : @zoe.tt, @lea.tt et @nino.tt", `Sur TikTok : ${tiktok("zoe.tt")}, ${tiktok("lea.tt")} et ${tiktok("nino.tt")}`],
  ["@zoe_test sur X", '<a href="https://x.com/zoe_test">@zoe_test</a> sur X'],
  ["X : @zoe_test", 'X : <a href="https://x.com/zoe_test">@zoe_test</a>'],
  ["Nova x @zoe.test", `Nova x ${insta("zoe.test")}`],
  ["Zoé Test (@zoe.tt, 12 400 abonnés sur TikTok)", `Zoé Test (${tiktok("zoe.tt")}, 12 400 abonnés sur TikTok)`],
  ["@zoe.tt · 12 400 abonnés TikTok", `${tiktok("zoe.tt")} · 12 400 abonnés TikTok`],
  // Les outils écrivent « (@compte) » pour Instagram : ce qui suit la parenthèse ne change pas son réseau.
  ["Zoé Test (@zoe.test), 12 400 abonnés sur TikTok", `Zoé Test (${insta("zoe.test")}), 12 400 abonnés sur TikTok`],
  ["Snap : @zoe.snap", 'Snap : <a href="https://www.snapchat.com/add/zoe.snap">@zoe.snap</a>'],
  // Rien à ouvrir, ou pas un compte : le texte ne change pas.
  ...["@zoe.test sur LinkedIn", "écris à julie@nova.test", "@nova.com", "@ttp_bot", "@a", "@zoe.te…", "@zoe.…", "@zoe-test", "https://exemple.test/?ref=@zoe.test", "<pre>@zoe.test</pre>", '<a href="https://x.test/@zoe">@zoe</a>'].map((t): [string, string] => [t, t]),
];

describe("le @ d'un créateur ouvre son profil (Marc : « comme ça je peux regarder rapidement qui c'est »)", () => {
  it.each(COMPTES)("%s", (texte, html) => expect(comptesCliquables(texte)).toBe(html));

  it("un nombre reste avec son unité, un bloc à copier ne change pas", () => {
    const vu = (t: string) => insecables(t).replace(/\u00a0/g, "~");
    expect(["2 400 € HT le 3 février", "14 h 30", "Ça part ?", "« oui »", "12 400 abonnés", "en 2026 on signe", "<pre>2 400 € ?</pre>"].map(vu)).toEqual(["2~400~€~HT le 3~février", "14~h~30", "Ça part~?", "«~oui~»", "12~400~abonnés", "en 2026 on signe", "<pre>2 400 € ?</pre>"]);
  });

  it("le groupe « TTP Validation » (serveur) suit exactement les mêmes règles", () => {
    const textes = [...COMPTES.map(([t]) => t), "Réponse à Zoé (@zoe.test) à 14 h 30", "2 400 € HT le 1er février", "Écrire à julie@nova.test", "<b>PRIX</b> : 12 400 vues · 32 min ?", ""];
    for (const t of textes) {
      expect(serveur.enCapitales(t), t).toBe(enCapitales(t));
      expect(serveur.comptesCliquables(t), t).toBe(comptesCliquables(t));
      expect(serveur.insecables(t), t).toBe(insecables(t));
      expect(serveur.habiller(t), t).toBe(habiller(t));
    }
  });
});

describe("à l'envoi", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const telegram = (refuseHtml = false) => {
    const envoyes: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (_url: string, o: { body: string }) => {
      const b = JSON.parse(o.body);
      envoyes.push(b);
      const ok = !(refuseHtml && b.parse_mode);
      return { json: async () => (ok ? { ok, result: { message_id: 5 } } : { ok, description: "can't parse entities" }) };
    });
    return envoyes;
  };

  it("même un texte simple qui cite un @ reçoit son lien ; sans @, il part tel quel", async () => {
    const envoyes = telegram();
    await send("jeton", "1", { text: "Zoé <Test> : @zoe.test" });
    await send("jeton", "1", { text: "Rien à signaler." });
    expect(envoyes[0]).toMatchObject({ text: `Zoé &lt;Test&gt;\u00a0: ${insta("zoe.test")}`, parse_mode: "HTML" });
    expect(envoyes[1].text).toBe("Rien à signaler.");
    expect(envoyes[1].parse_mode).toBeUndefined();
  });

  it("une mise en forme refusée par Telegram : le message part quand même, en texte simple", async () => {
    const envoyes = telegram(true);
    expect(await send("jeton", "1", messageProgramme("**Rappel**\nAppeler @zoe.test"))).toBe(5);
    expect(envoyes.at(-1)).toMatchObject({ text: "Rappel\nAppeler @zoe.test" });
    expect(envoyes.at(-1)!.parse_mode).toBeUndefined();
  });
});
