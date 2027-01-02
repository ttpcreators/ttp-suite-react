import { useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { refreshAppState, updateAppStateKey } from "./appState";
import { useLiveKey } from "./useLive";
import { BELL_SIGNAL_DELAY_MS, bellReadDue, onBellSignal } from "./bellRefresh";
import { buildDeepLink, creatorDeepLink } from "./deepLink";
import { lienActivite, pageActivite } from "../../supabase/functions/_shared/activityLien.ts";
import { EMPTY, fmtDay, todayISO, fmtDepuis } from "./dates";
import { titleCase } from "./utils";
import { conceptColumnsMissing, conceptState } from "./briefConcept";
import { toast } from "@/components/ui/toast";
import type { NotificationItem } from "@/components/ui/notifications";
import { myDisplayName, teamNames } from "./team";
import { dealsAPrevenir, porteurDeNom, relaisAPrevenir, texteDeal, texteRelais } from "../../supabase/functions/_shared/dealsEquipe.ts";
import { mentionsAPrevenir, pageDeCible, texteMention } from "../../supabase/functions/_shared/commentaires.ts";
import { closeMailThreadNotifications } from "./appBadge";
import { activityText } from "../../supabase/functions/_shared/activityText";
import { isOverdueInvoice } from "./relance";
import { lignesAvis, lignesNouvelles, COLONNES_TRACE, lignesCreateurs, type TraceCreateur } from "./clocheCreateurs";
import type { Nouvelle } from "./nouvelles";
import { upcomingBirthdays } from "../../supabase/functions/_shared/birthdays";
import { ilYAJours, kitsOuvertsHier, type Ouverture } from "./mediakitOuvertures";
import { couper } from "../../supabase/functions/_shared/texteSur.ts";

type Deadline = { creator: string; type: string; start: string; months: number };
function ctEnd(start: string, months: number): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(start);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1 + (months || 0), Number(m[3]));
}
function ctDaysLeft(d: Date): number {
  const t = new Date();
  return Math.round((d.getTime() - new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) / 86400000);
}
/** Lien vers l'objet d'une page de l'agence ; sans page, aucun lien. */
function lienVue(view: string | undefined, item: string | null | undefined): string | undefined {
  return view ? buildDeepLink({ open: "view", view, ...(item ? { item } : {}) }) : undefined;
}
/** Depuis quand, format commun : « aujourd'hui », « hier », « 23 j », « 4 mois » ; « — » sans date. */
function agoLabel(iso: string | null): string {
  return fmtDepuis(iso) || EMPTY;
}

// File d'attente d'effacements (module-level) : sérialise les écritures du blob
// `notifDismissed` pour éviter la course read-merge-write entre deux dismiss.
let dismissQueue: Promise<void> = Promise.resolve();
// Dernier blob agence bien lu (repli quand une relecture échoue).
let lastApp: Record<string, unknown> = {};

/** Notifications dérivées des vraies données : activité créateur, factures en retard, briefs et concepts à valider, événements.
 *  Les IDs sont STABLES (contenu, pas index) pour que l'effacement persiste :
 *  les ids effacés sont mémorisés dans le blob agence `notifDismissed`.
 *  `enabled` : agence seulement (un créateur ne voit jamais la cloche, aucune lecture pour lui).
 *  `fondateur` : voit aussi les avis des créateurs sur l'agence. */
export function useNotifications(enabled = true, fondateur = false): { items: NotificationItem[]; dismiss: (ids: string[]) => void } {
  const [items, setItems] = useState<NotificationItem[]>([]);
  // Tick live (toutes les 20 s quand on se sert de l'app) : la cloche ne relit la base qu'une
  // fois par minute au plus (src/lib/bellRefresh.ts, comme les pastilles du menu). Le tick reste
  // utile après une connexion par formulaire (un fetch parti AVANT l'auth renvoie vide).
  const live = useLiveKey();
  // Retour dans l'app, ou action qui concerne la cloche (signalBell) : relecture sans attendre.
  const [kick, setKick] = useState(0);
  const lastAt = useRef(0);
  const forced = useRef(false);
  const req = useRef(0); // seule la dernière lecture lancée s'affiche
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    const force = () => {
      forced.current = true;
      setKick((k) => k + 1);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") force();
    };
    const off = onBellSignal(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(force, BELL_SIGNAL_DELAY_MS);
    });
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      off();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      // Plus agence (déconnexion…) : lecture en cours ignorée, liste vide (voir le retour du hook).
      req.current++;
      lastAt.current = 0;
      return;
    }
    if (!bellReadDue({ now: Date.now(), lastAt: lastAt.current, forced: forced.current })) return;
    forced.current = false;
    lastAt.current = Date.now();
    const my = ++req.current;
    // Lecture dépassée (une plus récente est partie) ou cloche démontée : résultat ignoré.
    const alive = () => mounted.current && req.current === my;
    const run = async () => {
    // Attend la restauration de la session : un fetch pré-auth renvoie des
    // listes vides (RLS) et mettrait en cache un blob vide → les notifications
    // effacées réapparaîtraient au refresh. On repart toujours d'un blob frais.
    const { data: s } = await supabase.auth.getSession();
    if (!alive()) return;
    if (!s.session) {
      lastAt.current = 0; // pas encore connecté : on réessaie au prochain tick
      setItems([]);
      return;
    }
    // Mon prénom (Gianni ou Marc) : la cloche dit à chacun la fin des deals qu'il suit.
    const monNom = await myDisplayName().catch(() => "");
    if (!alive()) return;
    const todayStr = todayISO();
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const emailSince = new Date(Date.now() - 3 * 86400000).toISOString(); // emails reçus : 72 h
    Promise.all([
      // Factures en retard : même règle que Facturation (statut « retard », ou « attente » échue).
      supabase.from("invoices").select("id,party,amount,status,date").in("status", ["retard", "attente"]),
      supabase.from("briefs").select("id,brand,creator,status").eq("status", "valider"),
      supabase.from("events").select("id,date,time,title").or("deleted.is.null,deleted.eq.false").gte("date", todayStr).order("date").limit(3),
      // Blob frais, mais partagé avec le rafraîchissement des pages (une seule lecture par
      // tick). Lecture échouée ≠ blob vide : on garde le dernier lu, sinon les
      // notifications effacées (notifDismissed) réapparaissaient à la moindre coupure.
      refreshAppState(5_000).then(
        (st) => (lastApp = st),
        () => lastApp,
      ),
      supabase.from("todos").select("id,text,creator,created_at").eq("source", "creator").gte("created_at", weekAgo).order("created_at", { ascending: false }).limit(30),
      supabase.from("ideas").select("id,text,creator,created_at").eq("source", "creator").gte("created_at", weekAgo).order("created_at", { ascending: false }).limit(30),
      supabase.from("events").select("id,title,who,created_at").eq("source", "creator").or("deleted.is.null,deleted.eq.false").gte("created_at", weekAgo).order("created_at", { ascending: false }).limit(30),
      // « * » : marche avant/après la colonne read_at (mail ouvert dans Gmail ou Spark).
      supabase.from("email_activity").select("*").eq("direction", "in").gte("created_at", emailSince).order("created_at", { ascending: false }).limit(8),
      // Bugs remontés par l'app (agence uniquement via RLS), non résolus : seulement les colonnes
      // utiles (pas les piles d'erreur). resolved_at est en prod depuis le 2026-10-03.
      supabase.from("error_log").select("id,message,created_at,resolved_at").is("resolved_at", null).gte("created_at", weekAgo).order("created_at", { ascending: false }).limit(100),
      // Mails créatrices : leurs avis (En cours / Validé / Refusé) et leurs messages non lus.
      supabase.from("creator_mail_status_log").select("id,creator,thread_id,status,comment,created_at").eq("by_role", "creator")
        .gte("created_at", weekAgo).order("created_at", { ascending: false }).limit(8),
      supabase.from("creator_mail_notes").select("id,creator,thread_id,body,created_at").is("agency_read_at", null)
        .gte("created_at", weekAgo).order("created_at", { ascending: false }).limit(8),
      // Équipe agence : ce que les AUTRES ont fait (3 derniers jours).
      supabase.from("agency_activity").select("*").neq("actor_id", s.session.user.id)
        .gte("created_at", new Date(Date.now() - 3 * 86400000).toISOString())
        .order("created_at", { ascending: false }).limit(15),
      teamNames(),
      supabase.from("creators").select("id,name,birth,status"),
      // Concepts proposés par les créateurs (colonnes du SQL 2026-11-23 ; absentes : aucune ligne).
      supabase.from("briefs").select("id,brand,creator,collab_id,concept,concept_status,concept_at").eq("concept_status", "propose"),
      // Compteur anonyme des media kits (SQL 2026-12-16 ; table absente : aucune ligne).
      supabase.from("mediakit_ouvertures").select("creator_id,jour,n").eq("jour", ilYAJours(todayStr, 1)),
      // Tout le reste de ce qu'un créateur fait dans son espace (src/lib/clocheCreateurs.ts).
      supabase.from("activity_events").select(COLONNES_TRACE).eq("target", "agency").gte("updated_at", weekAgo).order("updated_at", { ascending: false }).limit(300),
      // « Donner des nouvelles », réponses de l'agence comprises : un fil répondu n'a plus de ligne.
      supabase.from("messages").select("id, sender, body, creator, created_at").like("thread_key", "nouvelles:%").gte("created_at", weekAgo).order("created_at", { ascending: false }).limit(200),
      // À part des créateurs ci-dessus : une colonne absente ne doit pas vider le reste.
      fondateur ? supabase.from("creators").select("id,name,objectifs") : null,
    ]).then(([inv, br, ev, app, tdC, idC, evC, mailIn, bugs, mailAvis, mailNotes, team, names, crea, conc, kits, traces, nouv, avis]) => {
      if (!alive()) return;
      if (inv.error || br.error || ev.error) {
        console.error("Chargement des notifications échoué:", { inv: inv.error, br: br.error, ev: ev.error });
        lastAt.current = 0; // nouvel essai au prochain tick
        setItems([]);
        return;
      }
      const out: NotificationItem[] = [];
      // Bugs non résolus (7 j) : une seule alerte, id = dernier bug (réapparaît si un nouveau survient).
      if (!bugs.error) {
        const openBugs = ((bugs.data as { id: string; message: string | null; created_at: string; resolved_at?: string | null }[]) ?? []).filter((b) => !b.resolved_at);
        if (openBugs.length) {
          const kinds = new Set(openBugs.map((b) => b.message ?? ""));
          out.push({
            id: `bug:${openBugs[0].id}`,
            title: kinds.size > 1 ? `${kinds.size} bugs à regarder` : "Un bug à regarder",
            description: `${(openBugs[0].message ?? "").slice(0, 90)} · Réglages → Diagnostic`,
            time: agoLabel(openBugs[0].created_at),
            kind: "bug",
            page: "diagnostique",
          });
        }
      }
      // Activité créateur en premier (7 derniers jours) — désactivable dans Paramètres.
      const prefs = ((app as Record<string, unknown>).notifPrefs as Record<string, boolean | undefined>) ?? {};
      // Anniversaires des créateurs : la veille et le jour J (même réglage que le résumé du matin).
      if (prefs.digestBirthdays !== false && !crea.error) {
        const creaRows = (crea.data ?? []) as { id?: string | null; name: string; birth: string | null; status: string | null }[];
        const idOf = new Map(creaRows.map((r) => [r.name, r.id ?? null]));
        for (const b of upcomingBirthdays(creaRows, todayStr)) {
          const who = titleCase(b.name);
          const age = b.age ? `${b.age} ans` : "";
          const id = idOf.get(b.name);
          out.push({
            id: `${b.when === "today" ? "bday" : "bday-eve"}:${b.date}:${b.name}`,
            title: b.when === "today" ? `Anniversaire de ${who} aujourd'hui` : `Anniversaire de ${who} demain`,
            description: [age, b.when === "today" ? "Pense à lui souhaiter" : "Un message ou un petit cadeau ?"].filter(Boolean).join(" · "),
            time: b.when === "today" ? "aujourd'hui" : "demain",
            kind: "event",
            page: "roster",
            // Toucher la ligne ouvre sa fiche (lien par identifiant, src/lib/deepLink.ts).
            ...(id ? { link: creatorDeepLink(id) } : {}),
          });
        }
      }
      // Media kits ouverts hier : UNE ligne par jour, sans savoir par qui (compteur anonyme du
      // site). Mène à « À contacter », pour relancer les envois en attente.
      if (prefs.bellMediakits !== false && !kits.error && !crea.error) {
        const hier = ilYAJours(todayStr, 1);
        const txt = kitsOuvertsHier((kits.data ?? []) as Ouverture[], (crea.data ?? []) as { id: string; name: string }[], hier);
        if (txt) out.push({ id: `kits:${hier}`, title: "Media kits ouverts hier", description: txt, time: "hier", kind: "creator", page: "whatsapp" });
      }
      // Équipe : « Gianni a terminé la tâche … » (désactivable dans Paramètres).
      if (prefs.bellTeamActivity !== false && !team.error) {
        for (const a of (team.data ?? []) as { id: string; actor_id: string | null; actor_name: string | null; verb: string; entity: string; label: string; detail: string | null; created_at: string }[]) {
          const t = activityText(a);
          const who = (a.actor_id && names.get(a.actor_id)) || a.actor_name || "L'équipe";
          out.push({ id: `team:${a.id}`, title: `${who} ${t.action}`, description: t.what, time: agoLabel(a.created_at), kind: "team", page: pageActivite([a]), lien: () => lienActivite(supabase, [a]) });
        }
      }
      // Deals de l'équipe (idées 12 et 13 du 13/12, _shared/dealsEquipe.ts), même réglage que l'équipe :
      // mes marques signées ou perdues par quelqu'un d'autre ces 7 jours, avec la raison de la perte ;
      // et pour Marc, les marques que Gianni vient de lui passer pour closer.
      if (prefs.bellTeamActivity !== false) {
        const moi = { uid: s.session.user.id, porteur: porteurDeNom(monNom) };
        const now = Date.now();
        for (const d of dealsAPrevenir(app, moi, now)) {
          const txt = texteDeal(d);
          out.push({ id: `deal:${d.id}:${d.resultat}:${d.at.slice(0, 16)}`, title: txt.title, description: txt.description, time: agoLabel(d.at), kind: "team", page: "prospection" });
        }
        for (const r of relaisAPrevenir(app, moi, now)) {
          const txt = texteRelais(r);
          out.push({ id: `relais:${r.id}:${r.at.slice(0, 16)}`, title: txt.title, description: txt.description, time: agoLabel(r.at), kind: "team", page: "prospection" });
        }
      }
      // Mentions (idée 16 du 13/12, _shared/commentaires.ts) : un commentaire qui me cite (@Marc, @Gianni)
      // sur une fiche marque, une collab ou le point du lundi, 7 jours. Toujours montrées : on m'appelle.
      {
        const moi = { uid: s.session.user.id, porteur: porteurDeNom(monNom) };
        for (const c of mentionsAPrevenir((app as Record<string, unknown> | null)?.commentaires, moi, Date.now())) {
          const txt = texteMention(c);
          out.push({ id: `mention:${c.id}`, title: txt.title, description: txt.description, time: agoLabel(c.at), kind: "team", page: pageDeCible(c.cible), link: lienVue(pageDeCible(c.cible), c.cible.split(":")[1]) });
        }
      }
      const bellCreator = prefs.bellCreatorActivity !== false;
      if (bellCreator && !tdC.error) {
        ((tdC.data as { id: string; text: string; creator: string | null; created_at: string | null }[]) ?? []).forEach((t) =>
          out.push({
            // Texte coupé sans séparer un emoji (couper) : l'id effacé est écrit en base, et une
            // moitié d'emoji y serait refusée. Même clé dans l'outil notifications (ttp-mcp/tools.ts).
            id: `ctd:${t.created_at}:${couper(t.text, 40)}`,
            title: "Nouvelle tâche d'un créateur",
            page: "todo",
            link: lienVue("todo", t.id),
            description: `${t.creator ? titleCase(t.creator) : "Créateur"} · ${t.text}`,
            time: agoLabel(t.created_at),
            kind: "creator",
          }),
        );
      }
      if (bellCreator && !idC.error) {
        ((idC.data as { id: string; text: string; creator: string | null; created_at: string | null }[]) ?? []).forEach((i) =>
          out.push({
            id: `cid:${i.created_at}:${couper(i.text, 40)}`,
            title: "Nouvelle idée d'un créateur",
            page: "ideas",
            link: lienVue("ideas", i.id),
            description: `${i.creator ? titleCase(i.creator) : "Créateur"} · ${i.text}`,
            time: agoLabel(i.created_at),
            kind: "creator",
          }),
        );
      }
      if (bellCreator && evC && !evC.error) {
        ((evC.data as { id: string; title: string | null; who: string | null; created_at: string | null }[]) ?? []).forEach((e) =>
          out.push({
            id: `cev:${e.created_at}:${couper(e.title ?? "", 40)}`,
            title: "Nouvel évènement d'un créateur",
            page: "planning",
            link: lienVue("planning", e.id),
            description: `${e.who ? titleCase(e.who) : "Créateur"} · ${e.title ?? ""}`,
            time: agoLabel(e.created_at),
            kind: "creator",
          }),
        );
      }
      if (bellCreator && !mailAvis.error) {
        const AVIS: Record<string, string> = { encours: "En cours", valide: "Validé", refuse: "Refusé" };
        ((mailAvis.data as { id: string; thread_id: string | null; creator: string; status: string; comment: string | null; created_at: string }[]) ?? []).forEach((a) =>
          out.push({
            id: `cma:${a.id}`,
            title: "Avis sur un mail",
            page: "mails",
            link: lienVue("mails", a.thread_id),
            description: `${titleCase(a.creator)} · ${AVIS[a.status] ?? a.status}${a.comment ? ` · « ${a.comment.slice(0, 80)} »` : ""}`,
            time: agoLabel(a.created_at),
            kind: "creator",
          }),
        );
      }
      if (bellCreator && !mailNotes.error) {
        ((mailNotes.data as { id: string; thread_id: string | null; creator: string; body: string; created_at: string }[]) ?? []).forEach((n) =>
          out.push({
            id: `cmn:${n.id}`,
            title: "Message sur un mail",
            page: "mails",
            link: lienVue("mails", n.thread_id),
            description: `${titleCase(n.creator)} · ${n.body.slice(0, 100)}`,
            time: agoLabel(n.created_at),
            kind: "creator",
          }),
        );
      }
      // Un concept proposé ou un brief « À valider » a déjà sa ligne.
      const briefsDits = new Set([...(br.data ?? []), ...(conc.data ?? [])].map((b) => String((b as { id: string }).id)));
      if (bellCreator && !traces.error) out.push(...lignesCreateurs(((traces.data as TraceCreateur[]) ?? []).filter((x) => x.object_type !== "brief" || !briefsDits.has(x.object_id)), agoLabel));
      if (bellCreator && !nouv.error) out.push(...lignesNouvelles((nouv.data ?? []) as Nouvelle[], (crea.data ?? []) as { id: string; name: string }[], (evC.data ?? []) as { who: string | null; created_at: string | null }[], agoLabel));
      if (bellCreator && avis && !avis.error) out.push(...lignesAvis((avis.data ?? []) as { id: string; name: string; objectifs?: unknown }[], weekAgo, agoLabel));
      // Emails reçus sur la boîte agence (remplis par gmail-poll) — désactivable.
      const bellEmail = prefs.emailReceivedBell !== false;
      if (bellEmail && mailIn && !mailIn.error) {
        const rowsIn = (mailIn.data as { id: string; subject: string | null; contact_name: string | null; contact_email: string | null; created_at: string | null; gmail_message_id: string | null; thread_id: string | null; box?: string | null; read_at?: string | null }[]) ?? [];
        // Lus dans Gmail, Spark ou ici : leurs notifications se ferment aussi sur ce téléphone.
        void closeMailThreadNotifications(rowsIn.filter((e) => e.read_at && e.thread_id).map((e) => e.thread_id!));
        rowsIn.forEach((e) =>
          out.push({
            id: `mail:${e.gmail_message_id ?? e.created_at}`,
            title: "Nouveau mail reçu",
            page: "mails",
            link: buildDeepLink({ open: "mails", ...(e.thread_id ? { thread: e.thread_id } : {}), ...(e.box === "talent" || e.box === "partnerships" ? { box: e.box } : {}) }),
            description: `${e.contact_name || e.contact_email || "Contact"} · ${e.subject || "(sans objet)"}`,
            time: agoLabel(e.created_at),
            kind: "email",
            read: !!e.read_at,
            mail: e.thread_id ? { activityId: e.id, threadId: e.thread_id, box: e.box ?? null } : undefined,
          }),
        );
      }
      ((inv.data as { id: string; party: string; amount: string; status: string; date: string | null }[]) ?? []).filter((i) => isOverdueInvoice(i)).forEach((i) =>
        out.push({
          id: `inv:${i.id}`,
          title: "Facture en retard",
          page: "relances",
          link: lienVue("facturation", i.id),
          description: `${i.party} · ${i.amount}`,
          time: "à relancer",
          kind: "facture",
        }),
      );
      ((br.data as { id: string; brand: string; creator: string | null }[]) ?? []).forEach((b) =>
        out.push({
          id: `br:${b.id}`,
          title: "Brief à valider",
          page: "briefs",
          link: lienVue("briefs", b.id),
          description: `${b.brand}${b.creator ? ` × ${titleCase(b.creator)}` : ""}`,
          time: "en attente",
          kind: "brief",
        }),
      );
      // Concept à valider : le créateur attend l'agence, qui valide dans la fiche collab (page
      // Collabs, bloc « Côté créateur »). Un nouveau concept refait une ligne (sa date dans l'id).
      if (conc.error) {
        if (!conceptColumnsMissing(conc.error)) console.warn("Concepts à valider non lus:", conc.error.message);
      } else {
        ((conc.data as { id: string; brand: string | null; creator: string | null; concept: string | null; collab_id: string | null; concept_status: string | null; concept_at: string | null }[]) ?? [])
          .filter((b) => conceptState(b) === "propose")
          .forEach((b) =>
            out.push({
              id: `concept:${b.id}:${b.concept_at ?? ""}`,
              title: "Concept à valider",
              page: b.collab_id ? "collabs" : "briefs",
              link: b.collab_id ? lienVue("collabs", b.collab_id) : lienVue("briefs", b.id),
              description: `${b.brand?.trim() || EMPTY}${b.creator ? ` × ${titleCase(b.creator)}` : ""}`,
              time: b.concept_at ? agoLabel(b.concept_at) : "en attente",
              kind: "brief",
            }),
          );
      }
      ((ev.data as { id: string; date: string; time: string; title: string }[]) ?? []).forEach((e) =>
        out.push({
          id: `ev:${e.id}`,
          title: "Événement à venir",
          description: `${e.title}${e.time && e.time !== "—" ? ` · ${e.time}` : ""}`,
          time: fmtDay(e.date) || e.date,
          kind: "event",
          page: "planning",
          link: lienVue("planning", e.id),
        }),
      );
      // Contrats bientôt échus (≤ 60 jours) ou déjà expirés.
      (((app as Record<string, unknown>).contractDeadlines as Deadline[]) ?? []).forEach((d) => {
        const end = ctEnd(d.start, d.months);
        if (!end) return;
        const left = ctDaysLeft(end);
        if (left > 60) return;
        out.push({
          id: `ct:${d.creator}:${d.type}:${d.start}`,
          title: left < 0 ? "Contrat expiré" : "Contrat à renouveler",
          page: "echeances",
          description: `${titleCase(d.creator)} · ${d.type}`,
          time: left < 0 ? `expiré depuis ${-left} j` : `expire dans ${left} j`,
          kind: "contrat",
        });
      });
      // Ne réaffiche jamais ce qui a été effacé (persisté dans le blob).
      const dismissed = new Set(((app as Record<string, unknown>).notifDismissed as string[]) ?? []);
      setItems(out.filter((n) => !dismissed.has(n.id)));
    }).catch((e) => {
      if (!alive()) return;
      console.error("Notifications : échec réseau:", e);
      lastAt.current = 0; // nouvel essai au prochain tick
      setItems([]);
    });
    };
    void run();
  }, [live, kick, enabled, fondateur]);

  /** Efface définitivement (persiste les ids dans le blob agence, tous appareils).
   *  Sérialisé : deux effacements rapprochés ne se court-circuitent pas (chacun
   *  relit le blob frais APRÈS le précédent, sinon le 1er réapparaîtrait). */
  const dismiss = (ids: string[]) => {
    if (!ids.length) return;
    setItems((prev) => prev.filter((n) => !ids.includes(n.id)));
    // Chaque étape attrape sa propre erreur : un échec réseau ne bloque pas la
    // file pour les effacements suivants (comme mutateBin dans trash.ts).
    dismissQueue = dismissQueue.then(async () => {
      let ok = false;
      try {
        // Ajoutés à la liste À JOUR, réappliqué si un autre appareil a écrit entre-temps.
        const r = await updateAppStateKey<string[]>("notifDismissed", (cur) =>
          [...new Set([...((cur as string[] | undefined) ?? []), ...ids])].slice(-300), // borne la liste
        );
        ok = r.etat === "ok";
      } catch {
        /* relecture impossible (réseau) : signalé ci-dessous */
      }
      if (!ok) toast("Effacement non synchronisé, réessaie");
    });
  };

  return { items: enabled ? items : NO_ITEMS, dismiss };
}

const NO_ITEMS: NotificationItem[] = [];
