/**
 * « Envois du jour » (accueil, fondateurs ; nouveauté du 18 décembre 2026) : chaque mail validé
 * aujourd'hui, avec son vrai état vérifié dans Gmail (« Parti à 12 h 03 ») ou, en rouge,
 * « Validé, pas encore parti ». Logique : src/lib/envoisDuJour.ts.
 */
import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "@/components/icons";
import { supabase } from "@/lib/supabase";
import { useLiveKey } from "@/lib/useLive";
import { getCache, setCache } from "@/lib/viewCache";
import { TONE_SOFT } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import {
  BOITES_VERIFIABLES,
  debutDuJourParis,
  envoisDuJour,
  heure,
  retrouveDansFil,
  type ActionValidee,
  type Envoi,
  type EnvoiNote,
  type LigneFile,
} from "@/lib/envoisDuJour";

const MONTRES = 6;

type Lu = { actions: ActionValidee[]; file: LigneFile[]; notes: EnvoiNote[] };

function useEnvois(): Lu | null {
  const live = useLiveKey();
  const [lu, setLu] = useState<Lu | null>(() => getCache<Lu>("aujourdhui:envois"));
  useEffect(() => {
    let alive = true;
    const debut = debutDuJourParis(new Date());
    Promise.all([
      supabase
        .schema("agent")
        .from("actions")
        .select("id, statut, valide_le, traite_le, cible, contexte, outil")
        .eq("type", "brouillon_mail")
        .in("statut", ["valide", "envoye", "modifie_envoye"])
        .gte("valide_le", debut)
        .order("valide_le", { ascending: false })
        .limit(100)
        .then((r) => (r.data as ActionValidee[] | null) ?? []),
      supabase
        .from("envoi_file")
        .select("id, statut, boite, destinataires, objet, prevu_a, envoye_at, erreur")
        .or(`prevu_a.gte.${debut},envoye_at.gte.${debut}`)
        .limit(200)
        .then((r) => (r.data as LigneFile[] | null) ?? []),
      supabase
        .from("email_activity")
        .select("created_at, box, contact_email, gmail_message_id, thread_id, subject, source")
        .eq("direction", "out")
        .in("source", ["claude", "claude-file"])
        .gte("created_at", debut)
        .limit(500)
        .then((r) => (r.data as EnvoiNote[] | null) ?? []),
    ])
      .then(([actions, file, notes]) => {
        if (!alive) return;
        const next = { actions, file, notes };
        setLu(next);
        setCache("aujourdhui:envois", next);
      })
      .catch(() => {
        /* lecture impossible : la dernière copie reste */
      });
    return () => {
      alive = false;
    };
  }, [live]);
  return lu;
}

/** Vérification Gmail par message : heure retrouvée, « absent », ou en cours. */
type Verif = { ts: number } | "absent" | "erreur";
const verifiees = new Map<string, Verif>();

function useVerifGmail(envois: Envoi[]): Map<string, Verif> {
  const [, tick] = useState(0);
  const a = useMemo(() => envois.filter((e) => e.etat === "parti" && e.gmail && BOITES_VERIFIABLES.includes(e.box)), [envois]);
  useEffect(() => {
    let alive = true;
    (async () => {
      for (const e of a) {
        const g = e.gmail!;
        if (verifiees.has(g.message)) continue;
        try {
          const { data, error } = await supabase.functions.invoke("gmail-thread", { body: { threadId: g.thread, box: e.box } });
          const msgs = ((data as { messages?: { id?: string; ts?: number; draft?: boolean }[] } | null)?.messages ?? []) as { id?: string; ts?: number; draft?: boolean }[];
          if (error || !msgs.length) verifiees.set(g.message, error ? "erreur" : "absent");
          else {
            const ts = retrouveDansFil(msgs, g.message);
            verifiees.set(g.message, ts == null ? "absent" : { ts });
          }
        } catch {
          verifiees.set(g.message, "erreur");
        }
        if (alive) tick((n) => n + 1);
      }
    })();
    return () => {
      alive = false;
    };
  }, [a]);
  return verifiees;
}

function etatDe(e: Envoi, v: Verif | undefined): { texte: string; ton: "ok" | "wait" | "late" | null } {
  if (e.etat === "pas_parti") return { texte: "Validé, pas encore parti", ton: "late" };
  if (e.etat === "echec") return { texte: "Échec de l'envoi", ton: "late" };
  if (e.etat === "programme") return { texte: `Part à ${heure(e.at)}`, ton: "wait" };
  if (!BOITES_VERIFIABLES.includes(e.box) || !e.gmail) return { texte: `Noté parti à ${heure(e.at)}`, ton: null };
  if (!v) return { texte: "Vérification…", ton: null };
  if (v === "erreur") return { texte: `Noté parti à ${heure(e.at)}`, ton: null };
  if (v === "absent") return { texte: "Pas trouvé dans Gmail", ton: "late" };
  return { texte: `Parti à ${heure(v.ts || e.at)}`, ton: "ok" };
}

export function EnvoisDuJour() {
  const lu = useEnvois();
  const [tout, setTout] = useState(false);
  const [now] = useState(() => Date.now());
  const envois = useMemo(() => (lu ? envoisDuJour({ ...lu, now }) : []), [lu, now]);
  const verifs = useVerifGmail(envois);
  if (!envois.length) return null;

  const lignes = envois.map((e) => ({ e, etat: etatDe(e, e.gmail ? verifs.get(e.gmail.message) : undefined) }));
  const partis = lignes.filter((l) => l.etat.ton === "ok").length;
  const montres = tout ? lignes : lignes.slice(0, MONTRES);
  const reste = lignes.length - montres.length;

  return (
    <section className="mb-6 overflow-hidden rounded-[14px] border border-border bg-surface shadow-card" aria-label="Envois du jour">
      <div className="flex items-baseline justify-between gap-3 px-4 py-3 sm:px-5">
        <h2 className="text-[17px] font-medium leading-tight text-foreground">Envois du jour</h2>
        <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
          {partis}/{lignes.length} partis
        </span>
      </div>
      <div className="divide-y divide-border border-t border-border">
        {montres.map(({ e, etat }) => (
          <div key={e.id} className="flex items-center gap-3 px-4 py-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] font-medium text-foreground">{e.a || "Destinataire inconnu"}</span>
              <span className="block truncate text-[13px] text-muted-foreground">{[e.objet, e.box].filter(Boolean).join(" · ")}</span>
            </span>
            {/* Dans une petite bulle (Marc, 22/12). */}
            <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium tabular-nums", etat.ton ? TONE_SOFT[etat.ton] : "bg-field text-muted-foreground")}>{etat.texte}</span>
          </div>
        ))}
      </div>
      {lignes.length > MONTRES && (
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
