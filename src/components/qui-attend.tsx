/**
 * « Qui attend une réponse » : tableau en tête de l'accueil (nouveauté du 18 décembre 2026).
 * Mails, DM Instagram et WhatsApp dont le dernier message vient de l'autre, avec un compteur
 * (vert sous 2 h, orange sous 24 h, rouge au-delà). Un toucher ouvre le fil, où la réponse
 * préparée par Alfred attend déjà (mail_reply_drafts pour un mail, page Agents sinon).
 * Logique : src/lib/quiAttend.ts.
 */
import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "@/components/icons";
import { InstagramIcon, WhatsAppIcon } from "@/components/ui/canal-icons";
import { TtpMail } from "@/components/icons/ttp-icons";
import { supabase } from "@/lib/supabase";
import { useAppState, type AppState } from "@/lib/appState";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { requestIntent } from "@/lib/openIntent";
import { useIgnoredSenders } from "@/lib/mailIgnored";
import { TONE_SOFT } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { isIgnoredSender } from "../../supabase/functions/_shared/mailIgnore.ts";
import { dureeAttente, lireWhatsAppAttente, quiAttend, tonAttente, type Attente, type DmAttente, type MailAttente } from "@/lib/quiAttend";

const go = (id: string) => window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: id }));

/** Lignes montrées avant « Voir les autres ». */
const MONTRES = 5;

type Lu = {
  mails: MailAttente[];
  marques: Record<string, string>;
  pretes: string[];
  dms: DmAttente[];
  props: { type: string; cible: string | null }[];
};

function useQuiAttend(voitAgent: boolean): Lu | null {
  const live = useLiveKey();
  const [lu, setLu] = useState<Lu | null>(() => getCache<Lu>("aujourdhui:quiAttend"));
  useEffect(() => {
    let alive = true;
    const depuis = new Date(Date.now() - 7 * 86400_000).toISOString();
    const depuis24 = new Date(Date.now() - 86400_000).toISOString();
    (async () => {
      const [boite, dms, pretes, props] = await Promise.all([
        supabase.functions
          .invoke("gmail-history", { body: { inbox: true, box: "all" } })
          .then((r) => ((r.data as { threads?: MailAttente[] } | null)?.threads ?? []))
          .catch(() => [] as MailAttente[]),
        supabase
          .from("ig_threads")
          .select("id, username, name, updated_at, last_from_me, hidden")
          .eq("last_from_me", false)
          .gte("updated_at", depuis)
          .order("updated_at", { ascending: false })
          .limit(50)
          .then((r) => (r.data as DmAttente[] | null) ?? []),
        supabase
          .from("mail_reply_drafts")
          .select("thread_id")
          .is("used_at", null)
          .gte("created_at", depuis24)
          .then((r) => ((r.data as { thread_id: string }[] | null) ?? []).map((x) => x.thread_id)),
        voitAgent
          ? supabase
              .schema("agent")
              .from("actions")
              .select("type, cible")
              .eq("statut", "a_valider")
              .in("type", ["instagram", "whatsapp"])
              .limit(200)
              .then((r) => (r.data as { type: string; cible: string | null }[] | null) ?? [])
          : Promise.resolve([] as { type: string; cible: string | null }[]),
      ]);
      const adresses = [...new Set(boite.filter((t) => t.direction !== "out").map((t) => t.email.toLowerCase()).filter(Boolean))].slice(0, 120);
      const marques: Record<string, string> = {};
      if (adresses.length) {
        const { data } = await supabase.from("contacts").select("email, brand").in("email", adresses);
        for (const c of (data as { email: string | null; brand: string | null }[] | null) ?? []) {
          if (c.email && c.brand) marques[c.email.toLowerCase()] = c.brand;
        }
      }
      const next: Lu = { mails: boite, marques, pretes, dms, props };
      if (!alive) return;
      setLu(next);
      setCache("aujourdhui:quiAttend", next);
    })().catch(() => {
      /* lecture impossible : le tableau garde la dernière copie */
    });
    return () => {
      alive = false;
    };
  }, [live, voitAgent]);
  return lu;
}

// Mail : l'icône de l'app ; Instagram et WhatsApp : leur vraie icône, dans leur couleur.
const ICONE = { mail: TtpMail, dm: InstagramIcon, whatsapp: WhatsAppIcon } as const;
const CANAL = { mail: "Mail", dm: "Instagram", whatsapp: "WhatsApp" } as const;
type Canal = keyof typeof CANAL;
const ORDRE: Canal[] = ["mail", "dm", "whatsapp"];

function ouvrir(a: Attente) {
  const o = a.ouvrir;
  if (!o) return;
  if (o.genre === "mail") {
    requestIntent("mail:open", JSON.stringify({ thread: o.thread, box: o.box }));
    go("mails");
  } else if (o.genre === "dm") {
    requestIntent("dm:open", o.id);
    go("messages");
  } else go("agent");
}

export function QuiAttend({ voitAgent }: { voitAgent: boolean }) {
  const lu = useQuiAttend(voitAgent);
  const ignored = useIgnoredSenders();
  const { data: wa } = useAppState((s: AppState) => lireWhatsAppAttente(s["whatsappAttente"]));
  const [now, setNow] = useState(() => Date.now());
  const [tout, setTout] = useState(false);
  // Filtre par plateforme (Marc, 22/12/2026), gardé d'une visite à l'autre.
  const [canal, setCanal] = useState<Canal | "tous">(() => {
    const v = localStorage.getItem("ttp:quiAttend:canal");
    return v === "mail" || v === "dm" || v === "whatsapp" ? v : "tous";
  });
  const choisir = (c: Canal | "tous") => {
    setCanal(c);
    setTout(false);
    localStorage.setItem("ttp:quiAttend:canal", c);
  };
  // Le compteur avance tout seul (une fois par minute).
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const liste = useMemo(() => {
    if (!lu) return null;
    return quiAttend({
      now,
      mails: lu.mails,
      ignore: (e) => isIgnoredSender(e, ignored),
      marqueDe: (e) => lu.marques[e] ?? null,
      reponsesPretes: new Set(lu.pretes),
      dms: lu.dms,
      // Liste de l'iMac vieille de plus de 2 h (iMac éteint) : pas montrée, elle serait fausse.
      whatsapp: wa?.maj && now - Date.parse(wa.maj) < 2 * 3600_000 ? wa.discussions : [],
      propositions: lu.props,
    });
  }, [lu, ignored, wa, now]);

  if (!liste || liste.length === 0) return null;
  const compte = (c: Canal) => liste.filter((a) => a.canal === c).length;
  const canaux = ORDRE.filter((c) => compte(c) > 0);
  // Plateforme choisie sans plus personne en attente : retour à « Tous ».
  const actif = canal !== "tous" && canaux.includes(canal) ? canal : "tous";
  const filtree = actif === "tous" ? liste : liste.filter((a) => a.canal === actif);
  const montres = tout ? filtree : filtree.slice(0, MONTRES);
  const reste = filtree.length - montres.length;

  return (
    <section className="mb-6 overflow-hidden rounded-[20px] border border-border bg-surface shadow-card" aria-label="Qui attend une réponse ?">
      <div className="flex items-baseline justify-between gap-3 px-4 py-3 sm:px-5">
        <h2 className="text-[17px] font-medium leading-tight text-foreground">Qui attend une réponse ?</h2>
        <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{filtree.length}</span>
      </div>
      {canaux.length > 1 && (
        <div role="group" aria-label="Filtrer par plateforme" className="-mt-1 flex gap-1.5 overflow-x-auto px-4 pb-3 [scrollbar-width:none] sm:px-5">
          {(["tous", ...canaux] as const).map((c) => {
            const on = actif === c;
            const Icone = c === "tous" ? null : ICONE[c];
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => choisir(c)}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors max-sm:h-9",
                  on ? "border-foreground bg-foreground text-background" : "border-border bg-surface text-muted-foreground hover:text-foreground",
                )}
              >
                {Icone && <Icone className={cn("shrink-0", c === "mail" ? "h-3.5 w-3.5" : "h-4 w-4")} />}
                {c === "tous" ? "Tous" : CANAL[c]}
                <span className={cn("tabular-nums", on ? "text-background/70" : "text-faint")}>{c === "tous" ? liste.length : compte(c)}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="divide-y divide-border border-t border-border">
        {montres.map((a) => {
          const Icone = ICONE[a.canal];
          const ton = tonAttente(a.depuis, now);
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => ouvrir(a)}
              disabled={!a.ouvrir}
              className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 disabled:cursor-default disabled:hover:bg-transparent"
            >
              <span role="img" aria-label={CANAL[a.canal]} className="grid h-6 w-6 shrink-0 place-items-center">
                <Icone className={cn("shrink-0", a.canal === "mail" ? "h-[18px] w-[18px] text-muted-foreground" : "h-6 w-6")} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-medium text-foreground">
                  {a.qui}
                </span>
                <span className="block truncate text-[13px] text-muted-foreground">
                  {[CANAL[a.canal], a.sujet, a.prete ? "Réponse prête" : ""].filter(Boolean).slice(0, 3).join(" · ")}
                </span>
              </span>
              <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[13px] font-medium tabular-nums", TONE_SOFT[ton])}>{dureeAttente(a.depuis, now)}</span>
              {a.ouvrir && <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />}
            </button>
          );
        })}
      </div>
      {filtree.length > MONTRES && (
        <button
          type="button"
          onClick={() => setTout((v) => !v)}
          aria-expanded={tout}
          className="flex w-full items-center gap-2 border-t border-border px-4 py-2.5 text-left text-[13px] text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground sm:px-5"
        >
          <ChevronRight className={cn("h-4 w-4 transition-transform", tout ? "-rotate-90" : "rotate-90")} />
          {tout ? "Réduire" : `Voir ${reste > 1 ? `les ${reste} autres` : "l'autre"}`}
        </button>
      )}
    </section>
  );
}
