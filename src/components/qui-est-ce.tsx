import { useEffect, useState } from "react";
import { parlerAlfred } from "@/components/parler-alfred";
import { useAssistant } from "@/lib/useAssistant";
import { toast } from "@/components/ui/toast";
import { useAppStateKey } from "@/lib/appState";
import { fmtDay } from "@/lib/dates";
import { supabase } from "@/lib/supabase";
import { CLE_QUI_EST_CE, cleMarque, dejaAvecTtp, lireQuiEstCe, type CollabMarque } from "../../supabase/functions/_shared/quiEstCe.ts";

/*
 * « Qui est-ce ? » (nouveauté du 18 décembre 2026) : en haut de la fiche marque et du détail d'un
 * contact (dont les demandes du site). Ce que fait l'entreprise, sa taille, sa création, et si elle
 * a déjà travaillé avec TTP. Rempli par Alfred (outil noter_qui_est_ce) ; « Avec TTP » se calcule
 * ici d'après les collabs. Vide : un bouton demande la fiche à Alfred.
 */

const LIGNE = "text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]";

export function QuiEstCe({ marque, className = "", fond = "bg-surface" }: { marque: string; className?: string; fond?: string }) {
  const { data: fiches } = useAppStateKey(CLE_QUI_EST_CE, lireQuiEstCe);
  const lui = useAssistant();
  const [collabs, setCollabs] = useState<CollabMarque[] | null>(null);
  const [demande, setDemande] = useState(false);
  const fiche = fiches?.[cleMarque(marque)] ?? null;

  useEffect(() => {
    let vivant = true;
    const nom = marque.trim();
    if (!nom) return;
    supabase
      .from("collabs")
      .select("brand,status,step,created_at")
      .ilike("brand", nom.replace(/[%_]/g, ""))
      .then(({ data }) => {
        if (vivant) setCollabs((data as CollabMarque[] | null) ?? []);
      });
    return () => {
      vivant = false;
    };
  }, [marque]);

  if (!marque.trim()) return null;
  const avec = collabs ? dejaAvecTtp(collabs, marque) : null;
  const ttp = !avec
    ? null
    : avec.nombre
      ? `Avec TTP : ${avec.nombre} collab${avec.nombre > 1 ? "s" : ""}${avec.derniere ? ` · dernière le ${fmtDay(avec.derniere)}` : ""}`
      : "Jamais travaillé avec TTP";

  const question = `Qui est-ce : ${marque}. Fouille le registre et son site, puis note-le avec noter_qui_est_ce.`;
  const demander = async () => {
    if (demande) return;
    // Un autre assistant qu'Alfred reçoit la question chez lui, sur Telegram.
    if (lui.alfred === false) return parlerAlfred(question);
    setDemande(true);
    const { error } = await supabase
      .schema("agent")
      .from("demandes")
      .insert({ texte: question, contexte: "qui-est-ce", lien: null });
    if (error) {
      setDemande(false);
      return toast("Demande non envoyée, réessaie");
    }
    toast(`Demandé à ${lui.nom} ✓`);
  };

  if (!fiche) {
    return (
      <section aria-label="Qui est-ce ?" className={`flex flex-wrap items-center justify-between gap-3 rounded-[20px] ${fond} px-4 py-3 ${className}`}>
        <div className="min-w-[170px] flex-1">
          <p className="text-[13px] font-semibold text-foreground">Qui est-ce ?</p>
          {ttp && <p className={LIGNE}>{ttp}</p>}
        </div>
        <button
          type="button"
          onClick={demander}
          disabled={demande}
          className="h-9 shrink-0 rounded-full bg-field px-4 text-[13px] font-semibold text-foreground transition-colors hover:bg-rowhover disabled:opacity-60"
        >
          {demande ? "Demandé" : `Demander à ${lui.nom}`}
        </button>
      </section>
    );
  }

  const taille = [fiche.taille, fiche.categorie].filter(Boolean).join(" · ");
  const origine = [fiche.creee ? `Créée en ${fiche.creee}` : null, fiche.ville].filter(Boolean).join(" · ");
  return (
    <section aria-label="Qui est-ce ?" className={`rounded-[20px] ${fond} px-4 py-3 ${className}`}>
      <p className="text-[13px] font-semibold text-foreground">Qui est-ce ?</p>
      <p className="mt-1 text-[14px] leading-snug text-foreground [overflow-wrap:anywhere]">{fiche.activite}</p>
      {fiche.fermee && <p className="mt-1 text-[13px] font-semibold text-wait">Société fermée au registre</p>}
      {taille && <p className={`mt-1 ${LIGNE}`}>{taille}</p>}
      {origine && <p className={LIGNE}>{origine}</p>}
      {ttp && <p className={`mt-1 font-medium ${LIGNE}`}>{ttp}</p>}
      <p className="mt-1.5 text-[12px] text-faint">
        Rempli par {fiche.par || "Alfred"}
        {fiche.maj ? ` · ${fmtDay(fiche.maj)}` : ""}
      </p>
    </section>
  );
}
