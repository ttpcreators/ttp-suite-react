import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { CircleCheck, FileSignature, PenLine, Send } from "@/components/icons";
import { ChangerNumero } from "@/components/changer-numero";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { CarteAction, ListeActions } from "@/components/ui/carte-action";
import { toast } from "@/components/ui/toast";
import { lazyImport } from "@/lib/appUpdate";
import { useAppState, type AppState } from "@/lib/appState";
import { useContractSettings } from "@/lib/contractModeles";
import { buildRows, rowName, type ContractRow } from "@/lib/contractRegistry";
import { REFS_KEY, archiverContrat, changerNumeroContrat, destinataireContrat, docsSignesCreateurs, lienDocument, lireCompteurs, lireDocument, patchContrat, rangementDe, type Entry } from "@/lib/contractRegistryDb";
import { ETAPE_META, aSignatureAuto, dateDeSignature, dejaParti, mailEnvoi, mailRelance, manquesDuContrat, memeContrat, numeroSuivant, patchEtape, phraseContrat, refDe, sansSignatureAuto, signeParCreateur, teteRef, titreDuContrat, type DocSigne, type EtapeContrat, type Rangement, type Suivi } from "@/lib/contratCircuit";
import { todayISO } from "@/lib/dates";
import { copierDansDrive, rattraperContrats } from "@/lib/driveDb";
import { demanderDocument, signable } from "@/lib/docASigner";
import { telechargerFichier } from "@/lib/fichierNavigateur";
import { readAttachment, type OutAttachment } from "@/lib/mailSend";
import { openLater } from "@/lib/openLater";
import { printHtml } from "@/lib/printPdf";
import { DOC_MAX, partagerDocument, rangerDocument, remplacerFichier } from "@/lib/rangerDocument";
import { estContratTest, representationHTML } from "@/lib/representationContract";
import { avecLien, ligneLien } from "@/lib/envois";
import { envoisPrets, preparerEnvoi, useEnvois } from "@/lib/envoisDb";
import { useIsFounder } from "@/lib/useFounder";
import { refreshNow, useLiveKey } from "@/lib/useLive";
import type { MailPrefill } from "@/components/mail-tools";
import { apDate } from "../../../supabase/functions/_shared/apporteur.ts";

const NewMailDialog = lazy(lazyImport(() => import("@/components/mail-tools").then((m) => ({ default: m.NewMailDialog }))));

/*
 * Le circuit d'un contrat : signer, envoyer, relancer, ranger le PDF signé par tous. Monté une fois
 * par la page Contrats, il sert à la liste et aux générateurs. Ce qu'il fait se note sur l'entrée du
 * contrat (règles : src/lib/contratCircuit.ts), les PDF signés vont dans Documents.
 */

type Raw = Record<string, unknown>;
export type Dossier = { r: ContractRow; raw: Raw };
type Mail = MailPrefill & { n: number; d: Dossier; relance: boolean };

export const cleContrat = (r: Pick<ContractRow, "key" | "id">) => `${r.key}:${r.id}`;

/**
 * Le document d'un contrat : l'archive d'un contrat de marque, ou le texte réimprimé d'une représentation,
 * tel que réglé. `signeLe` (AAAA-MM-JJ) : on le signe ce jour-là, il remplace une date laissée vide
 * (« Fait à Lyon, le … », et le début d'une représentation, qui part de cette date).
 */
export function htmlDuContrat({ r, raw }: Dossier, signeLe = ""): string {
  if (r.key === "brandContractHistory") {
    const html = typeof raw.html === "string" ? raw.html : "";
    return signeLe ? dateDeSignature(html, apDate(signeLe)) : html;
  }
  if (!raw.config || typeof raw.config !== "object") return "";
  const c = raw.config as Record<string, string>;
  return representationHTML(signeLe && !c.dateSignature?.trim() ? { ...c, dateSignature: signeLe } : c);
}
/** Nom du contrat dans Documents : le titre du PDF, ou celui de la ligne déjà vue par le créateur. */
const nomDuContrat = (d: Dossier, html: string) => (d.r.type === "repr" ? d.r.title : titreDuContrat(html));

export type CircuitContrats = ReturnType<typeof useCircuitContrats>;

export function useCircuitContrats() {
  const fondateur = useIsFounder() === true;
  const { agence } = useContractSettings();
  // Écritures réussies, montrées tout de suite : la base redevient la source dès qu'elle répond.
  const [locales, setLocales] = useState<Record<string, Raw>>({});
  const oublier = useCallback(() => setLocales({}), []);
  const [mail, setMail] = useState<Mail | null>(null);
  const [test, setTest] = useState<{ d: Dossier; suite: () => void } | null>(null);
  const [retour, setRetour] = useState<{ d: Dossier; fichier: File } | null>(null);
  const [numeroPour, setNumeroPour] = useState<Dossier | null>(null);
  const { data: serie } = useAppState((s: AppState) => ({ liste: s["brandContractHistory"], compteurs: s[REFS_KEY] }));
  const [trous, setTrous] = useState<{ texte: string; completer?: () => void; signer: () => void } | null>(null);
  const occupe = useRef(false);
  const live = useLiveKey();
  const [docs, setDocs] = useState<DocSigne[]>([]);
  const { envois } = useEnvois();
  /** Le contrat parti par lien, s'il l'a été depuis qu'il attend. */
  const envoiDe = (d: Dossier) => (d.r.etape === "attente" ? envois.find((e) => e.type === "contrat" && e.objet_id === d.r.id) : undefined);
  useEffect(() => {
    let vif = true;
    void docsSignesCreateurs().then((l) => vif && setDocs(l));
    return () => {
      vif = false;
    };
  }, [live]);

  /** Le PDF que le créateur a signé dans son espace, s'il est arrivé. */
  const recu = (d: Dossier) => (d.r.etape === "signe" ? null : signeParCreateur(d.r, d.r.type === "repr" ? d.r.title : titreDuContrat(String(d.raw.html ?? "")), docs));

  const noter = async (r: ContractRow, change: Raw): Promise<boolean> => {
    const cle = cleContrat(r);
    setLocales((l) => ({ ...l, [cle]: { ...l[cle], ...change } }));
    if (await patchContrat(r.key, r.id, change)) {
      refreshNow();
      return true;
    }
    setLocales(({ [cle]: _, ...reste }) => reste);
    return false;
  };

  /** Un numéro faux se corrige tant que le contrat n'est pas signé par tous ; une représentation n'en a pas. */
  const numeroCorrigeable = (d: Dossier) => d.r.key === "brandContractHistory" && d.r.etape !== "signe" && !recu(d);
  const renumeroter = async (d: Dossier, ref: string): Promise<boolean> => {
    const w = await changerNumeroContrat(d.r.id, d.r.ref, ref);
    if ("erreur" in w) {
      toast(w.erreur, { variant: "warning" });
      return false;
    }
    const cle = cleContrat(d.r);
    setLocales((l) => ({ ...l, [cle]: { ...l[cle], ...w.change } }));
    refreshNow();
    toast(`${rowName(d.r)} : son numéro est maintenant ${ref} ✓`);
    return true;
  };

  /** Une seule préparation à la fois : un double clic n'ouvre pas deux fenêtres. */
  const seul = async (f: () => Promise<void>) => {
    if (occupe.current) return;
    occupe.current = true;
    try {
      await f();
    } finally {
      occupe.current = false;
    }
  };

  /** Un contrat réglé « Contrat test » ne passe jamais signé sans le dire. */
  const saufTest = (d: Dossier, suite: () => void) => {
    const cfg = d.raw.config;
    if (d.r.key === "contractHistory" && cfg && typeof cfg === "object" && estContratTest(cfg as Record<string, string>)) setTest({ d, suite });
    else suite();
  };

  const changer = (d: Dossier, etape: EtapeContrat) => {
    if (etape === d.r.etape) return;
    const faire = async () => {
      const now = Date.now();
      const ok = await noter(d.r, { ...patchEtape(etape, d.raw, now), statusAt: now });
      toast(ok ? `${rowName(d.r)} : ${ETAPE_META[etape].label.toLowerCase()}` : "Statut non enregistré, réessaie");
      if (ok && etape === "signe") void rattraperContrats(); // signé hors de l'app : son PDF va quand même dans Drive
    };
    if (etape === "signe") saufTest(d, () => void faire());
    else void faire();
  };

  /** Le PDF le plus avancé : signé par tous, par le créateur, par l'agence, sinon le contrat tel qu'il est. */
  const pdf = async (d: Dossier): Promise<OutAttachment | null> => {
    const html = htmlDuContrat(d);
    const nom = nomDuContrat(d, html);
    const id = d.r.docFinal || recu(d)?.id || d.r.docSigne;
    if (id) {
      const b = await lireDocument(id).catch(() => null);
      const photo = !!b && /^image\//.test(b.type);
      if (b) return readAttachment(new File([b], `${nom} (${d.r.docFinal ? "signé par tous" : "signé"}).${photo ? (b.type === "image/png" ? "png" : "jpg") : "pdf"}`, { type: b.type || "application/pdf" })).catch(() => null);
    }
    const { htmlToPdfAttachment } = await import("@/lib/htmlPdf");
    return htmlToPdfAttachment(html).catch(() => null);
  };

  /** « Envoyer » et « Relancer » : le mail est prêt, PDF joint, il reste à le relire. */
  const ecrire = (d: Dossier, relance: boolean) =>
    seul(async () => {
      toast("Préparation du contrat…", { variant: "info" });
      void envoisPrets(); // la réponse arrive pendant que le PDF se fabrique
      const saisi = (d.raw.form ?? d.raw.config ?? {}) as Raw;
      const connue = d.r.type === "apporteur" ? saisi.apporteurEmail : saisi.talentMail || saisi.talentEmailPro;
      const [piece, qui] = await Promise.all([pdf(d), destinataireContrat(d.r, typeof connue === "string" ? connue : "").catch(() => ({ email: "", prenom: "", source: "", anglais: false }))]);
      // La signature de Paramètres est déjà sur le PDF : le mail peut dire « signé de notre côté ».
      const r = { ...d.r, signeAuto: d.r.signeAuto || (!d.r.signeLe && aSignatureAuto(htmlDuContrat(d))) };
      const { subject, body: texte } = (relance ? mailRelance : mailEnvoi)(r, qui.prenom, { anglais: qui.anglais });
      // Le lien qui dit si le contrat est bien reçu (page « Envois »). Sans lui, le mail part comme avant.
      const repr = d.r.type === "repr";
      const envoi = await preparerEnvoi({
        type: "contrat", titre: nomDuContrat(d, htmlDuContrat(d)), ref: repr ? null : d.r.ref || null, marque: repr ? null : d.r.brand || rowName(d.r), createur: d.r.type === "apporteur" ? null : d.r.creatorLabel || null,
        objet_id: d.r.id, vers: repr ? "createur" : "marque", destinataire: qui.email || null, nom_attendu: qui.prenom || null, langue: qui.anglais ? "en" : "fr", reprendre: relance,
      }, piece);
      const body = envoi ? avecLien(texte, ligneLien(envoi)) : texte;
      const n = Date.now();
      setMail({
        key: `contrat:${d.r.id}:${relance ? "relance" : "envoi"}`, to: qui.email, subject, body, attachments: piece ? [piece] : [], box: d.r.type === "repr" ? "talent" : "partnerships", rev: n, n, d, relance,
        ...(qui.email ? { toNote: `Adresse prise dans ${qui.source} : vérifie-la avant d'envoyer.` } : {}),
        unconfirmedHint: "S'il est bien dans Envoyés, passe le contrat « Envoyé » à la main.",
      });
      if (!piece) toast("PDF non joint : passe par « Enregistrer en PDF », puis joins le fichier", { variant: "warning" });
      else if (!qui.email) toast("Adresse introuvable : indique le destinataire", { variant: "warning" });
    });
  const parti = (m: Mail) => {
    if (m.d.r.etape === "signe") return;
    const now = Date.now();
    void noter(m.d.r, m.relance ? { relanceLe: now, envoyeLe: m.d.r.envoyeLe || now } : { status: "pending", envoyeLe: now, relanceLe: undefined }).then((ok) => {
      if (!ok) toast("Mail parti, mais le contrat n'est pas passé « Envoyé » : change son statut");
    });
  };

  /**
   * « Signer » : le contrat s'ouvre avec la signature, la date et les initiales déjà à leur place.
   * `sur` : un PDF déjà signé par les autres (reçu par mail) ; celui que le créateur a signé dans son
   * espace est pris d'office. `completer` : ouvre le formulaire là où il manque quelque chose.
   */
  const signer = (d: Dossier, { completer, sur }: { completer?: () => void; sur?: File } = {}) => {
    const { r } = d;
    if (r.etape === "signe") return pdfSigne(d) ? void ouvrir(d) : void toast("Ce contrat est déjà signé");
    const html = htmlDuContrat(d, todayISO());
    const nom = nomDuContrat(d, html);
    const deLui = sur ? null : recu(d);
    // Représentation : deux signatures. La sienne y est déjà, la nôtre finit le contrat.
    const complet = !!sur || (r.type === "repr" && !!deLui);
    const fini = `${nom} (signé par tous)`;
    const demander = () => demanderDocument({
      quoi: "signer",
      doc: {
        nom: `${nom}.${sur ? (sur.name.split(".").pop() ?? "pdf") : deLui ? "pdf" : "html"}`,
        pret: true,
        type: "contract",
        createur: r.type === "repr" ? r.creator : null,
        pour: r.type === "repr" ? null : r.creator,
        lire: async () => {
          if (sur) return sur;
          if (!deLui) return new Blob([sansSignatureAuto(html)], { type: "text/html;charset=utf-8" });
          const b = await lireDocument(deLui.id);
          if (!b) throw new Error("vide");
          return b;
        },
        ranger: async (f) => {
          const ancien = r.type === "repr" ? r.id : typeof d.raw.docSigne === "string" ? d.raw.docSigne : "";
          return (ancien ? await remplacerFichier(ancien, f, complet ? fini : nom) : null) ?? rangerDocument({ fichier: f, nom: complet ? fini : nom, type: "contract", createur: r.type === "repr" ? (r.creator ?? "") : "", role: "agence" });
        },
        fini: ({ id, path }) => {
          const now = Date.now();
          void noter(r, { signeLe: now, docSigne: id, statusAt: now, ...(r.type === "repr" ? { path } : {}), ...(complet ? { status: "signed", docFinal: id } : { status: "pending" }) }).then((ok) => {
            // Après la note : la copie y lit la marque et le créateur.
            copierDansDrive(path);
            if (!ok) toast("Signé et rangé dans Documents, mais la liste n'est pas à jour : change son statut", { variant: "warning" });
          });
        },
        suite: {
          label: "Envoyer",
          lancer: ({ id }) => {
            const now = Date.now();
            const plus = { signeLe: now, docSigne: id, ...(complet ? { status: "signed" as const, docFinal: id } : {}) };
            void ecrire({ r: { ...r, ...plus, etape: complet ? "signe" : "envoyer" }, raw: { ...d.raw, ...plus } }, false);
          },
        },
      },
    });
    if (complet) return saufTest(d, demander);
    // Un contrat à trous se conteste : on le dit une fois, avant la première signature.
    const manques = deLui || r.signeLe ? [] : manquesDuContrat({ r, raw: d.raw, html, agence });
    if (!manques.length) return demander();
    setTrous({ texte: `${manques.join(". ")}. Sans ces informations, le contrat peut être contesté.`, completer, signer: demander });
  };

  /** « Ajouter le signé » : le PDF, ou la photo, que l'autre a renvoyé. */
  const ajouter = (d: Dossier) => {
    const champ = document.createElement("input");
    champ.type = "file";
    champ.accept = "application/pdf,image/*";
    champ.hidden = true;
    champ.onchange = () => {
      const f = champ.files?.[0];
      champ.remove();
      if (!f) return;
      if (f.size > DOC_MAX) return void toast("Fichier trop lourd (25 Mo au plus)");
      if (!signable(f.name) && !/^(image|application\/pdf)/.test(f.type)) return void toast("Choisis un PDF ou une photo");
      if (d.r.etape === "signe" || d.r.signeLe || d.r.signeAuto || !fondateur) saufTest(d, () => void classer(d, f));
      else setRetour({ d, fichier: f });
    };
    champ.oncancel = () => champ.remove();
    // Dans la page le temps du choix : l'iPhone oublie un champ qui n'y est pas.
    document.body.append(champ);
    champ.click();
  };
  const classer = async (d: Dossier, fichier: File) => {
    const nom = `${nomDuContrat(d, htmlDuContrat(d))} (signé par tous)`;
    const createur = d.r.type === "repr" ? (d.r.creator ?? "") : "";
    const doc = (d.r.type === "repr" ? await remplacerFichier(d.r.id, fichier, nom) : null) ?? (await rangerDocument({ fichier, nom, type: "contract", createur, role: "agence" }));
    if (!doc) return void toast("Contrat non enregistré, réessaie");
    const ok = await noter(d.r, { status: "signed", ...(d.r.etape === "signe" ? {} : { statusAt: Date.now() }), docFinal: doc.id, ...(d.r.type === "repr" ? { path: doc.path } : {}) });
    copierDansDrive(doc.path);
    toast(ok ? "Contrat signé, rangé dans Documents ✓" : "Rangé dans Documents, mais la liste n'est pas à jour : change son statut");
  };

  /** Le PDF signé, s'il y en a un. */
  const pdfSigne = (d: Dossier): string => d.r.docFinal || recu(d)?.id || d.r.docSigne;
  const ouvrir = async (d: Dossier) => {
    if (!(await openLater(() => lienDocument(pdfSigne(d))))) toast("PDF introuvable : il a peut-être été supprimé dans Documents");
  };
  /** « Enregistrer en PDF » : le PDF signé tel quel, sinon l'impression du contrat. */
  const enregistrer = (d: Dossier) =>
    pdfSigne(d)
      ? void seul(async () => {
          const b = await lireDocument(pdfSigne(d)).catch(() => null);
          if (!b) return void toast("PDF introuvable : il a peut-être été supprimé dans Documents");
          const ext = /png/.test(b.type) ? "png" : /^image\//.test(b.type) ? "jpg" : "pdf";
          telechargerFichier(new File([b], `${nomDuContrat(d, htmlDuContrat(d))} (${d.r.docFinal ? "signé par tous" : "signé"}).${ext}`, { type: b.type || "application/pdf" }));
        })
      : printHtml(htmlDuContrat(d));
  const partager = (d: Dossier) => void partagerDocument(d.r.docSigne, d.r.creator ?? "", nomDuContrat(d, htmlDuContrat(d)));

  /** La représentation que le créateur vient de signer, et que l'agence avait signée : elle est complète. */
  const vus = useRef(new Set<string>());
  const completer = (l: Dossier[]) => {
    for (const d of l) {
      if (d.r.type !== "repr" || d.r.etape === "signe" || !(d.r.signeLe || d.r.signeAuto) || vus.current.has(cleContrat(d.r))) continue;
      const doc = recu(d);
      if (!doc || estContratTest((d.raw.config ?? {}) as Record<string, string>)) continue;
      vus.current.add(cleContrat(d.r));
      void noter(d.r, { status: "signed", statusAt: Date.now(), docFinal: doc.id }).then((ok) => {
        if (!ok) return;
        copierDansDrive(doc.path);
        toast(`${rowName(d.r)} : signé par tous ✓`);
      });
    }
  };

  const fenetres: ReactNode = (
    <>
      {mail && (
        <Suspense fallback={null}>
          <NewMailDialog open floating expandKey={mail.n} defaultBox="partnerships" prefill={mail} onClose={() => setMail(null)} onReopen={() => setMail({ ...mail, n: Date.now() })} onSent={() => parti(mail)} />
        </Suspense>
      )}
      {retour && (
        <CarteAction onClose={() => setRetour(null)} label={rowName(retour.d.r)}>
          <ListeActions
            title={rowName(retour.d.r)}
            message="Ta signature est-elle déjà dessus ?"
            onClose={() => setRetour(null)}
            actions={[
              { key: "signer", label: "Non, signer", icon: FileSignature, onClick: () => { const x = retour; setRetour(null); signer(x.d, { sur: x.fichier }); } },
              { key: "classer", label: "Oui, classer", icon: CircleCheck, onClick: () => { const x = retour; setRetour(null); saufTest(x.d, () => void classer(x.d, x.fichier)); } },
            ]}
          />
        </CarteAction>
      )}
      {numeroPour && (
        <ChangerNumero
          quoi="contrat"
          tete={numeroPour.r.type === "apporteur" ? "TTP-AA-" : "TTP-"}
          nom={rowName(numeroPour.r)}
          actuel={numeroPour.r.ref}
          autres={((Array.isArray(serie?.liste) ? serie.liste : []) as Entry[]).filter((h) => h?.id !== numeroPour.r.id).map((h) => ({ ref: String(h?.ref ?? ""), nom: String(h?.brand || h?.ctName || "") }))}
          compteurs={lireCompteurs(serie?.compteurs)}
          notes={dejaParti(numeroPour.raw) ? [`Il est déjà ${numeroPour.r.envoyeLe ? "envoyé" : "signé"} : il sera à signer de nouveau.`] : []}
          onChanger={(ref) => renumeroter(numeroPour, ref)}
          onClose={() => setNumeroPour(null)}
        />
      )}
      {trous && (
        <CarteAction onClose={() => setTrous(null)} label="Il manque des informations">
          <ListeActions
            title="Il manque des informations"
            message={trous.texte}
            onClose={() => setTrous(null)}
            actions={[
              { key: "completer", label: "Compléter", icon: PenLine, onClick: () => { setTrous(null); trous.completer?.(); } },
              { key: "signer", label: "Signer quand même", icon: FileSignature, onClick: () => { setTrous(null); trous.signer(); } },
            ]}
          />
        </CarteAction>
      )}
      {test && (
        <ConfirmDialog
          title="Contrat réglé en « Contrat test »"
          message={`${rowName(test.d.r)} porte la mention « CONTRAT TEST » dans son titre et la garde une fois signé. Si ce n'est pas voulu, corrige d'abord ce réglage avec « Modifier ».`}
          confirmLabel="Marquer signé"
          onConfirm={() => {
            const { suite } = test;
            setTest(null);
            suite();
          }}
          onCancel={() => setTest(null)}
        />
      )}
    </>
  );

  return { fondateur, locales, oublier, recu, envoiDe, pdfSigne, completer, changer, signer, envoyer: (d: Dossier) => void ecrire(d, false), relancer: (d: Dossier) => void ecrire(d, true), ajouter, numeroCorrigeable, changerNumero: setNumeroPour, ouvrir: (d: Dossier) => void ouvrir(d), enregistrer, partager, fenetres };
}

/** Le bouton bleu d'un générateur : « Signer » ou, si le contrat est rangé tel quel et déjà signé (`ouvert`), la suite. */
export function actionDuGenerateur(circuit: CircuitContrats, ouvert: Dossier | null, signer: () => void) {
  if (ouvert?.r.etape === "envoyer") return { label: "Envoyer", Icon: Send, onClick: () => circuit.envoyer(ouvert) };
  if (ouvert?.r.etape === "attente") return { label: "Relancer", Icon: Send, onClick: () => circuit.relancer(ouvert) };
  return circuit.fondateur ? { label: "Signer", Icon: FileSignature, onClick: signer } : null;
}

/** Une entrée de l'historique (marque, UGC, apporteur ; ou représentation), prête pour le circuit. */
export const dossierDe = (e: Entry, key: ContractRow["key"] = "brandContractHistory"): Dossier => ({ r: (key === "contractHistory" ? buildRows(null, [e]) : buildRows([e], null))[0], raw: e });

/**
 * Le contrat qu'un générateur remplit : son numéro (le prochain libre tant qu'il n'est pas enregistré),
 * et son rangement, à la même place tant qu'on modifie le même contrat.
 */
export function useContratEnCours(o: { depart: Suivi | null; serie: "TTP" | "TTP-AA"; ctType: string; ctName: string; brand: string; title: string; form: unknown; html: (ref: string) => string; /** Rangé : « Nouveau contrat » repartira d'un formulaire neuf. */ onRange?: () => void }) {
  const { data } = useAppState((s: AppState) => ({ liste: s["brandContractHistory"], compteurs: s[REFS_KEY] }));
  const [suivi, setSuivi] = useState<Suivi | null>(o.depart);
  const [derniere, setDerniere] = useState<Entry | null>(null);
  const encours = useRef(false);
  const liste = (Array.isArray(data?.liste) ? data.liste : []) as Entry[];
  const avant = memeContrat(suivi, o) ? (liste.find((h) => h?.id === suivi!.id) ?? (derniere?.id === suivi!.id ? derniere : undefined)) : undefined;
  const signe = avant?.status === "signed";
  const tete = teteRef(o.serie);
  const ref = avant && !signe ? String(avant.ref ?? "") : refDe(tete, numeroSuivant(tete, [...liste, ...(derniere ? [derniere] : [])].map((h) => String(h?.ref ?? "")), lireCompteurs(data?.compteurs)[tete]));

  const ranger = async (): Promise<{ d: Dossier; quoi: Rangement } | null> => {
    if (encours.current) return null;
    encours.current = true;
    try {
      const r = await archiverContrat({ ...o, suivi });
      if (!r) {
        toast("Contrat non enregistré, réessaie");
        return null;
      }
      setSuivi({ id: r.entree.id, ref: String(r.entree.ref ?? ""), ctType: o.ctType, ctName: o.ctName, brand: o.brand, modif: !!suivi?.modif && suivi.id === r.entree.id });
      setDerniere(r.entree);
      o.onRange?.();
      if (r.quoi !== "garder") refreshNow();
      return { d: dossierDe(r.entree), quoi: r.quoi };
    } finally {
      encours.current = false;
    }
  };
  const change = !!avant && rangementDe(avant, o.form, o.html) !== "garder";
  return {
    ref, /** Référence du contrat ouvert (« ref » donne la prochaine quand il est signé). */ suivi: suivi?.ref ?? "", ranger, avant, change, /** Rangé tel qu'il est à l'écran. */ ouvert: avant && !change ? dossierDe(avant) : null, dupliquer: () => setSuivi(null),
    /** « Modifier » dans la liste sous le formulaire. */
    reprendre: (e: Entry) => setSuivi({ id: e.id, ref: String(e.ref ?? ""), ctType: o.ctType, ctName: String(e.ctName ?? ""), brand: String(e.brand ?? ""), modif: true }),
  };
}

/** Au-dessus du document : quel contrat est ouvert, où il en est, et comment en faire un autre. */
export function ContratOuvert({ nom, entree, change, onDupliquer }: { nom: string; entree: Record<string, unknown>; change: boolean; onDupliquer: () => void }) {
  return (
    <div className="mb-2 flex min-h-8 items-center gap-3 px-1 text-[13px] text-muted-foreground">
      <span className="min-w-0 flex-1">{phraseContrat(nom, entree, change)}</span>
      {entree.status !== "signed" && (
        <button type="button" onClick={onDupliquer} className="shrink-0 font-medium text-primary max-md:min-h-11">
          Dupliquer
        </button>
      )}
    </div>
  );
}
