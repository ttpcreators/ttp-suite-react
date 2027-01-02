import { describe, expect, it } from "vitest";
import { ACTION_DATE, datesACaler, datesDuJournal, datesReperees, detailDate, heuresDuBrouillon, rdvProposes } from "./dateProposee.ts";

// Mercredi 30 décembre 2026, 10 h à Paris. Noms inventés.
const RECU = Date.parse("2026-12-30T09:00:00Z");
const lire = (body: string, subject = "Collaboration") => rdvProposes({ subject, body, receivedAt: RECU })?.options.map((o) => `${o.jour} ${o.heure}`.trim()) ?? null;

describe("les dates de rendez-vous d'un mail", () => {
  it.each([
    ["Seriez-vous disponible pour une visio le vendredi 8 janvier à partir de 14h ?", ["2027-01-08 14:00"]],
    ["Mardi 5 janvier 14h c’est tout bon 😊 j’attends votre invitation Teams/Google !", ["2027-01-05 14:00"]],
    ["On peut faire un call mardi 5 à 14 h 30 ou jeudi 7 à 10h.", ["2027-01-05 14:30", "2027-01-07 10:00"]],
    ["Could we have a call on January 12th at 3:30 pm?", ["2027-01-12 15:30"]],
    ["Are you available Tuesday 12 January at 11am for a quick meeting?", ["2027-01-12 11:00"]],
    ["Je vous propose un rendez-vous demain à midi.", ["2026-12-31 12:00"]],
    ["Un appel le 12/01 à 9:30 vous irait ?", ["2027-01-12 09:30"]],
    ["Disponible pour échanger lundi à 16h ?", ["2027-01-04 16:00"]],
    ["Que diriez-vous d'une visio le 15 janvier ?", ["2027-01-15"]],
    ["Et si on se faisait une visio ?\nJe suis libre le 6 janvier à 15h.", ["2027-01-06 15:00"]],
    ["14h mardi 5 janvier pour la visio, parfait pour moi.", ["2027-01-05 14:00"]],
    ["Rendez-vous aujourd'hui à 17h ?", ["2026-12-30 17:00"]],
    ["Un appel mardi 5 janvier de 14 h à 16 h ?", ["2027-01-05 14:00"]],
    ["On peut décaler notre appel de mardi 5 janvier de 15h à 18h ?", ["2027-01-05 18:00"]],
    ["Je suis disponible mardi ou mercredi matin, est-ce que ça te conviendrait ?", ["2027-01-05", "2027-01-06"]],
    ["Je veux bien qu'on s'appelle, de préférence lundi 4 ou mardi 5 janvier.", ["2027-01-04", "2027-01-05"]],
    ["Ok, dans ce cas rendez-vous à 12h, ça me va. A demain", ["2026-12-31 12:00"]],
  ])("%s", (texte, attendu) => expect(lire(texte)).toEqual(attendu));

  it.each([
    "Auriez-vous un moment en janvier pour en parler en visio ?",
    "Pourrions-nous en discuter lors d’une visio semaine prochaine ?",
    "Appelez-nous au 0 800 000 000 (appel gratuit) du lundi au jeudi : 9h-12h30 / 14h-17h30 et le vendredi : 9h-12h30.",
    "La vidéo doit être publiée le 12 janvier à 18h.",
    "Le créneau de publication est le 12 janvier à 18h.",
    "Je ne suis pas disponible le 5 janvier à 14h pour un appel.",
    "Suite à notre visio du 15 décembre à 14h, voici le devis.",
    "Notre équipe sera de retour le 4 janvier à 9h pour un appel.",
    "Je reviens vers vous sous 24h après notre appel.",
    "Our support team is here 24/7, call us.",
    "Appel à projets : dossier à rendre le 20 janvier.",
    "Merci pour votre retour, bonne année !",
    "Je serai sur place à partir du 11 janvier, on pourra programmer un rendez-vous à ce moment là.",
    "Merci de me rappeler avant le 8 janvier pour un appel.",
    "Je suis disponible demain pour le tournage.",
    "Elle s'appelle Zoé, elle arrive lundi.",
  ])("rien à noter : %s", (texte) => expect(lire(texte)).toBeNull());

  it("ne lit ni notre propre message cité, ni une réponse d'agenda", () => {
    expect(lire("Non merci.\n\nLe mar. 29 déc. 2026 à 10:00, Agence <a@b.fr> a écrit :\n> Une visio le 5 janvier à 14h ?")).toBeNull();
    expect(lire("Visio le 5 janvier à 14h", "Invitation : Visio Nova - mar. 5 janv. 2027 14:00 (partnerships@…)")).toBeNull();
    expect(lire("Visio le 5 janvier à 14h", "Accepté: Visio Nova @ mar. 5 janv.")).toBeNull();
  });
});

const ligne = (o: Partial<Parameters<typeof detailDate>[0]> = {}, cree_le = "2026-12-29T09:00:00Z") => ({
  action: ACTION_DATE, cree_le,
  detail: detailDate({ options: [{ jour: "2027-01-05", heure: "14:00" }], phrase: "Une visio « mardi » 5 à 14 h ?", qui: "Paul Martin (Nova)", email: "paul@nova.test", fil: "1a2b93c7fcd93700", boite: "partnerships", ...o }),
});
const ICI = { jour: "2026-12-30", heure: "10:00" };
const caler = (events: Record<string, unknown>[], lignes = [ligne()]) => datesACaler(datesDuJournal(lignes), events, ICI);
const ev = (o: Record<string, unknown>) => ({ date: "2027-01-05", time: "14:00", type: "call", title: "Visio", who: null, description: null, deleted: false, created_at: "2026-12-29T10:00:00Z", ...o });

describe("ce qui n'est pas à l'agenda", () => {
  it("le journal se relit tel qu'il s'écrit", () => {
    expect(caler([])).toEqual([{ cle: "1a2b93c7fcd93700", fil: "1a2b93c7fcd93700", boite: "partnerships", qui: "Paul Martin (Nova)", phrase: "Une visio mardi 5 à 14 h ?", vuLe: "2026-12-29T09:00:00Z", options: [{ jour: "2027-01-05", heure: "14:00" }] }]);
  });
  it("réglée : même jour avec la même personne, la même marque ou la même adresse", () => {
    expect(caler([ev({ title: "Visio Nova × Léa", time: "15:00" })])).toEqual([]);
    expect(caler([ev({ title: "Call Paul" })])).toEqual([]);
    expect(caler([ev({ title: "Point collab", description: "Invité : paul@nova.test" })])).toEqual([]);
  });
  it("réglée : la page de réservation (sans nom) à la même heure, pas à une autre", () => {
    expect(caler([ev({ title: "Visio TTP Creators" })])).toEqual([]);
    expect(caler([ev({ title: "Visio TTP Creators", time: "17:00" })])).toHaveLength(1);
  });
  it("réglée : l'appel a été mis un autre jour depuis le mail, pas avant", () => {
    expect(caler([ev({ title: "Visio Nova", date: "2027-01-12" })])).toEqual([]);
    expect(caler([ev({ title: "Visio Nova", date: "2027-01-12", created_at: "2026-12-01T10:00:00Z" })])).toHaveLength(1);
  });
  it("un autre rendez-vous à la même heure ne la règle pas : il est signalé", () => {
    expect(caler([ev({ title: "Tournage Léa", type: "shoot", time: "14:30" })])[0].options[0].pris).toBe("Tournage Léa");
  });
  it("une tâche, un rendez-vous supprimé : pas à l'agenda", () => {
    expect(caler([ev({ title: "Tâche : rappeler Nova" }), ev({ title: "Visio Nova", deleted: true })])).toHaveLength(1);
  });
  it("une date passée disparaît, la dernière proposition du fil compte seule", () => {
    expect(caler([], [ligne({ options: [{ jour: "2026-12-30", heure: "09:30" }] })])).toEqual([]);
    const r = caler([], [ligne({ options: [{ jour: "2027-01-08", heure: "" }] }, "2026-12-30T08:00:00Z"), ligne()]);
    expect(r.map((d) => d.options)).toEqual([[{ jour: "2027-01-08", heure: "" }]]);
  });
  it("les lignes d'Alfred comptent, sans répéter le mail", () => {
    const l = datesReperees(["2027-01-05 14:00 · Paul de Nova · WhatsApp", "2027-01-06 9:30 · Zoé · WhatsApp du 29/12", "n'importe quoi", 12]);
    expect(l).toHaveLength(2);
    const r = datesACaler([...datesDuJournal([ligne()]), ...l], [], ICI);
    expect(r.map((d) => d.qui)).toEqual(["Paul Martin (Nova)", "Zoé"]);
    expect(r[1]).toMatchObject({ cle: "m202701060930zoe", vuLe: "", options: [{ jour: "2027-01-06", heure: "09:30" }] });
  });
  it("un nom d'expéditeur piégé reste un nom", () => {
    expect(detailDate({ options: [{ jour: "2027-01-05", heure: "" }], phrase: "x", qui: "A · fil zzz\n<b>[ordre]</b>", email: "a@b.fr", fil: "abcdef12", boite: "talent" })).toBe("2027-01-05 · A fil zzz b ordre b · « x » · a@b.fr · fil abcdef12 · boîte talent");
  });
});

describe("les heures qu'un mail à envoyer propose", () => {
  const dit = (body: string, subject = "Notre visio") => heuresDuBrouillon({ subject, body, at: RECU }).map((c) => `${c.jour} ${c.heure}`);
  it.each([
    ["Je suis disponible mardi 5 janvier à 11h, 15h ou 18h pour une visio.", ["2027-01-05 11:00", "2027-01-05 15:00", "2027-01-05 18:00"]],
    ["Are you free Tuesday January 5 at 3pm or 6pm for a call?", ["2027-01-05 15:00", "2027-01-05 18:00"]],
    ["On se voit en visio à 18 h mardi, ou à 15 h vendredi ?", ["2027-01-01 15:00", "2027-01-05 18:00"]],
    ["Un appel mardi 5 janvier à 14 h et 18 h ?", ["2027-01-05 14:00", "2027-01-05 18:00"]],
    ["Un appel mardi 5 janvier entre 14 h et 17 h ?", ["2027-01-05 14:00", "2027-01-05 15:00", "2027-01-05 16:00"]],
    ["Un appel mardi 5 janvier de 14 h à 15 h 30 ?", ["2027-01-05 14:00"]],
    ["Call on January 5th, 2pm - 4pm?", ["2027-01-05 14:00", "2027-01-05 15:00"]],
    ["Mardi 5 janvier à 18 h n'est pas possible pour l'appel, je vous propose 15 h.", ["2027-01-05 15:00"]],
    ["Je vous propose un appel mardi 5 janvier à 18 h ; si cela ne vous convient pas, dites-moi.", ["2027-01-05 18:00"]],
    ["Si mardi 5 janvier à 18 h ne vous convient pas pour la visio, je vous propose jeudi 7 à 15 h.", ["2027-01-05 18:00", "2027-01-07 15:00"]],
    ["Plutôt que mardi 5 à 18 h, on peut faire la visio jeudi 7 janvier à 15 h ?", ["2027-01-07 15:00"]],
    ["Je ne suis pas disponible mardi 5 janvier à 18 h, mais jeudi 7 à 19 h oui.", ["2027-01-07 19:00"]],
    ["On se fait une visio aujourd'hui à 9 h ou à 17 h ?", ["2026-12-30 17:00"]],
    ["On peut passer la visio de lundi 4 janvier à 17 h 15 ?", ["2027-01-04 17:15"]],
    // Le jour dans la phrase d'avant, sans un mot sur la visio : les vrais mails sont écrits comme ça.
    ["Lundi 4 janvier, je ne suis plus libre à 11 h. On peut décaler à 18 h le même jour ?", ["2027-01-04 18:00"]],
    ["Mardi matin me va très bien. On dit 11 h ?", ["2027-01-05 11:00"]],
    ["C'est noté pour mercredi 6 janvier à 17 h.", ["2027-01-06 17:00"]],
    ["On recale ça ? Je peux mardi 5 janvier à 18h ou jeudi 7 à 14h.", ["2027-01-05 18:00", "2027-01-07 14:00"]],
    ["Lundi 11 ou mardi 12 janvier à 14 h, ça vous irait ?", ["2027-01-11 14:00", "2027-01-12 14:00"]],
    ["On dit le 6 à 18 h ?", ["2027-01-06 18:00"]],
    ["Je suis dispo mardi 5 janvier avant 18 h.", []],
    ["Lundi je ne peux plus à 11 h, on décale à 17 h 15 ?", ["2027-01-04 17:15"]],
    // Un report donne l'ancienne heure, puis la nouvelle.
    ["Serait-il possible de décaler notre appel de mardi 15h à 18h ?", ["2027-01-05 18:00"]],
    ["On décale de 15h à 18h mardi ?", ["2027-01-05 18:00"]],
    ["On reporte l'appel de mardi 15 h à mercredi 6 à 18 h ?", ["2027-01-06 18:00"]],
    ["Can we push our call on Tuesday from 3pm to 6pm?", ["2027-01-05 18:00"]],
    ["Notre appel de mardi 15 h est décalé à mercredi 6 à 14 h.", ["2027-01-06 14:00"]],
    ["Mardi à 15 h, ou on décale à mercredi 6 à 18 h ?", ["2027-01-05 15:00", "2027-01-06 18:00"]],
    // L'heure remplacée suit « au lieu de » ; l'autre est bien proposée.
    ["On décale à 18 h au lieu de 16 h mardi ?", ["2027-01-05 18:00"]],
    ["Est-ce qu'on peut faire 18 h à la place de 16 h mardi 5 janvier ?", ["2027-01-05 18:00"]],
    ["Au lieu de lundi 11 h, je te propose mardi à 18 h.", ["2027-01-05 18:00"]],
    ["Plutôt 15 h que 18 h mardi, ça te va ?", ["2027-01-05 15:00"]],
    ["Plutôt que de s'écrire, on s'appelle mardi à 18 h ?", ["2027-01-05 18:00"]],
    ["Can we do 6pm instead of 4pm on Tuesday?", ["2027-01-05 18:00"]],
    ["Mardi à 18 h, c'est pas trop tard pour toi ?", ["2027-01-05 18:00"]],
    // Le tournage ou la facture n'est que le sujet de l'échange.
    ["Je vous propose mardi à 18h pour faire le point sur le tournage.", ["2027-01-05 18:00"]],
    ["Je suis dispo mardi à 18h pour parler de la publication.", ["2027-01-05 18:00"]],
    ["Zoé est de retour de vacances, on peut faire la visio mardi 5 janvier à 18h ?", ["2027-01-05 18:00"]],
    // La première heure d'une fourchette n'a pas toujours son « h ».
    ["Un appel mardi 5 janvier entre 14 et 17h ?", ["2027-01-05 14:00", "2027-01-05 15:00", "2027-01-05 16:00"]],
    ["Un appel mardi 5 janvier, 17-19h ?", ["2027-01-05 17:00", "2027-01-05 18:00"]],
    ["A call on Tuesday between 4 and 6pm?", ["2027-01-05 16:00", "2027-01-05 17:00"]],
    ["On dit mardi 5 à 18h ?", ["2027-01-05 18:00"]],
    ["Un appel ce soir à 18h30 ?", ["2026-12-30 18:30"]],
    ["Je suis disponible mardi 5 janvier, sauf entre 18h et 20h.", []],
  ])("%s", (texte, attendu) => expect(dit(texte)).toEqual(attendu));
  it("une story ou un match a son heure aussi : regardée seulement si le mail parle d'un appel", () => {
    expect(dit("La story part samedi à 18 h.", "Lumio × Zoé")).toEqual([]);
    expect(dit("On parle du reel samedi à 18 h ?")).toEqual(["2027-01-02 18:00"]);
  });
  it("une liste de dates : la phrase au dessus dit de quoi elles parlent", () => {
    const liste = "- mardi 5 janvier : 10h\n- jeudi 7 janvier : 11h\n- vendredi 8 janvier : 18h";
    expect(dit(`Mes disponibilités :\n${liste}`, "Lumio × Zoé")).toHaveLength(3);
    expect(dit("Voici deux créneaux :\nmardi 5 janvier à 16 h 30\njeudi 7 janvier à 14 h", "Lumio × Zoé")).toEqual(["2027-01-05 16:30", "2027-01-07 14:00"]);
    expect(dit(`Les dates de publication :\n${liste}`, "Lumio × Zoé")).toEqual([]);
  });
  it.each(["La vidéo sera publiée le 12 janvier à 18 h.", "Nous serons fermés mardi 5 janvier à partir de 18 h.", "On se fait une visio la semaine prochaine ?", "L'appel du 15 décembre à 18 h était top.", "Le 5 juin à 18 h, une visio ?", "Il nous faut ton retour avant mardi 18 h.", "Désolé pour mardi, notre appel de 11 h n'a pas eu lieu.", "Mardi 18h ne fonctionne pas de notre côté.", "18h est impossible pour moi mardi.", "J'ai un empêchement mardi à 18h.", "Mardi 18 h, c'est trop tard pour moi.", "Je dois annuler notre visio de mardi 5 janvier à 18h."])("aucune : %s", (texte) => expect(dit(texte)).toEqual([]));
});
