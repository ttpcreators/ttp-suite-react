import { lazy, Suspense, useRef, useState } from "react";
import { Copy, Send, type LucideIcon } from "@/components/icons";
import type { MailPrefill } from "@/components/mail-tools";
import { CarteAction, ListeActions } from "@/components/ui/carte-action";
import { Spin } from "@/components/ui/loader";
import { TitreFeuille } from "@/components/ui/titre-feuille";
import { toast } from "@/components/ui/toast";
import { lazyImport } from "@/lib/appUpdate";
import { avecLien, ligneLien, type Envoi } from "@/lib/envois";
import { copierLienEnvoi, envoisPrets, preparerEnvoi, type NouvelEnvoi } from "@/lib/envoisDb";
import type { OutAttachment } from "@/lib/mailSend";

const NewMailDialog = lazy(lazyImport(() => import("@/components/mail-tools").then((m) => ({ default: m.NewMailDialog }))));

export type ChoixEnvoi = {
  key: string; label: string; icon: LucideIcon; doc: NouvelEnvoi;
  pdf: () => Promise<OutAttachment | null>;
  /** `langue` : celle de la page que le lien ouvre. */
  mail: () => Promise<Pick<MailPrefill, "to" | "subject" | "body" | "box" | "toNote"> & { langue?: "fr" | "en" }>;
};
type Pret = { envoi: Envoi | null; piece: OutAttachment | null; mail: MailPrefill };

/** « Envoyer » un document fait dans l'app : à qui, puis par mail (PDF joint) ou par un lien à copier. */
export function EnvoyerDocument({ titre, choix, onClose }: { titre: string; choix: ChoixEnvoi[]; onClose: () => void }) {
  const [pret, setPret] = useState<Pret | "attente" | null>(null);
  const [ecrit, setEcrit] = useState(0);
  const vif = useRef(true);
  const fermer = () => {
    vif.current = false;
    onClose();
  };
  const preparer = async (c: ChoixEnvoi) => {
    setPret("attente");
    try {
      void envoisPrets(); // la réponse arrive pendant que le PDF se fabrique
      const [piece, { langue = "fr", ...mail }] = await Promise.all([c.pdf(), c.mail()]);
      const envoi = await preparerEnvoi({ ...c.doc, langue, destinataire: mail.to || null }, piece);
      if (!vif.current) return;
      const rev = Date.now();
      setPret({ envoi, piece, mail: { ...mail, key: `${c.doc.type}:${c.doc.objet_id}:${c.key}`, rev, body: envoi ? avecLien(mail.body ?? "", ligneLien(envoi)) : mail.body, attachments: piece ? [piece] : [] } });
    } catch {
      if (!vif.current) return;
      toast("Document non préparé, réessaie");
      fermer();
    }
  };
  if (ecrit && pret && pret !== "attente")
    return (
      <Suspense fallback={null}>
        <NewMailDialog open floating expandKey={ecrit} defaultBox="partnerships" prefill={pret.mail} onClose={fermer} />
      </Suspense>
    );
  return (
    <CarteAction onClose={fermer} label={titre} vue={pret === "attente" ? "attente" : pret ? "pret" : ""}>
      {pret === "attente" ? (
        <>
          <TitreFeuille>{titre}</TitreFeuille>
          <p role="status" className="mt-4 flex items-center gap-2.5 pb-2 text-[16px] text-muted-foreground"><Spin size={18} /> Préparation du document…</p>
        </>
      ) : (
        <ListeActions
          title={titre}
          onClose={fermer}
          actions={!pret ? choix.map((c) => ({ key: c.key, label: c.label, icon: c.icon, onClick: () => void preparer(c) })) : [
            { key: "mail", label: "Écrire le mail", icon: Send, onClick: () => setEcrit(Date.now()) },
            ...(pret.envoi ? [{ key: "lien", label: "Copier le lien", icon: Copy, onClick: () => void copierLienEnvoi(pret.envoi!).then((ok) => { toast(ok ? "Lien copié ✓" : "Copie impossible, réessaie"); if (ok) fermer(); }) }] : []),
          ]}
        />
      )}
    </CarteAction>
  );
}
