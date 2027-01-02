/**
 * « Contenus reçus » (fiche d'une collab, nouveauté du 18 décembre 2026) : vidéos, stats et
 * documents déposés par le créateur, chacun avec son état (« Transmis à la marque » ou « Pas
 * encore ») et un bouton « Envoyer à la marque ». Le bouton ouvre le mail déjà rempli : rien ne
 * part sans le clic « Envoyer » du mail. L'état est noté quand le mail est parti (Collabs.tsx).
 * Logique : src/lib/contenusRecus.ts.
 */
import { useEffect, useState } from "react";
import { BarChart3, FileText, Film, Send } from "@/components/icons";
import { HelpTip } from "@/components/ui/help-tip";
import { supabase } from "@/lib/supabase";
import { useAppState, type AppState } from "@/lib/appState";
import { useLiveKey } from "@/lib/useLive";
import { openLater } from "@/lib/openLater";
import { fmtDay } from "@/lib/dates";
import { TONE_PILL } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { CLE_CONTENUS_TRANSMIS, contenusRecus, lireTransmis, type ContenuRecu, type DocDepot } from "@/lib/contenusRecus";
import { lienDepose } from "@/lib/contenusRecusDb";

const ICONE = { video: Film, stats: BarChart3, document: FileText } as const;
const GENRE = { video: "Vidéo", stats: "Stats", document: "Document" } as const;

export function CollabContenus({
  collab,
  etape5At,
  occupe,
  onEnvoyer,
}: {
  collab: { id: string; brand: string; creator: string | null; step: number };
  etape5At: string | null;
  occupe?: boolean;
  onEnvoyer: (docs: DocDepot[]) => void;
}) {
  const live = useLiveKey();
  const [docs, setDocs] = useState<DocDepot[] | null>(null);
  const { data: transmis } = useAppState((s: AppState) => lireTransmis(s[CLE_CONTENUS_TRANSMIS]));
  useEffect(() => {
    if (!collab.creator) return;
    let alive = true;
    void supabase
      .from("documents")
      .select("id, type, name, path, creator, collab_id, created_at")
      .eq("creator", collab.creator)
      .like("path", "creator-uploads/%")
      .order("created_at", { ascending: false })
      .limit(200)
      .then(({ data, error }) => {
        if (alive && !error) setDocs((data as DocDepot[] | null) ?? []);
      });
    return () => {
      alive = false;
    };
  }, [collab.creator, live]);

  const liste = docs ? contenusRecus(docs, collab, transmis ?? {}, etape5At) : [];
  if (!liste.length) return null;
  const ouvrir = (c: ContenuRecu) =>
    void openLater(async () => {
      const lien = await lienDepose(c.doc.path);
      if (lien) return lien;
      const { data, error } = await supabase.storage.from("documents").createSignedUrl(String(c.doc.path ?? ""), 3600);
      return error || !data?.signedUrl ? null : data.signedUrl;
    });

  return (
    <div className="rounded-[20px] bg-surface p-4">
      <div className="mb-3 flex items-center gap-1.5">
        <h3 className="text-[17px] font-semibold text-foreground">Contenus reçus</h3>
        <HelpTip title="Contenus reçus">
          Ce que le créateur a envoyé. « Envoyer à la marque » prépare le mail, tu relis avant l'envoi.
        </HelpTip>
      </div>
      <div className="flex flex-col gap-2">
        {liste.map((c) => {
          const Icone = ICONE[c.genre];
          const fait = !!c.transmis;
          return (
            <div key={c.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-[14px] bg-panel px-3 py-2">
              <Icone className="h-4 w-4 shrink-0 text-muted-foreground" />
              <button type="button" onClick={() => ouvrir(c)} className="min-w-0 flex-1 basis-[160px] text-left">
                <span className="block truncate text-[13.5px] font-medium text-foreground hover:underline">{c.nom}</span>
                <span className="block truncate text-[12px] text-muted-foreground">
                  {[GENRE[c.genre], fmtDay(c.at), c.transmis?.par ? `par ${c.transmis.par}` : ""].filter(Boolean).join(" · ")}
                </span>
              </button>
              <span className="ml-auto flex shrink-0 items-center gap-2">
              <span
                title={fait && !c.transmis?.etape ? `Le ${fmtDay(c.transmis?.at)}` : undefined}
                className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-medium", TONE_PILL[fait ? "ok" : "wait"])}
              >
                {fait ? "Transmis à la marque" : "Pas encore"}
              </span>
              {!fait && (
                <button
                  type="button"
                  disabled={occupe}
                  onClick={() => onEnvoyer([c.doc])}
                  className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 text-[12.5px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Envoyer à la marque
                </button>
              )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
