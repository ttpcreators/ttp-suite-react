import { useEffect, useMemo, useRef, useState } from "react";
import type { AujBrief, AujEvent, AujTodo } from "@/lib/aujourdhui";
import { ecrireWidgets, natif } from "@/lib/natif";
import { notifyCreator } from "@/lib/push";
import { supabase } from "@/lib/supabase";
import { pushFinTache } from "@/lib/todoDemande";
import { writeTodoStatus } from "@/lib/todoStatus";
import { useLiveKey } from "@/lib/useLive";
import { useMailUnread } from "@/lib/useMailUnread";
import { useRelanceInvoices } from "@/lib/useRelanceInvoices";
import { etatAgence, etatCreateur } from "@/lib/widgetsApp";

/**
 * App iPhone seulement : tient les widgets à jour (rien à l'écran). L'état est réécrit quand les
 * données changent ; les tâches cochées dans un widget sont enregistrées au retour dans l'app.
 */

/** Enregistre ce qui a été coché dans un widget, à l'ouverture et à chaque retour dans l'app. */
function useTachesCochees(terminer: (id: string) => Promise<boolean>) {
  const f = useRef(terminer);
  useEffect(() => {
    f.current = terminer;
  });
  useEffect(() => {
    let occupe = false;
    const run = async () => {
      if (occupe || document.visibilityState !== "visible") return;
      occupe = true;
      try {
        const r = await natif((p) => p.tachesFaites());
        const faits: string[] = [];
        for (const id of r?.ids ?? []) if (await f.current(id)) faits.push(id);
        if (faits.length) await natif((p) => p.retirerFaites({ ids: faits }));
      } finally {
        occupe = false;
      }
    };
    void run();
    document.addEventListener("visibilitychange", run);
    return () => document.removeEventListener("visibilitychange", run);
  }, []);
}

type Lu = { todos: AujTodo[]; events: AujEvent[]; briefs: AujBrief[] | null; accords: number | null };

export function WidgetsAgence({ fondateur }: { fondateur: boolean }) {
  const live = useLiveKey();
  const mails = useMailUnread();
  const { invoices } = useRelanceInvoices(fondateur);
  const [lu, setLu] = useState<Lu | null>(null);
  const [tour, setTour] = useState(0);
  useEffect(() => {
    let vivant = true;
    void Promise.all([
      supabase.from("todos").select("*").order("sort_order"),
      supabase.from("events").select("id,day,date,time,title,type,who").or("deleted.is.null,deleted.eq.false").order("sort_order"),
      supabase.from("briefs").select("id,brand,creator,deliverables,due,status"),
      fondateur ? supabase.schema("agent").from("actions").select("id", { count: "exact", head: true }).eq("statut", "a_valider") : null,
    ]).then(([td, ev, br, ac]) => {
      // Lecture ratée : le widget garde ce qu'il montre.
      if (!vivant || td.error || ev.error) return;
      setLu({ todos: (td.data as AujTodo[]) ?? [], events: (ev.data as AujEvent[]) ?? [], briefs: br.error ? null : (br.data as AujBrief[]), accords: ac && !ac.error ? (ac.count ?? 0) : null });
    }).catch(() => {});
    return () => {
      vivant = false;
    };
  }, [live, tour, fondateur]);

  useEffect(() => {
    // Fondateur : on attend les factures, pour ne jamais afficher « Réservé » un instant.
    if (!lu || (fondateur && !invoices)) return;
    void ecrireWidgets(etatAgence({ ...lu, invoices: fondateur ? invoices : null, mails: mails ? mails.reduce((s, b) => s + b.count, 0) : null, now: new Date() }));
  }, [lu, invoices, mails, fondateur]);

  useTachesCochees(async (id) => {
    const { data, error } = await supabase.from("todos").select("*").eq("id", id).maybeSingle<AujTodo>();
    if (error) return false;
    if (!data || data.done) return true; // supprimée ou déjà faite ailleurs
    if (!(await writeTodoStatus(id, "Fait"))) return false;
    const push = pushFinTache(data);
    for (const nom of push?.to ?? []) {
      if (push?.kind === "task-done") notifyCreator("task-done", nom, `« ${data.text} »`, id);
      else notifyCreator("task-closed", nom, `Tâche terminée : « ${data.text} »`, id, data.text);
    }
    setTour((n) => n + 1);
    return true;
  });
  return null;
}

type Createur = Omit<Parameters<typeof etatCreateur>[0], "now">;

export function WidgetsCreateur({ pret, terminer, ...x }: Createur & { pret: boolean; terminer: (id: string) => Promise<boolean> }) {
  const { lang, missions, todos, events, gains, t } = x;
  const etat = useMemo(() => etatCreateur({ lang, missions, todos, events, gains, t, now: new Date() }), [lang, missions, todos, events, gains, t]);
  useEffect(() => {
    if (pret) void ecrireWidgets(etat);
  }, [pret, etat]);
  useTachesCochees(terminer);
  return null;
}
