import { useEffect, useState } from "react";
import { BellRing, Check, ExternalLink, Send, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { Spin } from "@/components/ui/loader";
import { Overlay, useIosPhone } from "@/components/mobile/ios-sheet";
import { BoxPicker } from "@/components/mail-box-chip";
import { useMailSettings } from "@/lib/useMailSettings";
import { getAppState } from "@/lib/appState";
import { ApercuSignature } from "@/components/mail-signature";
import { buildHtml, parseEmails, scheduleSend, sendErrorText, sendGmail, type MailBox } from "@/lib/mailSend";
import { relanceMailto } from "@/lib/relance";
import { recordReminder } from "@/lib/useRelanceInvoices";
import { loadBrandContacts } from "@/lib/contractRegistryDb";
import { partyBrand } from "@/lib/brandRecord";
import { haptic } from "@/lib/haptics";
import {
  aideDestinataire, annoncerRelanceNotee, compteLaRelance, destinataireRelance, ecouterRelanceFacture, emailValide,
  fermerRelanceFacture, rouvrirRelanceFacture, type RelanceDemande,
} from "@/lib/factureRelance";

/*
 * Relance d'une facture envoyée depuis la boîte de l'agence (règles : lib/factureRelance.ts).
 * Même envoi que les autres mails de l'app : gmail-send (sendGmail), délai « Annuler l'envoi »
 * des Réglages Mails (scheduleSend, barre en bas de l'écran). Une seule fenêtre pour toute
 * l'app (FactureRelanceHost, posé dans App.tsx), ouverte par `ouvrirRelanceFacture` depuis
 * Aujourd'hui, Facturation › Relances et la palette ⌘K : elle survit à un changement de page
 * et se rouvre avec le texte si l'envoi est annulé ou refusé.
 *   - Relance d'impayé : comptée (`recordReminder`) seulement une fois le mail parti, ou après
 *     « Confirmer l'envoi » quand on passe par son app mail (« Ouvrir ailleurs ») ;
 *   - rappel avant l'échéance : jamais compté.
 * Le texte est celui de lib/relance.ts, déjà signé « TTP Creators » : la signature des
 * Réglages Mails n'est pas ajoutée (sinon deux signatures).
 */

const field = "w-full rounded-lg border border-border bg-surface px-3 py-2 text-[13px] text-foreground outline-none placeholder:text-faint focus:border-primary";
const ghostBtn = "flex h-11 items-center justify-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-rowhover sm:h-9 sm:text-[12.5px]";
const mainBtn = "flex h-11 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 sm:h-9";

/** Compte la relance (un nouvel essai si le premier échoue). */
async function noterRelance(id: string): Promise<boolean> {
  const next = (await recordReminder(id)) ?? (await recordReminder(id));
  if (!next) return false;
  annoncerRelanceNotee(next);
  return true;
}

/** Fenêtre unique de relance de facture, pour toute l'espace agence. */
export function FactureRelanceHost() {
  const [demande, setDemande] = useState<RelanceDemande | null>(null);
  useEffect(() => ecouterRelanceFacture(setDemande), []);
  if (!demande) return null;
  // Une clé par demande : rien de la relance précédente ne reste dans les champs.
  return <FactureRelanceDialog key={`${demande.invoice.id}:${demande.genre}:${demande.subject}`} demande={demande} />;
}

function FactureRelanceDialog({ demande }: { demande: RelanceDemande }) {
  const iv = demande.invoice;
  const relance = demande.genre === "relance";
  const settings = useMailSettings();
  const ios = useIosPhone();
  const [to, setTo] = useState(demande.to ?? "");
  const [subject, setSubject] = useState(demande.subject);
  const [body, setBody] = useState(demande.body);
  const [box, setBox] = useState<MailBox>(demande.box ?? "partnerships");
  const [aide, setAide] = useState(demande.to ? "" : "Recherche de l'adresse…");
  // « confirmer » : le mail a été ouvert dans l'app mail, on attend « Confirmer l'envoi ».
  const [etape, setEtape] = useState<"ecrire" | "confirmer">("ecrire");
  const [noting, setNoting] = useState(false);
  const titre = `${relance ? "Relancer" : "Rappel"} · Facture #${iv.ref}`;

  // Destinataire : adresse de la facture, sinon contact de la marque, sinon champ vide.
  // Cherché une fois à l'ouverture, sans écraser ce que l'on a déjà tapé.
  useEffect(() => {
    if (demande.to) return;
    let alive = true;
    void (async () => {
      let clientEmail = "";
      try {
        const details = ((await getAppState())["invoiceDetails"] ?? {}) as Record<string, { clientEmail?: string } | undefined>;
        clientEmail = details[iv.id]?.clientEmail ?? "";
      } catch {
        /* réglages illisibles : on passe aux Contacts */
      }
      const contacts = emailValide(clientEmail) ? [] : await loadBrandContacts().catch(() => []);
      if (!alive) return;
      const d = destinataireRelance(clientEmail, contacts, iv.party);
      if (d.to) setTo((t) => t || d.to);
      setAide(aideDestinataire(d, iv.party));
    })();
    return () => {
      alive = false;
    };
  }, [demande.to, iv.id, iv.party]);

  const fermer = () => fermerRelanceFacture();

  const send = () => {
    const dest = parseEmails(to);
    if (dest.ok.length !== 1 || dest.bad.length) return toast("Indique une adresse de destinataire valide");
    if (!subject.trim() || !body.trim()) return toast("Objet et message requis");
    haptic("succes");
    const html = buildHtml(body);
    const params = { to: dest.ok[0], subject: subject.trim(), html, box, source: "manual", contactName: partyBrand(iv.party) || iv.party };
    const label = `${relance ? "Relance" : "Rappel"} facture ${iv.ref}`;
    // Annulé ou refusé : la fenêtre revient avec le texte (si aucune autre n'est ouverte).
    const reprise: RelanceDemande = { ...demande, to: dest.ok[0], subject, body, box };
    scheduleSend(label, settings.delaySec, async () => {
      const r = await sendGmail(params);
      if (!r.ok) {
        toast(sendErrorText(r.error, r.detail));
        rouvrirRelanceFacture(reprise);
        return;
      }
      if (!compteLaRelance(demande.genre, "envoye")) return toast("Rappel envoyé ✓");
      toast((await noterRelance(iv.id)) ? "Relance envoyée et notée ✓" : "Relance envoyée, mais pas notée : note-la dans Relances");
    }, { onCancel: () => rouvrirRelanceFacture(reprise) });
    fermer();
  };

  // Repli : l'app mail du téléphone ou du Mac. Une relance n'est comptée qu'après « Confirmer l'envoi ».
  const openInMailApp = () => {
    window.location.href = relanceMailto(to, subject.trim(), body.trim());
    if (relance) setEtape("confirmer");
    else fermer();
  };

  const confirmSent = async () => {
    if (noting) return;
    if (!compteLaRelance(demande.genre, "confirme")) return fermer();
    haptic("succes");
    setNoting(true);
    const ok = await noterRelance(iv.id);
    setNoting(false);
    if (!ok) return toast("Relance non notée, réessaie");
    toast("Relance notée ✓");
    fermer();
  };

  return (
    <Overlay className="fixed inset-0 z-[1150] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClose={fermer} label={titre}>
      <div
        {...(ios ? {} : { role: "dialog", "aria-modal": true, "aria-label": titre })}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-border bg-surface shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") fermer();
        }}
      >
        <div className="flex items-center gap-2 border-b border-border px-5 py-3">
          <BellRing className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-foreground">{titre}</span>
          <button type="button" onClick={fermer} aria-label="Fermer" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-faint hover:bg-rowhover hover:text-foreground sm:h-8 sm:w-8">
            <X className="h-4 w-4" />
          </button>
        </div>

        {etape === "confirmer" ? (
          <>
            <div className="space-y-2 px-5 py-5 text-[14px] leading-relaxed">
              <p className="font-semibold text-foreground">Ta relance est ouverte dans ton app mail.</p>
              <p className="text-muted-foreground">Une fois le mail parti, dis-le ici : la relance sera notée et la suivante prendra le bon ton.</p>
            </div>
            <div className="pied-fiche flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
              <button type="button" onClick={fermer} title="Pas envoyée : la relance n'est pas notée" className={ghostBtn}>
                Fermer
              </button>
              <button type="button" onClick={() => void confirmSent()} disabled={noting} title="Le mail est parti : la relance est notée" className={mainBtn}>
                {noting ? <Spin size={14} /> : <Check className="h-4 w-4" />} Confirmer l'envoi
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                <span>Envoyer depuis</span>
                <BoxPicker value={box} onChange={setBox} />
              </div>
              <div>
                <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="À : adresse@exemple.com" className={field} inputMode="email" autoComplete="off" aria-label="Destinataire" />
                {aide && <p className="mt-1 text-[11.5px] text-faint">{aide}</p>}
              </div>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Objet" className={cn(field, "font-medium")} aria-label="Objet" />
              <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={10} aria-label="Message" className={cn(field, "resize-y py-2.5 leading-relaxed")} />
              <ApercuSignature html="" vide="Déjà signé dans le texte" />
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
              <button type="button" onClick={openInMailApp} title="Ouvrir dans mon app mail" className={ghostBtn}>
                <ExternalLink className="h-3.5 w-3.5" /> Ouvrir ailleurs
              </button>
              <span className="text-[11.5px] text-faint max-sm:hidden">{settings.delaySec ? `Annulable ${settings.delaySec} s` : ""}</span>
              <button type="button" onClick={send} className={cn(mainBtn, "ml-auto")}>
                <Send className="h-4 w-4" /> Envoyer
              </button>
            </div>
          </>
        )}
      </div>
    </Overlay>
  );
}
