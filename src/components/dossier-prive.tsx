/**
 * Fiche créateur, pour Marc et Gianni seulement : le dossier d'analyse (façon de parler, formats,
 * tournage, conseils). Le créateur ne le voit jamais. La base ne le donne qu'aux fondateurs ; la fiche
 * ne monte ce bloc que pour eux. Rien de lisible : rien ne s'affiche.
 */
import { useEffect, useState } from "react";
import { Accordeon } from "@/components/ui/accordeon";
import { TextAreaField } from "@/components/ui/form";
import { HelpTip } from "@/components/ui/help-tip";
import { toast } from "@/components/ui/toast";
import { fmtDay, todayISO } from "@/lib/dates";
import { ecrireDossierPrive, lireDossierPrive, type LigneDossier } from "@/lib/dossierPriveDb";
import { useLiveKey } from "@/lib/useLive";
import { PARTIES, type ClePartie } from "../../supabase/functions/_shared/dossierPrive.ts";

const BTN = "inline-flex min-h-11 items-center rounded-full bg-field px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover disabled:opacity-50 sm:min-h-9";

export function DossierPriveFiche({ creatorId }: { creatorId: string }) {
  const [l, setL] = useState<LigneDossier | null>(null);
  const [edite, setEdite] = useState<{ cle: ClePartie; texte: string } | null>(null);
  const [occupe, setOccupe] = useState(false);
  const live = useLiveKey();
  useEffect(() => {
    if (edite) return; // un texte en cours n'est jamais remplacé
    let vivant = true;
    void lireDossierPrive(creatorId).then((r) => { if (vivant) setL(r); });
    return () => { vivant = false; };
  }, [creatorId, live, edite]);
  if (!l) return null;
  const enregistrer = async () => {
    if (!edite || occupe) return;
    setOccupe(true);
    const dossier = { ...l.dossier, parties: { ...l.dossier.parties, [edite.cle]: edite.texte }, le: todayISO() };
    const version = await ecrireDossierPrive(creatorId, l.version, dossier);
    setOccupe(false);
    if (version === null) return toast("Non enregistré : copie ton texte, puis rouvre la fiche");
    setL({ dossier, version });
    setEdite(null);
    toast("Enregistré ✓");
  };
  return (
    <section aria-label="Dossier privé" className="flex flex-col gap-3">
      <div className="flex min-h-9 items-center gap-1.5">
        <h2 className="text-[17px] font-medium leading-tight text-foreground">Dossier privé</h2>
        <HelpTip title="Dossier privé"><p>Seuls Marc et Gianni le voient. Le créateur n'y a jamais accès.</p></HelpTip>
        {l.dossier.le && <span className="ml-auto text-[13px] text-muted-foreground">{fmtDay(l.dossier.le)}</span>}
      </div>
      <Accordeon lignes={PARTIES.map(([cle, titre]) => ({
        cle, titre,
        contenu: edite?.cle === cle ? (
          <div className="flex flex-col gap-2">
            <TextAreaField label={titre} rows={8} value={edite.texte} onChange={(texte) => setEdite({ cle, texte })} />
            <div className="flex gap-2">
              <button type="button" disabled={occupe} onClick={() => void enregistrer()} className={`${BTN} bg-primary text-primary-foreground hover:bg-primary hover:opacity-90`}>Enregistrer</button>
              <button type="button" onClick={() => setEdite(null)} className={BTN}>Annuler</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-2">
            <p className="whitespace-pre-line text-[14px] leading-relaxed text-foreground [overflow-wrap:anywhere]">{l.dossier.parties[cle] || "Aucun"}</p>
            <button type="button" disabled={!!edite} onClick={() => setEdite({ cle, texte: l.dossier.parties[cle] })} className={BTN}>Modifier</button>
          </div>
        ),
      }))} />
      {l.dossier.sources.length > 0 && (
        <Accordeon lignes={[{
          cle: "preuves", titre: "Les vidéos regardées", droite: String(l.dossier.sources.length),
          contenu: <ul className="flex flex-col gap-2">{l.dossier.sources.map((s) => <li key={s.lien}><a href={s.lien} target="_blank" rel="noopener noreferrer" className="text-[14px] font-medium text-primary [overflow-wrap:anywhere]">{s.quoi || s.lien}</a></li>)}</ul>,
        }]} />
      )}
    </section>
  );
}
