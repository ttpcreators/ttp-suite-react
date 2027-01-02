import { useEffect, useMemo, useState } from "react";
import { toast } from "@/components/ui/toast";
import { EMPTY, fmtDay } from "@/lib/dates";
import { useMailsMarque } from "@/lib/ficheMarqueDb";
import { citeMarque, filDossier, motifMarque, NOM_GENRE, type ActionFil, type ContactFil, type DocumentFil, type EtapeFil, type EvenementFil, type JournalFil, type TacheFil } from "@/lib/filDossier";
import { DOUBLONS_DU_FIL } from "@/lib/journalAlfred";
import { requestIntent } from "@/lib/openIntent";
import { supabase } from "@/lib/supabase";
import { nextKind, parseTouches, touchId } from "@/lib/touches";
import { updateTouches } from "@/lib/touchesDb";
import { useLiveKey } from "@/lib/useLive";
import { LoadingRows } from "@/components/ui/loading";

/*
 * Le fil d'un dossier (nouveauté 3 de Marc, 18 décembre 2026) : sur une collab ou une fiche
 * marque, une seule frise, la plus récente en haut : mails, WhatsApp, appels, tâches, contenus
 * reçus, étapes et ce qu'Alfred a fait. Règles : lib/filDossier.ts. « Noter un appel » l'ajoute
 * au journal du contact : Marc et Gianni le voient tous les deux.
 */

const COURT = 8;
type Contact = ContactFil & { email?: string | null; last_contacted?: string | null };
type Donnees = { contacts: Contact[]; taches: TacheFil[]; documents: DocumentFil[]; etapes: EtapeFil[]; actions: ActionFil[]; journal: JournalFil[] };

const sansJoker = (s: string) => s.replace(/[%_,()]/g, "").trim();
const lignes = <T,>(r: { data: unknown; error: unknown }): T[] => (!r.error && Array.isArray(r.data) ? (r.data as T[]) : []);

async function charger(marque: string, collabId?: string): Promise<Donnees> {
  const nom = sansJoker(marque);
  // La base cherche la marque : les 300 dernières lignes de tout le journal ne couvraient que quatre jours.
  const motif = JSON.stringify(motifMarque(marque) ?? `%${nom}%`);
  const ids = collabId ? [collabId] : lignes<{ id: string }>(await supabase.from("collabs").select("id").ilike("brand", nom)).map((c) => c.id);
  const parCollab = ids.length > 0;
  const [contacts, tachesCollab, tachesTexte, documents, etapes, actions, journal] = await Promise.all([
    supabase.from("contacts").select("id,person,email,touches,last_contacted").ilike("brand", nom),
    parCollab ? supabase.from("todos").select("id,text,descr,due,status,done,created_at,done_at").in("collab_id", ids) : Promise.resolve({ data: [], error: null }),
    supabase.from("todos").select("id,text,descr,due,status,done,created_at,done_at").ilike("text", `%${nom}%`).limit(100),
    parCollab ? supabase.from("documents").select("id,name,path,created_at,creator").in("collab_id", ids) : Promise.resolve({ data: [], error: null }),
    parCollab ? supabase.from("collab_steps").select("id,collab_id,step,reached_at").in("collab_id", ids) : Promise.resolve({ data: [], error: null }),
    supabase.schema("agent").from("actions").select("id,type,cible,contexte,statut,cree_le,traite_le").or(`cible.ilike.${motif},contexte.ilike.${motif}`).order("cree_le", { ascending: false }).limit(300),
    supabase.schema("agent").from("journal").select("id,action,detail,cree_le").or(`action.ilike.${motif},detail.ilike.${motif}`).not("action", "in", `(${DOUBLONS_DU_FIL.map((x) => JSON.stringify(x)).join(",")})`).order("cree_le", { ascending: false }).limit(300),
  ]);
  const taches = new Map<string, TacheFil>();
  for (const t of lignes<TacheFil>(tachesCollab)) taches.set(t.id, t);
  // Une tâche hors collab compte si elle cite la marque (« Contacter Nova pour Léa »).
  for (const t of lignes<TacheFil>(tachesTexte)) if (citeMarque(t.text, marque)) taches.set(t.id, t);
  return {
    contacts: lignes<Contact>(contacts),
    taches: [...taches.values()],
    documents: lignes<DocumentFil>(documents),
    etapes: lignes<EtapeFil>(etapes),
    actions: lignes<ActionFil>(actions),
    journal: lignes<JournalFil>(journal),
  };
}

export function FilDossier({ marque, collabId, titre = "Le fil du dossier" }: { marque: string; collabId?: string; titre?: string }) {
  const [d, setD] = useState<Donnees | null>(null);
  const [tout, setTout] = useState(false);
  const [appel, setAppel] = useState<{ contact: string; note: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [relire, setRelire] = useState(0);
  const live = useLiveKey();

  useEffect(() => {
    let vivant = true;
    if (!marque.trim()) return;
    charger(marque, collabId).then(
      (x) => vivant && setD(x),
      () => vivant && setD({ contacts: [], taches: [], documents: [], etapes: [], actions: [], journal: [] }),
    );
    return () => {
      vivant = false;
    };
  }, [marque, collabId, live, relire]);

  const emails = useMemo(() => (d?.contacts ?? []).map((c) => c.email ?? "").filter(Boolean), [d]);
  const mails = useMailsMarque(emails);
  const fil = useMemo(() => (d ? filDossier({ marque, mails: mails ?? [], ...d }) : null), [d, mails, marque]);

  if (!marque.trim()) return null;
  const contacts = d?.contacts ?? [];

  const noter = async () => {
    if (!appel || envoi) return;
    const c = contacts.find((x) => x.id === appel.contact);
    if (!c) return;
    setEnvoi(true);
    const kind = nextKind(parseTouches(c.touches), c.last_contacted ?? null);
    const r = await updateTouches(c.id, { add: { id: touchId(), date: new Date().toISOString(), canal: "tel", kind, note: appel.note.trim() || undefined } });
    setEnvoi(false);
    if (!r) return toast("Appel non noté, réessaie");
    setAppel(null);
    setRelire((x) => x + 1);
    toast("Appel noté ✓");
  };

  const ouvrir = (e: EvenementFil) => {
    if (!e.mail) return;
    requestIntent("mail:open", JSON.stringify({ thread: e.mail.threadId, box: e.mail.box }));
    window.dispatchEvent(new CustomEvent("ttp-navigate", { detail: "mails" }));
  };

  const vus = fil ? (tout ? fil : fil.slice(0, COURT)) : [];
  return (
    <section aria-label={titre} aria-busy={!fil} className="rounded-[24px] bg-surface p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[15px] font-semibold text-foreground">
          {titre}
          {fil && fil.length > 0 && <span className="ml-1.5 font-normal text-muted-foreground">{fil.length}</span>}
        </p>
        {contacts.length > 0 && !appel && (
          <button
            type="button"
            onClick={() => setAppel({ contact: contacts[0].id, note: "" })}
            className="h-9 shrink-0 rounded-full bg-field px-4 text-[13px] font-semibold text-foreground transition-colors hover:bg-rowhover"
          >
            Noter un appel
          </button>
        )}
      </div>

      {appel && (
        <div className="mt-3 flex flex-col gap-2 rounded-[20px] bg-panel p-3">
          {contacts.length > 1 && (
            <select
              value={appel.contact}
              onChange={(e) => setAppel({ ...appel, contact: e.target.value })}
              aria-label="Avec qui"
              className="h-10 rounded-[16px] bg-field px-3 text-[14px] text-foreground"
            >
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.person || c.email || marque}
                </option>
              ))}
            </select>
          )}
          <textarea
            value={appel.note}
            onChange={(e) => setAppel({ ...appel, note: e.target.value })}
            rows={2}
            maxLength={300}
            placeholder="Ce qui s'est dit"
            className="resize-none rounded-[16px] bg-field px-3 py-2 text-[14px] text-foreground placeholder:text-faint"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAppel(null)} className="h-9 rounded-full px-4 text-[13px] font-semibold text-muted-foreground hover:bg-rowhover">
              Annuler
            </button>
            <button type="button" onClick={noter} disabled={envoi} className="h-9 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground disabled:opacity-60">
              Noter
            </button>
          </div>
        </div>
      )}

      {!fil ? (
        <LoadingRows bare rows={3} label="Chargement du fil" className="mt-2" />
      ) : fil.length === 0 ? (
        <p className="mt-2 text-[13px] text-muted-foreground">Rien pour l'instant.</p>
      ) : (
        <ol className="mt-2 divide-y divide-border">
          {vus.map((e) => {
            const contenu = (
              <>
                <span className="w-16 shrink-0 pt-0.5 text-[12px] font-medium text-muted-foreground">{NOM_GENRE[e.genre]}</span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-[14px] font-medium text-foreground">{e.titre}</span>
                  {e.detail && <span className="block truncate text-[12px] text-muted-foreground">{e.detail}</span>}
                </span>
                <span className="shrink-0 pt-0.5 text-[12px] tabular-nums text-muted-foreground">{fmtDay(new Date(e.ts).toISOString()) || EMPTY}</span>
              </>
            );
            return (
              <li key={e.id}>
                {e.mail ? (
                  <button type="button" onClick={() => ouvrir(e)} className="-mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-[16px] px-2 py-2.5 text-left transition-colors hover:bg-rowhover">
                    {contenu}
                  </button>
                ) : (
                  <div className="flex items-start gap-3 py-2.5">{contenu}</div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {fil && fil.length > COURT && (
        <button type="button" onClick={() => setTout(!tout)} className="mt-1 h-9 text-[13px] font-semibold text-primary">
          {tout ? "Moins" : `Tout voir (${fil.length})`}
        </button>
      )}
      {mails === null && <p className="mt-1 text-[12px] text-faint">Mails illisibles pour l'instant.</p>}
    </section>
  );
}
