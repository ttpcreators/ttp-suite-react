import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, Download, FileSignature, Files, FileText, Mail, Paperclip, Share2, UserRound } from "@/components/icons";
import { CarteAction, ListeActions, type LigneAction } from "@/components/ui/carte-action";
import { CreatorPickerField } from "@/components/ui/creator-picker";
import { InlineForm, SelectField, TextField } from "@/components/ui/form";
import { Overlay, useIosPhone } from "@/components/mobile/ios-sheet";
import { toast } from "@/components/ui/toast";
import { accueillirDocuments, demanderDocument, prendreASigner, signable, type Demande, type DocASigner } from "@/lib/docASigner";
import { openDeepLink } from "@/lib/deepLink";
import { base64EnFichier, telechargerFichier } from "@/lib/fichierNavigateur";
import { useT } from "@/lib/i18n";
import { lazyImport } from "@/lib/appUpdate";
import { readAttachment, type OutAttachment } from "@/lib/mailSend";
import { natif } from "@/lib/natif";
import { notifyAgency, notifyCreator } from "@/lib/push";
import { DOC_MAX, rangerDocument } from "@/lib/rangerDocument";
import { devinerRangement } from "@/lib/rangement";
import { supabase } from "@/lib/supabase";
import { useCreators } from "@/lib/useCreators";
import { refreshNow } from "@/lib/useLive";
import { titleCase } from "@/lib/utils";
import type { MailPrefill } from "@/components/mail-tools";

const SignerDocument = lazy(lazyImport(() => import("@/components/signer-document")));
const NewMailDialog = lazy(lazyImport(() => import("@/components/mail-tools").then((m) => ({ default: m.NewMailDialog }))));

/*
 * Recevoir un document n'importe où dans l'app : on le glisse dans la page (ordinateur, ou d'une app
 * à l'autre sur iPhone), ou on choisit TTP Suite dans « Partager » sur l'iPhone. Une carte propose
 * alors de le signer ou de l'enregistrer. Monté une fois par espace ; les autres pages lui confient
 * leurs documents par `demanderDocument` (src/lib/docASigner.ts).
 */
type Fini = { fichier: File; id: string; joindre?: DocASigner["joindre"]; /** Créateur cité dans le nom : le document lui sera montré seulement si on le demande. */ pour?: string };

export default function DocumentsRecus({ role, nom = "", fondateur = false }: { role: "agence" | "createur"; nom?: string; fondateur?: boolean }) {
  const t = useT();
  const [recu, setRecu] = useState<Extract<Demande, { quoi: "ranger" }> | null>(null);
  const [rangement, setRangement] = useState<Extract<Demande, { quoi: "ranger" }> | null>(null);
  const [aSigner, setASigner] = useState<DocASigner | null>(null);
  const [choix, setChoix] = useState(false);
  const [fini, setFini] = useState<Fini | null>(null);
  const [mail, setMail] = useState<MailPrefill | null>(null);
  const createurs = useCreators();
  const agence = role === "agence";

  const recevoir = (d: Demande) => {
    if (d.quoi === "signer") return setASigner(d.doc);
    if (d.quoi === "choisir") return setChoix(true);
    if (d.fichier.size > DOC_MAX) return void toast(t("Fichier trop lourd (25 Mo au plus)"));
    if (d.direct) setRangement(d);
    else setRecu(d);
  };
  const recevoirRef = useRef(recevoir);
  recevoirRef.current = recevoir;
  useEffect(() => accueillirDocuments((d) => recevoirRef.current(d)), []);

  // iPhone : « Partager » › TTP Suite. Le fichier attend dans l'app jusqu'à ce que cet écran soit là.
  useEffect(() => {
    let retirer: (() => void) | null = null;
    let parti = false;
    void natif((p) => p.addListener("document", (o) => {
      if (!o.contenu) toast(o.lourd ? t("Fichier trop lourd (25 Mo au plus)") : t("Document illisible. Vérifie qu'il s'ouvre, puis réessaie."));
      else demanderDocument({ quoi: "ranger", fichier: base64EnFichier(o.contenu, o.nom, o.type) });
    })).then((h) => {
      if (parti) void h?.remove();
      else retirer = () => void h?.remove();
    });
    return () => {
      parti = true;
      retirer?.();
    };
  }, [t]);

  const deviner = (f: File, createur?: string | null) => {
    const d = devinerRangement(f.name, agence ? createurs.map((c) => c.name) : []);
    return { type: d.type, createur: agence ? (createur ?? d.createur) : nom };
  };
  const prevenir = (createur: string, texte: string, id: string) => {
    if (agence && createur) notifyCreator("document", createur, texte, id);
    if (!agence) notifyAgency("nouvelle", nom, texte);
  };

  const signe = async (fichier: File) => {
    const doc = aSigner!;
    setASigner(null);
    const ou = deviner(fichier, doc.createur);
    const type = doc.type ?? (ou.type === "autre" ? "contract" : ou.type);
    // Un document reçu peut parler de commission : il reste à l'agence tant qu'on ne le partage pas.
    const createur = agence ? (doc.createur ?? "") : nom;
    const ligne = await rangerDocument({ fichier, nom: fichier.name.replace(/\.pdf$/i, ""), type, createur, collabId: doc.collabId, role });
    if (!ligne) {
      // Signé mais pas enregistré : le travail n'est pas perdu, le fichier est donné tel quel.
      toast(t("Signé, mais pas enregistré : garde le fichier qui s'ouvre"), { variant: "warning" });
      return telechargerFichier(fichier);
    }
    prevenir(createur, fichier.name.replace(/\.pdf$/i, ""), ligne.id);
    setFini({ fichier, id: ligne.id, joindre: doc.joindre, pour: createur ? undefined : ou.createur || undefined });
  };

  const piece = (f: File): Promise<OutAttachment | null> => readAttachment(f).catch(() => null);
  const actionsFini = (f: Fini): LigneAction[] => [
    ...(f.joindre ? [{ key: "joindre", label: t("Joindre à ma réponse"), icon: Paperclip, onClick: () => { setFini(null); void piece(f.fichier).then((p) => p && f.joindre!(p)); } }] : []),
    ...(agence && !f.joindre ? [{
      key: "mail", label: t("Envoyer par mail"), icon: Mail, onClick: () => {
        setFini(null);
        void piece(f.fichier).then((p) => p && setMail({ key: `signe:${f.id}`, to: "", subject: f.fichier.name.replace(/\.pdf$/i, ""), body: "Bonjour,\n\nVoici le document signé.\n", attachments: [p], rev: Date.now() }));
      },
    }] : []),
    ...(f.pour ? [{
      key: "donner", label: `Partager avec ${titleCase(f.pour)}`, icon: UserRound, onClick: () => {
        setFini(null);
        void supabase.from("documents").update({ creator: f.pour }).eq("id", f.id).then(({ error }) => {
          if (error) return void toast("Partage impossible, réessaie");
          prevenir(f.pour!, f.fichier.name.replace(/\.pdf$/i, ""), f.id);
          refreshNow();
          toast(`Ajouté aux documents de ${titleCase(f.pour!)} ✓`);
        });
      },
    }] : []),
    { key: "partager", label: t("Ouvrir ou partager"), icon: Share2, onClick: () => { setFini(null); telechargerFichier(f.fichier); } },
    { key: "voir", label: t("Voir dans Documents"), icon: Files, onClick: () => { setFini(null); openDeepLink(`/?open=view&view=documents&item=${f.id}`); } },
  ];

  return (
    <>
      <ZoneDepot actif={!aSigner && !recu && !rangement} />
      {recu && (
        <CarteAction onClose={() => setRecu(null)} label={recu.fichier.name}>
          <ListeActions
            title={recu.fichier.name}
            onClose={() => setRecu(null)}
            actions={[
              ...(signable(recu.fichier.name) || /^(image|application\/pdf)/.test(recu.fichier.type)
                ? [{ key: "signer", label: t("Signer"), icon: FileSignature, onClick: () => { const r = recu; setRecu(null); setASigner({ nom: r.fichier.name, lire: async () => r.fichier, joindre: r.joindre, createur: r.createur }); } }]
                : []),
              { key: "ranger", label: t("Enregistrer"), icon: Download, onClick: () => { setRangement(recu); setRecu(null); } },
            ]}
          />
        </CarteAction>
      )}
      {choix && (
        <CarteAction onClose={() => setChoix(false)} label={t("Signer un document")}>
          <ListeActions
            title={t("Signer un document")}
            onClose={() => setChoix(false)}
            actions={[
              { key: "fichier", label: t("Fichier"), icon: FileText, onClick: () => { setChoix(false); prendreASigner("application/pdf"); } },
              { key: "photo", label: t("Photo"), icon: Camera, onClick: () => { setChoix(false); prendreASigner("image/*"); } },
            ]}
          />
        </CarteAction>
      )}
      {rangement && (
        <Ranger
          fichier={rangement.fichier}
          depart={deviner(rangement.fichier, rangement.createur)}
          agence={agence}
          facture={fondateur || !agence}
          createurs={createurs}
          onClose={() => setRangement(null)}
          onRanger={async (o) => {
            const ligne = await rangerDocument({ fichier: rangement.fichier, ...o, role });
            if (!ligne) return void toast(t("Document non enregistré, réessaie"));
            setRangement(null);
            prevenir(o.createur, o.nom, ligne.id);
            toast(agence ? t("Document ajouté ✓") : t("Envoyé à ton agence ✓"), { action: { label: t("Voir"), onClick: () => openDeepLink(`/?open=view&view=documents&item=${ligne.id}`) } });
          }}
        />
      )}
      {aSigner && (
        <Suspense fallback={null}>
          <SignerDocument doc={aSigner} role={role} onClose={() => setASigner(null)} onFini={(f) => void signe(f)} />
        </Suspense>
      )}
      {fini && (
        <CarteAction onClose={() => setFini(null)} label={t("Document signé")}>
          <ListeActions title={t("Document signé")} message={agence ? fini.fichier.name.replace(/\.pdf$/i, "") : t("Ton agence l'a reçu.")} onClose={() => setFini(null)} actions={actionsFini(fini)} />
        </CarteAction>
      )}
      {mail && (
        <Suspense fallback={null}>
          <NewMailDialog open floating defaultBox="partnerships" prefill={mail} onClose={() => setMail(null)} />
        </Suspense>
      )}
    </>
  );
}

/** Nom, type et créateur, déjà devinés d'après le fichier : souvent il ne reste qu'à valider. */
function Ranger({ fichier, depart, agence, facture, createurs, onRanger, onClose }: {
  fichier: File; depart: { type: string; createur: string }; agence: boolean; facture: boolean; createurs: ReturnType<typeof useCreators>;
  onRanger: (o: { nom: string; type: string; createur: string }) => Promise<void>; onClose: () => void;
}) {
  const t = useT();
  const ios = useIosPhone();
  const ext = /\.[a-z0-9]{2,5}$/i.exec(fichier.name)?.[0] ?? "";
  const [nom, setNom] = useState(fichier.name.slice(0, fichier.name.length - ext.length));
  const [type, setType] = useState(depart.type);
  const [createur, setCreateur] = useState(depart.createur);
  const formulaire = (
    <InlineForm open title={t("Enregistrer le document")} onClose={onClose} submitLabel={t("Enregistrer")} onSubmit={() => onRanger({ nom: `${nom.trim() || t("Document")}${ext}`, type, createur })}>
      <TextField label={t("Nom")} value={nom} onChange={setNom} className="sm:basis-full" />
      <SelectField
        label={t("Type")}
        value={type}
        onChange={setType}
        options={[{ value: "contract", label: t("Contrat") }, ...(facture ? [{ value: "facture", label: t("Facture") }] : []), { value: "brief", label: t("Brief") }, { value: "mediakit", label: t("Media kit") }, { value: "autre", label: t("Autre") }]}
      />
      {agence && <CreatorPickerField label="Créateur" value={createur} onChange={setCreateur} creators={createurs} />}
    </InlineForm>
  );
  if (ios) return formulaire;
  return (
    <Overlay className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4" onClose={onClose}>
      <div className="w-full max-w-2xl" onClick={(e) => e.stopPropagation()}>{formulaire}</div>
    </Overlay>
  );
}

/** Un fichier tenu au-dessus de la page : toute la fenêtre l'accepte, sauf là où une page le prend déjà. */
function ZoneDepot({ actif }: { actif: boolean }) {
  const t = useT();
  const [dessus, setDessus] = useState(false);
  useEffect(() => {
    if (!actif) return;
    const fichiers = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
    let attente = 0;
    const survol = (e: DragEvent) => {
      if (!fichiers(e)) return;
      // Une zone de la page (pièces jointes, photo) garde la main sur ce qu'on lui donne.
      const pris = e.defaultPrevented || !!(e.target as Element | null)?.closest?.("input[type=file], [data-depot]");
      if (!pris) {
        e.preventDefault();
        e.dataTransfer!.dropEffect = "copy";
      }
      setDessus(!pris);
      window.clearTimeout(attente);
      attente = window.setTimeout(() => setDessus(false), 400);
    };
    const lacher = (e: DragEvent) => {
      setDessus(false);
      if (!fichiers(e) || e.defaultPrevented) return;
      if ((e.target as Element | null)?.closest?.("input[type=file], [data-depot]")) return;
      e.preventDefault();
      const f = e.dataTransfer!.files;
      if (f.length > 1) toast(t("Un document à la fois : le premier est pris"));
      if (f[0]) demanderDocument({ quoi: "ranger", fichier: f[0] });
    };
    window.addEventListener("dragover", survol);
    window.addEventListener("drop", lacher);
    return () => {
      window.clearTimeout(attente);
      window.removeEventListener("dragover", survol);
      window.removeEventListener("drop", lacher);
    };
  }, [actif, t]);
  if (!dessus) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[1300] grid place-items-center bg-panel/85 p-6 text-center">
      <div className="flex flex-col items-center gap-3 rounded-[36px] border-2 border-dashed border-primary bg-surface px-10 py-9">
        <Files className="size-8 text-primary" />
        <p className="text-[18px] font-medium">{t("Dépose le document ici")}</p>
      </div>
    </div>,
    document.body,
  );
}
