// Fil de commentaires d'une fiche (marque du Pipeline, collab) ou du point du lundi, avec les
// mentions @Marc et @Gianni (idées 15 et 16 du 13/12/2026). Règles : supabase/functions/_shared/
// commentaires.ts. Écriture par fusion dans la clé `commentaires` du blob agence, une entrée par
// commentaire : Marc et Gianni qui écrivent en même temps ne s'écrasent pas. Une mention crée une
// tâche « Gianni : répondre à … » dans la To-do (dbInsert prévient l'équipe : push sur son
// téléphone) ; sa cloche la montre 7 jours (src/lib/useNotifications.ts).
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { mergeAppStateKey, useAppState } from "@/lib/appState";
import { myDisplayName } from "@/lib/team";
import { dbInsert } from "@/lib/db";
import { fmtDayTime } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { HelpTip } from "@/components/ui/help-tip";
import { TextAreaField } from "@/components/ui/form";
import { Trash2 } from "@/components/icons";
import {
  aPrevenir, commentaireDe, filDe, morceaux, tacheMention, type Commentaire, type CommentaireId,
} from "../../supabase/functions/_shared/commentaires.ts";
import { porteurDeNom, porteurLabel } from "../../supabase/functions/_shared/dealsEquipe.ts";
import { TexteRepliable } from "@/components/ui/texte-repliable";

const EQUIPE = [{ name: "Marc" }, { name: "Gianni" }] as const;
const maintenantIso = () => new Date().toISOString();
const ordre = () => Math.floor(Date.now() / 1000);
const nouvelId = () => crypto.randomUUID();
const parDate = (a: CommentaireId, b: CommentaireId) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id);

export function FilCommentaires({
  cible,
  titre,
  label = "Commentaires",
  vide = "Aucun commentaire.",
  className,
}: {
  /** « prospect:<id> », « collab:<id> » ou « lundi:<AAAA-MM-JJ> » (_shared/commentaires.ts). */
  cible: string;
  /** Ce que la tâche et la cloche diront de l'endroit : la marque, « Marque × Créateur »… */
  titre: string;
  label?: string;
  vide?: string;
  className?: string;
}) {
  const { data: raw } = useAppState((s) => s.commentaires);
  // Écritures de ce poste, montrées tout de suite (le blob relu les reprend au tick suivant).
  const [ajoutes, setAjoutes] = useState<Record<string, Commentaire>>({});
  const [retires, setRetires] = useState<ReadonlySet<string>>(() => new Set());
  const [moi, setMoi] = useState<{ uid: string; nom: string } | null>(null);
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    let vivant = true;
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const uid = data.session?.user.id ?? "";
      const nom = await myDisplayName().catch(() => "");
      if (vivant && uid) setMoi({ uid, nom });
    })();
    return () => {
      vivant = false;
    };
  }, []);

  const fil = useMemo(() => {
    const base = filDe(raw, cible);
    const vus = new Set(base.map((c) => c.id));
    const plus: CommentaireId[] = Object.entries(ajoutes)
      .filter(([id, c]) => c.cible === cible && !vus.has(id))
      .map(([id, c]) => ({ id, ...c }));
    return [...base, ...plus].filter((c) => !retires.has(c.id)).sort(parDate);
  }, [raw, cible, ajoutes, retires]);

  async function envoyer() {
    if (!moi || envoi) return;
    const c = commentaireDe(texte, cible, maintenantIso(), { nom: moi.nom, uid: moi.uid }, titre);
    if (!c) return;
    setEnvoi(true);
    const id = nouvelId();
    if (!(await mergeAppStateKey("commentaires", { [id]: c }))) {
      setEnvoi(false);
      toast("Commentaire non enregistré : réessaie dans un instant.");
      return;
    }
    setAjoutes((m) => ({ ...m, [id]: c }));
    setTexte("");
    // Mentions : une tâche au nom de chaque personne mentionnée (sauf soi).
    const pour = aPrevenir(c, porteurDeNom(moi.nom));
    let faites = 0;
    for (const p of pour) {
      const t = tacheMention(c, p);
      const row = await dbInsert("todos", { text: t.text, descr: t.descr, due: null, priority: "moyenne", source: "agency", done: false, sort_order: ordre() });
      if (row) faites++;
    }
    setEnvoi(false);
    if (!pour.length) toast("Commentaire ajouté ✓");
    else if (faites === pour.length) toast(`Commentaire ajouté, ${pour.map(porteurLabel).join(" et ")} prévenu${pour.length > 1 ? "s" : ""} ✓`);
    else toast("Commentaire ajouté, mais la tâche n'a pas été créée : préviens-le autrement.");
  }

  async function remettre(id: string, c: Commentaire) {
    if (!(await mergeAppStateKey("commentaires", { [id]: c }))) {
      toast("Commentaire non remis : réessaie dans un instant.", { variant: "error" });
      return;
    }
    setAjoutes((m) => ({ ...m, [id]: c }));
    setRetires((s) => new Set([...s].filter((x) => x !== id)));
  }

  async function retirer(c: CommentaireId) {
    const { id, ...sans } = c;
    if (!(await mergeAppStateKey("commentaires", {}, [id]))) {
      toast("Commentaire non supprimé : réessaie dans un instant.", { variant: "error" });
      return;
    }
    setRetires((s) => new Set([...s, id]));
    toast("Commentaire supprimé ✓", { action: { label: "Annuler", onClick: () => void remettre(id, sans) } });
  }

  return (
    <div className={cn("rounded-[22px] border border-border p-4", className)}>
      <div className="flex items-center gap-1.5">
        <span className="text-[13px] font-semibold text-foreground">{label}</span>
        {fil.length > 0 && <span className="text-[11px] font-semibold text-muted-foreground">{fil.length}</span>}
        <HelpTip title="Prévenir quelqu'un">
          Écris @Marc ou @Gianni dans le commentaire : une tâche à son nom arrive dans la To-do, avec une alerte sur son téléphone et dans sa cloche.
        </HelpTip>
      </div>
      {fil.length === 0 ? (
        <p className="mt-1 text-[12px] text-muted-foreground">{vide}</p>
      ) : (
        <ul className="mt-2 flex flex-col gap-2.5">
          {fil.map((c) => (
            <li key={c.id} className="min-w-0">
              <div className="flex items-center gap-2 text-[12px]">
                <span className="font-semibold text-foreground">{c.par}</span>
                <span className="text-muted-foreground">{fmtDayTime(c.at)}</span>
                {moi && c.parUid === moi.uid && (
                  <button
                    type="button"
                    aria-label="Supprimer le commentaire"
                    title="Supprimer"
                    onClick={() => void retirer(c)}
                    className="ml-auto rounded-full p-1 text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <TexteRepliable lignes={5} className="mt-0.5 text-[13px] leading-relaxed text-foreground">
                {morceaux(c.texte).map((m, i) => (m.mention ? <b key={i} className="font-semibold">{m.t}</b> : <span key={i}>{m.t}</span>))}
              </TexteRepliable>
            </li>
          ))}
        </ul>
      )}
      <form
        className="mt-3 flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void envoyer();
        }}
      >
        <TextAreaField
          label="Nouveau commentaire"
          value={texte}
          onChange={setTexte}
          rows={2}
          placeholder="@ pour prévenir Marc ou Gianni"
          mentions={EQUIPE}
          className="min-w-full"
        />
        <button
          type="submit"
          disabled={!texte.trim() || envoi || !moi}
          className="h-11 self-end rounded-full bg-primary px-5 text-[14px] font-semibold text-primary-foreground transition-opacity disabled:opacity-40"
        >
          Envoyer
        </button>
      </form>
    </div>
  );
}
