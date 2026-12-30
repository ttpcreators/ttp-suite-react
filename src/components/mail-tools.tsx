import { fmtDay } from "@/lib/dates";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ContextMessage } from "@/lib/mailThreadContext";
import { createPortal } from "react-dom";
import { ChevronUp, CircleAlert, Minus, PenLine, Reply, Send, Settings2, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { Tabs } from "@/components/ui/animated-tabs";
import { useMailSettings } from "@/lib/useMailSettings";
import { unignoreSender, useIgnoredSenders } from "@/lib/mailIgnored";
import { ignoredList } from "../../supabase/functions/_shared/mailIgnore.ts";
import {
  BOX_LABEL, DELAYS, buildHtml, clearSentDraft, draftKeys, getDraftFiles, markDraftSending, parseEmails, readDraft, readDraftRaw,
  restoreDraft, saveMailSettings, scheduleSend, sendFailText, sendGmail, setDraftFiles, subscribeDrafts, writeDraft,
  type DraftBase, type MailBox, type OutAttachment,
} from "@/lib/mailSend";
import { useAttachments } from "@/lib/useAttachments";
import { isPdfAttachment } from "@/lib/docMail";
import { asPrefillText, rebasePrefillDraft, type PrefillText } from "@/lib/prefillDraft";
import { AttachButton, AttachChips } from "@/components/mail-attach";
import { BoxChip, BoxPicker } from "@/components/mail-box-chip";
import { ecouterPieces } from "@/lib/docASigner";
import { cleanSignature } from "@/lib/mailSignature";
import type { MailMessage } from "@/lib/creatorMail";
import { Overlay, useIosPhone } from "@/components/mobile/ios-sheet";
import { ClaudeConsigne, ClaudeReadyBanner, ClaudeReplyButton, useClaudeReply } from "@/components/mail-claude";
import { MeetButton, MeetDialog, meetReplyText } from "@/components/meet-invite";
import { ModelPicker } from "@/components/mail-models";
import { AddressInput } from "@/components/mail-address-input";
import { brandFromEmail, insertModel, type ModelVars } from "@/lib/mailModels";
import { composerPrefill, deleteGmailDraft, gmailDraftLocalKey, type GmailDraftRow, type ReplyDraft } from "@/lib/mailDrafts";
import { SenderLine } from "@/components/mail-sender";
import { ApercuSignature } from "@/components/mail-signature";
import { useSender } from "@/lib/useSendAs";
import { senderSignature } from "../../supabase/functions/_shared/sendAs.ts";

/** Alias repris d'un brouillon mais pas encore vérifié dans Gmail : on n'envoie pas. */
const UNVERIFIED_FROM = "Gmail n'a pas encore vérifié cette adresse. Choisis l'autre.";

/*
 * Outils d'écriture des mails (agence) : réglages (signature collée, délai
 * d'annulation), zone de réponse avec copie (et « Répondre à tous »), fenêtres de
 * transfert et de nouveau mail. Tout ce qui est écrit est gardé en brouillon sur
 * cet appareil jusqu'à l'envoi confirmé (échec ou annulation : le texte revient).
 */


// Les champs en lignes, comme dans Mail : fenêtre flottante (ordinateur) et feuilles du téléphone.
const row = "flex min-h-10 items-center gap-3 border-b border-border px-4 max-sm:min-h-12";
const bare = "h-9 min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-faint";
const field = "h-9 w-full rounded-lg border border-border bg-surface px-3 text-[13px] text-foreground outline-none placeholder:text-faint focus:border-primary";

// ── Réglages ────────────────────────────────────────────────────────────────
export function MailSettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cur = useMailSettings();
  const [sig, setSig] = useState("");
  const [delay, setDelay] = useState(10);
  const [on, setOn] = useState(true);
  const [saving, setSaving] = useState(false);
  const zone = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setSig(cur.signatureHtml);
    // Assainie aussi à l'affichage : la signature enregistrée peut venir d'ailleurs que de cet écran.
    if (zone.current) zone.current.innerHTML = cleanSignature(cur.signatureHtml);
    setDelay(cur.delaySec);
    setOn(cur.signatureOn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const html = e.clipboardData.getData("text/html");
    const text = e.clipboardData.getData("text/plain");
    const next = html ? cleanSignature(html) : text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] ?? c).replace(/\n/g, "<br>");
    // Un collage remplace toute la signature (HTML déjà assaini).
    if (zone.current) zone.current.innerHTML = next;
    setSig(next);
  };

  const save = async () => {
    const html = cleanSignature(sig);
    // Logo collé comme image intégrée : trop lourd pour être ajouté à chaque mail.
    if (html.length > 400_000) return toast("Signature trop lourde. Copie-la depuis un mail déjà envoyé.");
    setSaving(true);
    const r = await saveMailSettings({ signatureHtml: html, signatureOn: on, delaySec: delay });
    setSaving(false);
    if (r === "conflit") return onClose(); // changés ailleurs : rechargés, une ligne prévient
    if (r !== "ok") return toast("Réglages non enregistrés");
    toast("Réglages des mails enregistrés ✓");
    onClose();
  };

  return (
    <Overlay className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClose={onClose}>
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-border bg-surface shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
          <Settings2 className="h-4 w-4 text-muted-foreground" />
          <span className="flex-1 text-[14px] font-semibold text-foreground">Réglages des mails</span>
          <button type="button" onClick={onClose} aria-label="Fermer" className="grid h-8 w-8 place-items-center rounded-full text-faint hover:bg-rowhover hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
          <section>
            <div className="mb-1 text-[13px] font-semibold text-foreground">Ma signature</div>
            <p className="mb-2 text-[12px] text-muted-foreground">
              Ouvre un mail que tu as envoyé depuis Gmail, sélectionne ta signature (logo compris), copie-la (⌘C) puis colle-la (⌘V) dans le cadre ci-dessous.
            </p>
            <div className="relative">
              {/* Zone éditable : sans contentEditable, le navigateur bloque ⌘V. Le contenu
                  collé est intercepté, assaini (DOMPurify) puis réinjecté. */}
              <div
                ref={zone}
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-label="Ma signature"
                onPaste={onPaste}
                onInput={(e) => setSig(cleanSignature((e.target as HTMLDivElement).innerHTML))}
                onDrop={(e) => e.preventDefault()}
                className="min-h-[120px] rounded-xl border border-dashed border-border bg-white p-3 text-[13px] text-zinc-900 outline-none focus:border-primary"
              />
              {!sig && (
                <span className="pointer-events-none absolute left-3 top-3 text-[13px] text-zinc-400">Clique ici puis colle ta signature (⌘V)…</span>
              )}
            </div>
            <div className="mt-2 flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
                <input type="checkbox" checked={on} onChange={(e) => setOn(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--color-primary)]" />
                Ajouter ma signature par défaut
              </label>
              {sig && (
                <button type="button" onClick={() => { setSig(""); if (zone.current) zone.current.innerHTML = ""; }} className="text-[12px] font-medium text-muted-foreground hover:text-foreground">Effacer</button>
              )}
            </div>
          </section>
          <section>
            <div className="mb-1 text-[13px] font-semibold text-foreground">Délai d'annulation</div>
            <p className="mb-2 text-[12px] text-muted-foreground">Le temps pour annuler un envoi. Garde l'app ouverte pendant ce temps.</p>
            <Tabs
              size="sm"
              label="Délai d'annulation"
              value={String(delay)}
              onValueChange={(v) => setDelay(Number(v))}
              items={DELAYS.map((d) => ({ value: String(d), label: d === 0 ? "Aucun" : `${d} s` }))}
            />
          </section>
          <IgnoredSendersSection />
        </div>
        <div className="pied-fiche flex justify-end gap-2 border-t border-border px-5 py-3">
          <button type="button" onClick={onClose} className="h-9 rounded-lg px-3 text-[13px] text-muted-foreground hover:text-foreground">Annuler</button>
          <button type="button" onClick={() => void save()} disabled={saving} className="h-9 rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40">
            Enregistrer
          </button>
        </div>
      </div>
    </Overlay>
  );
}

/**
 * Expéditeurs « Pas à traiter » (liste de l'équipe) : leurs mails restent dans la boîte
 * mais pas dans « À traiter », et ne créent plus de tâche. « Retirer » s'applique tout de
 * suite (pas besoin d'« Enregistrer »).
 */
function IgnoredSendersSection() {
  const ignored = useIgnoredSenders();
  const list = useMemo(() => ignoredList(ignored), [ignored]);
  return (
    <section>
      <div className="mb-1 text-[13px] font-semibold text-foreground">Pas à traiter</div>
      <p className="mb-2 text-[12px] text-muted-foreground">
        Leurs mails ne vont pas dans « À traiter ». La liste est la même pour toute l'équipe.
      </p>
      {list.length === 0 ? (
        <p className="rounded-[14px] bg-field px-3 py-2.5 text-[12px] text-muted-foreground">
          Aucune adresse.
        </p>
      ) : (
        <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {list.map((x) => (
            <li key={x.email} className="flex items-center gap-2 px-3 py-1.5">
              <span className="min-w-0 flex-1 truncate text-[13px] text-foreground">{x.email}</span>
              {x.at > 0 && <span className="shrink-0 text-[11.5px] tabular-nums text-faint">{fmtDay(new Date(x.at))}</span>}
              <button
                type="button"
                onClick={() => unignoreSender(x.email)}
                aria-label={`Remettre ${x.email} dans « À traiter »`}
                className="shrink-0 rounded-full px-2 py-1 text-[12px] font-medium text-muted-foreground hover:bg-rowhover hover:text-foreground"
              >
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ── Brouillons ──────────────────────────────────────────────────────────────
type FwdDraft = DraftBase & { to: string; cc: string; bcc: string; note: string; box: MailBox; keepOriginal: boolean; sig: boolean };
type NewDraft = DraftBase & {
  to: string; cc: string; bcc: string; subject: string; body: string; box: MailBox; sig: boolean; /** Alias choisi dans « De : » ("" = la boîte). */ from?: string;
  /** Mail pré-rempli : texte proposé quand le brouillon a été écrit (document corrigé depuis ?). */
  seed?: PrefillText;
};

/**
 * Brouillons gardés sur cet appareil, mis à jour en direct : réponses (clés
 * `replyDraftKey`, « reply:… ») et nouveau mail (« new »).
 */
export function useDeviceDraftKeys(): Set<string> {
  const reply = useDraftKeys("reply:");
  const fresh = useDraftKeys(NEW_KEY);
  return useMemo(() => new Set([...reply, ...fresh]), [reply, fresh]);
}
/** Un brouillon local compte s'il contient quelque chose (texte d'une réponse, champ d'un nouveau mail). */
function hasDraft(k: string): boolean {
  if (k.startsWith("reply:")) return !!readDraft<ReplyDraft>(k)?.text?.trim();
  const d = readDraft<NewDraft>(k);
  return !!d && !!(d.to?.trim() || d.subject?.trim() || d.body?.trim() || d.cc?.trim() || d.bcc?.trim());
}
const draftMatch = (prefix: string, k: string) => (prefix === NEW_KEY ? k === NEW_KEY : k.startsWith(prefix));
function useDraftKeys(prefix: string): Set<string> {
  const [keys, setKeys] = useState<Set<string>>(() => new Set(draftKeys(prefix).filter((k) => draftMatch(prefix, k) && hasDraft(k))));
  useEffect(
    () =>
      subscribeDrafts((k) => {
        if (!draftMatch(prefix, k)) return;
        const has = hasDraft(k);
        setKeys((cur) => {
          if (cur.has(k) === has) return cur;
          const n = new Set(cur);
          if (has) n.add(k);
          else n.delete(k);
          return n;
        });
      }),
    [prefix],
  );
  return keys;
}

/** Fermer une fenêtre qui contient un mail en cours : le garder en brouillon ou le supprimer. */
function KeepDraftBar({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  return (
    <div role="alertdialog" aria-label="Garder ce mail en brouillon ?" className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/60 px-5 py-3">
      <span className="min-w-0 flex-1 text-[13px] font-medium text-foreground">Garder ce mail en brouillon ?</span>
      <button type="button" onClick={onDiscard} className="h-8 rounded-full px-3 text-[12.5px] font-semibold text-dangertext transition-colors hover:bg-danger/10">
        Supprimer
      </button>
      <button type="button" onClick={onKeep} autoFocus className="h-8 rounded-full bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90">
        Garder en brouillon
      </button>
    </div>
  );
}

/** Échap ferme la fenêtre (avec la même question que le bouton ✕). */
function useEscape(fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        ref.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

// ── Réponse dans le fil ─────────────────────────────────────────────────────
export function ReplyBox({
  placeholder, box, focusKey, focusMode, onSend, variant = "bar", to, toTitle, draftKey, replyAllCc = [], sendLabel, claude, meet, draftMeta, modelVars,
}: {
  /** Variables des modèles de mails ({marque}, {créateur}, {prénom}) pour ce fil. */
  modelVars?: ModelVars;
  /** Objet et destinataire du fil, gardés avec le brouillon (dossier « Brouillons »). */
  draftMeta?: { subject: string; to: string };
  /** « Rendez-vous » : invités proposés (l'interlocuteur du fil), titre, créateur concerné. */
  meet?: { guests: string[]; title: string; who?: string | null };
  /** « Rédiger avec Claude » (connecteur, sans clé API) : fil concerné. */
  claude?: { threadId: string; subject: string; messages?: readonly ContextMessage[] };
  placeholder: string; box: MailBox; focusKey?: number;
  /** Mode demandé avec le focus (raccourcis r / a). */
  focusMode?: "reply" | "all";
  /** Appelé au moment de l'envoi réel (après le délai d'annulation). */
  onSend: (p: { text: string; cc: string[]; bcc: string[]; html: string; attachments: OutAttachment[]; replyAll: boolean; draftKey?: string; /** Alias choisi dans « De : » (absent = la boîte). */ from?: string }) => Promise<boolean>;
  /** « card » : cadre complet façon client mail (destinataire, zone haute, bouton Envoyer). */
  variant?: "bar" | "card";
  /** Destinataire affiché en tête du cadre (variante « card »). */
  to?: string;
  /** Adresse complète du destinataire (bulle au survol). */
  toTitle?: string;
  /** Brouillon gardé sur cet appareil (clé `replyDraftKey(boîte, fil)`) ; le composant est à remonter (key) à chaque fil. */
  draftKey?: string;
  /** « Répondre à tous » : adresses ajoutées en copie (liste vide = pas de bascule). */
  replyAllCc?: string[];
  /** Libellé de l'envoi programmé (barre « Annuler l'envoi »). */
  sendLabel?: string;
}) {
  const settings = useMailSettings();
  const telephone = useIosPhone();
  const [initial] = useState(() => (draftKey ? readDraft<ReplyDraft>(draftKey) : null));
  const [text, setText] = useState(initial?.text ?? "");
  const [ccOpen, setCcOpen] = useState(!!initial?.cc);
  const [cc, setCc] = useState(initial?.cc ?? "");
  const [bccOpen, setBccOpen] = useState(!!initial?.bcc);
  const [bcc, setBcc] = useState(initial?.bcc ?? "");
  const [replyAll, setReplyAll] = useState(!!initial?.replyAll && replyAllCc.length > 0);
  const att = useAttachments();
  // Signature : celle des Réglages Mails, ajoutée d'office (plus de case à cocher) ;
  // celle de l'alias si un alias est choisi dans « De : » (comme Gmail).
  const sig = settings.signatureOn;
  const sender = useSender(box, initial?.from ?? "");
  const from = sender.from;
  // Exactement ce que l'envoi ajoute sous le texte.
  const signature = sig ? senderSignature(sender.sender, settings.signatureHtml) : "";
  // Menu « De : » dans la réponse seulement s'il y a un alias (sinon, rien de plus à l'écran).
  const showSender = sender.aliases.length > 0 || (sender.unverified && !sender.loading);
  const ref = useRef<HTMLTextAreaElement>(null);
  const textRef = useRef(text);
  textRef.current = text;
  const ai = useClaudeReply(claude ? { ...claude, box } : undefined, text, (t) => {
    setText(t);
    requestAnimationFrame(() => ref.current?.focus());
  });
  const [aiOpen, setAiOpen] = useState(false);
  const [meetOpen, setMeetOpen] = useState(false);
  const meetDialog = meet && meetOpen && (
    <MeetDialog
      guests={meet.guests}
      title={meet.title}
      who={meet.who}
      onClose={() => setMeetOpen(false)}
      onDone={(r) => {
        setText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, "")}\n\n` : "") + meetReplyText(r));
        requestAnimationFrame(() => ref.current?.focus());
      }}
    />
  );
  // Un document signé depuis une pièce de ce fil (src/lib/docASigner.ts).
  const { setFiles } = att;
  useEffect(() => ecouterPieces((p) => setFiles((l) => [...l, p])), [setFiles]);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    if (draftKey) {
      const files = getDraftFiles(draftKey);
      if (files.length) att.setFiles(files);
    }
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lien vers le brouillon Gmail repris (supprimé de Gmail après l'envoi) + objet et destinataire.
  const metaRef = useRef(draftMeta);
  metaRef.current = draftMeta;
  const draftExtra = (key: string): Partial<ReplyDraft> => {
    const g = readDraftRaw<ReplyDraft>(key)?.gdraft;
    const m = metaRef.current;
    return { ...(g ? { gdraft: g } : {}), ...(m?.subject ? { subject: m.subject } : {}), ...(m?.to ? { toLabel: m.to } : {}) };
  };
  // Brouillon : gardé à chaque frappe, effacé quand la zone est vidée (pas pendant un envoi).
  useEffect(() => {
    if (!draftKey) return;
    if (text.trim()) {
      writeDraft(draftKey, { ...draftExtra(draftKey), text, cc, bcc, replyAll, ...(from ? { from } : {}), at: Date.now() } satisfies ReplyDraft);
      return;
    }
    const cur = readDraftRaw<ReplyDraft>(draftKey);
    if (cur && !cur.sendingAt) writeDraft(draftKey, null);
  }, [draftKey, text, cc, bcc, replyAll, from]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!draftKey) return;
    // Envoi en cours (zone vidée) : on garde les fichiers envoyés, rendus en cas d'échec.
    if (!att.files.length && readDraftRaw<ReplyDraft>(draftKey)?.sendingAt) return;
    setDraftFiles(draftKey, att.files);
  }, [draftKey, att.files]);

  // Envoi échoué ou annulé : le brouillon revient dans la zone (si elle est restée vide).
  useEffect(() => {
    if (!draftKey) return;
    return subscribeDrafts((k) => {
      if (k !== draftKey || textRef.current.trim()) return;
      const d = readDraft<ReplyDraft>(k);
      if (!d?.text) return;
      setText(d.text);
      setCc(d.cc);
      setCcOpen(!!d.cc);
      setBcc(d.bcc);
      setBccOpen(!!d.bcc);
      setReplyAll(!!d.replyAll);
      sender.setFrom(d.from ?? "");
      const files = getDraftFiles(k);
      if (files.length) att.setFiles(files);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  // Répondre ↔ Répondre à tous : les autres destinataires passent en copie (ou en sortent).
  const setMode = (all: boolean) => {
    if (all === replyAll || !replyAllCc.length) return;
    const cur = parseEmails(cc).ok;
    const next = all ? [...new Set([...replyAllCc, ...cur])] : cur.filter((a) => !replyAllCc.includes(a));
    setCc(next.join(", "));
    setCcOpen(next.length > 0);
    setReplyAll(all);
  };

  useEffect(() => {
    if (!focusKey) return;
    if (focusMode) setMode(focusMode === "all");
    ref.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey]);

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    const copy = parseEmails(cc);
    const hidden = parseEmails(bcc);
    if (copy.bad.length) return toast(`Adresse en copie invalide : ${copy.bad[0]}`);
    if (hidden.bad.length) return toast(`Adresse en copie cachée invalide : ${hidden.bad[0]}`);
    if (sender.unverified) return toast(UNVERIFIED_FROM);
    const alias = sender.sender;
    const html = buildHtml(body, { signature });
    const files = att.files;
    const snap = { text, cc, bcc, replyAll, ...(alias ? { from: alias.email } : {}) };
    if (draftKey) {
      writeDraft(draftKey, { ...draftExtra(draftKey), ...snap, at: Date.now() } satisfies ReplyDraft);
      setDraftFiles(draftKey, files);
      markDraftSending(draftKey);
    }
    setText("");
    setCc("");
    setCcOpen(false);
    setBcc("");
    setBccOpen(false);
    att.clear();
    // Échec ou annulation : le texte et les fichiers reviennent (brouillon).
    const restore = () => {
      if (draftKey) restoreDraft(draftKey);
      else if (mounted.current) {
        setText((t) => t || snap.text);
        att.setFiles((cur) => (cur.length ? cur : files));
      }
    };
    scheduleSend(sendLabel ?? `Réponse depuis ${alias?.email ?? BOX_LABEL[box]}`, settings.delaySec, async () => {
      const done = await onSend({ text: body, cc: copy.ok, bcc: hidden.ok, html, attachments: files, replyAll: snap.replyAll, draftKey, ...(alias ? { from: alias.email } : {}) });
      if (!done) restore();
      else if (draftKey) clearSentDraft(draftKey);
    }, { onCancel: restore });
  };

  // Téléphone : comme dans Mail, une ligne par information (À, Cc, De), puis le texte ; en bas, les
  // outils en tuiles « icône et mot », et « Envoyer » sur toute la largeur (Marc, 30/12/2026).
  if (variant === "card" && telephone) {
    const ligne = "relative flex min-h-12 min-w-0 items-center gap-3 px-4 after:absolute after:inset-x-4 after:bottom-0 after:h-px after:bg-border after:content-['']";
    const nom = "w-7 shrink-0 text-[15px] text-muted-foreground";
    const champ = "h-11 min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-faint";
    const copie = (on: boolean) => cn("grid h-11 min-w-9 shrink-0 place-items-center text-[15px]", on ? "text-muted-foreground" : "text-primary");
    const tuile = "flex h-[58px] min-w-0 flex-auto flex-col items-center justify-center gap-1 rounded-[16px]! bg-field px-0! text-[11.5px] font-medium leading-none tracking-[-0.01em] text-foreground transition-opacity active:opacity-60";
    return (
      <div className="overflow-hidden rounded-[24px] bg-surface">
        {replyAllCc.length > 0 && (
          <div className="px-3 pt-3">
            <Tabs
              size="sm"
              fullWidth
              label="Destinataires"
              value={replyAll ? "tous" : "un"}
              onValueChange={(v) => setMode(v === "tous")}
              items={[{ value: "un", label: "Répondre" }, { value: "tous", label: "À tous" }]}
            />
          </div>
        )}
        <div className={ligne}>
          <span className={nom}>À</span>
          <span title={toTitle} className="min-w-0 flex-1 truncate text-[15px] text-foreground">{to}</span>
          <span className="-mr-2 flex shrink-0">
            <button type="button" aria-expanded={ccOpen} aria-label="Copie" onClick={() => setCcOpen((v) => !v)} className={copie(ccOpen)}>Cc</button>
            <button type="button" aria-expanded={bccOpen} aria-label="Copie cachée" onClick={() => setBccOpen((v) => !v)} className={copie(bccOpen)}>Cci</button>
          </span>
        </div>
        {ccOpen && (
          <div className={ligne}>
            <span className={nom}>Cc</span>
            <AddressInput value={cc} onChange={setCc} placeholder="Adresse ou @nom" className={champ} inputMode="email" aria-label="Copie" />
          </div>
        )}
        {bccOpen && (
          <div className={ligne}>
            <span className={nom}>Cci</span>
            <AddressInput value={bcc} onChange={setBcc} placeholder="Invisible pour les autres" className={champ} autoFocus inputMode="email" aria-label="Copie cachée" />
          </div>
        )}
        {showSender ? (
          <SenderLine s={sender} className={cn(ligne, "de-tel")} labelClassName={nom} />
        ) : (
          <div className={ligne}>
            <span className={nom}>De</span>
            <span className="min-w-0 flex-1 truncate text-[15px] text-foreground">{BOX_LABEL[box]}</span>
          </div>
        )}
        {ai.ready && <ClaudeReadyBanner onInsert={ai.insert} onDismiss={ai.dismiss} />}
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder={placeholder}
          aria-label="Ta réponse"
          className="block max-h-80 min-h-[120px] w-full resize-none bg-transparent px-4 py-3.5 text-[16px] leading-relaxed text-foreground outline-none [field-sizing:content] placeholder:text-faint"
        />
        {!sender.unverified && <ApercuSignature html={signature} replie className="px-4 pb-3" />}
        {att.files.length > 0 && <div className="px-4 pb-3"><AttachChips files={att.files} onRemove={att.remove} onRename={att.rename} /></div>}
        {claude && aiOpen && !ai.waiting && <ClaudeConsigne withThread={!!claude.messages?.length} onStart={(c, a) => void ai.start(c, a)} onCopy={(c, a) => void ai.copy(c, a)} onClose={() => setAiOpen(false)} />}
        <div className="flex flex-col gap-2 px-3 pb-3">
          <div className="flex gap-2">
            <AttachButton tuile={tuile} onFiles={(f) => void att.add(f)} total={att.total} />
            {claude && <ClaudeReplyButton tuile={tuile} open={aiOpen} onToggle={() => setAiOpen((v) => !v)} waiting={ai.waiting} onCancel={ai.cancelWait} />}
            <ModelPicker tuile={tuile} vars={modelVars} onPick={(t) => {
              setText((cur) => insertModel(cur, t));
              requestAnimationFrame(() => ref.current?.focus());
            }} />
            {meet && <MeetButton tuile={tuile} onClick={() => setMeetOpen(true)} />}
          </div>
          {/* Rien d'écrit : le bouton ouvre le clavier, il n'est jamais éteint. */}
          <button
            type="button"
            onClick={() => (text.trim() ? submit() : ref.current?.focus())}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-[16px] font-medium text-primary-foreground transition-opacity active:opacity-80"
          >
            <Send className="h-[18px] w-[18px]" /> Envoyer
          </button>
        </div>
        {meetDialog}
      </div>
    );
  }

  if (variant === "card") {
    const line = "flex items-center gap-2 border-b border-border px-3.5 py-1.5";
    const addr = "h-7 min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-faint";
    const seg = (on: boolean) =>
      cn("rounded-full px-2 py-0.5 text-[11.5px] font-semibold transition-colors", on ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground");
    return (
      <div className="overflow-hidden rounded-xl border border-border bg-surface transition-colors focus-within:border-primary">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-3.5 py-2 text-[12.5px]">
          <Reply className="h-4 w-4 shrink-0 text-muted-foreground" />
          {replyAllCc.length > 0 && (
            <div role="group" aria-label="Destinataires" className="flex shrink-0 rounded-full bg-muted p-0.5">
              <button type="button" aria-pressed={!replyAll} onClick={() => setMode(false)} className={seg(!replyAll)}>Répondre</button>
              <button type="button" aria-pressed={replyAll} onClick={() => setMode(true)} className={seg(replyAll)}>
                Répondre à tous
              </button>
            </div>
          )}
          <span className="shrink-0 text-muted-foreground">À :</span>
          {to && <span title={toTitle} className="min-w-0 truncate rounded-md bg-muted px-2 py-0.5 font-medium text-foreground">{to}</span>}
          <span className="flex-1" />
          <button type="button" onClick={() => setCcOpen((v) => !v)} className={cn("shrink-0 rounded px-1 font-medium text-muted-foreground hover:text-foreground", ccOpen && "text-foreground")}>Cc</button>
          <button type="button" onClick={() => setBccOpen((v) => !v)} className={cn("shrink-0 rounded px-1 font-medium text-muted-foreground hover:text-foreground", bccOpen && "text-foreground")}>Cci</button>
        </div>
        {ccOpen && (
          <div className={line}>
            <span className="w-8 shrink-0 text-[12px] text-muted-foreground">Cc</span>
            <AddressInput value={cc} onChange={setCc} placeholder="adresse@exemple.com ou @nom" className={addr} inputMode="email" aria-label="Copie" />
          </div>
        )}
        {bccOpen && (
          <div className={line}>
            <span className="w-8 shrink-0 text-[12px] text-muted-foreground">Cci</span>
            <AddressInput value={bcc} onChange={setBcc} placeholder="Invisible pour les autres : adresse@exemple.com" className={addr} autoFocus inputMode="email" aria-label="Copie cachée" />
          </div>
        )}
        {showSender && <SenderLine s={sender} className={line} labelClassName="w-8 text-[12px]" />}
        {ai.ready && <ClaudeReadyBanner onInsert={ai.insert} onDismiss={ai.dismiss} />}
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
          }}
          rows={3}
          placeholder={placeholder}
          aria-label="Ta réponse"
          className="block max-h-80 min-h-[96px] w-full resize-none bg-transparent px-4 py-3 text-[13px] leading-relaxed text-foreground outline-none [field-sizing:content] placeholder:text-faint"
        />
        {!sender.unverified && <ApercuSignature html={signature} replie className="px-4 pb-3" />}
        {att.files.length > 0 && <div className="px-3.5 pb-2.5"><AttachChips files={att.files} onRemove={att.remove} onRename={att.rename} /></div>}
        {claude && aiOpen && !ai.waiting && <ClaudeConsigne withThread={!!claude.messages?.length} onStart={(c, a) => void ai.start(c, a)} onCopy={(c, a) => void ai.copy(c, a)} onClose={() => setAiOpen(false)} />}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-3.5 py-2 text-[12px] text-muted-foreground">
          <AttachButton onFiles={(f) => void att.add(f)} total={att.total} />
          <BoxChip box={box} prefix="Depuis" />
          {claude && <ClaudeReplyButton open={aiOpen} onToggle={() => setAiOpen((v) => !v)} waiting={ai.waiting} onCancel={ai.cancelWait} />}
          <ModelPicker vars={modelVars} onPick={(text) => {
            setText((cur) => insertModel(cur, text));
            requestAnimationFrame(() => ref.current?.focus());
          }} />
          {meet && <MeetButton onClick={() => setMeetOpen(true)} />}
          <span className="flex-1" />
          <span className="text-faint max-sm:hidden">
            {settings.delaySec ? `annulable ${settings.delaySec} s · ` : ""}⌘↵
          </span>
          <button
            type="button"
            onClick={submit}
            disabled={!text.trim()}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-35"
          >
            <Send className="h-3.5 w-3.5" /> Envoyer
          </button>
        </div>
        {meetDialog}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {ccOpen && (
        <AddressInput value={cc} onChange={setCc} placeholder="Cc : adresse@exemple.com ou @nom" className={field} autoFocus inputMode="email" />
      )}
      {bccOpen && (
        <AddressInput value={bcc} onChange={setBcc} placeholder="Cci (invisible pour les autres) : adresse@exemple.com" className={field} autoFocus inputMode="email" />
      )}
      {showSender && <SenderLine s={sender} className="px-1" />}
      <AttachChips files={att.files} onRemove={att.remove} onRename={att.rename} />
      <div className="flex items-end gap-2 rounded-xl border border-border bg-surface p-1.5 pl-3.5 focus-within:border-primary">
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
          }}
          rows={1}
          placeholder={placeholder}
          className="max-h-48 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-[13px] text-foreground outline-none [field-sizing:content] placeholder:text-faint"
        />
        <button
          type="button"
          onClick={submit}
          disabled={!text.trim()}
          aria-label="Envoyer la réponse"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-30"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
      {!sender.unverified && <ApercuSignature html={signature} replie className="px-1" />}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[12px] text-muted-foreground">
        <button type="button" onClick={() => setCcOpen((v) => !v)} className={cn("font-medium hover:text-foreground", ccOpen && "text-foreground")}>
          Cc
        </button>
        <button type="button" onClick={() => setBccOpen((v) => !v)} className={cn("font-medium hover:text-foreground", bccOpen && "text-foreground")}>
          Cci
        </button>
        <AttachButton onFiles={(f) => void att.add(f)} total={att.total} />
        <BoxChip box={box} prefix="Depuis" />
        <ModelPicker vars={modelVars} onPick={(text) => {
          setText((cur) => insertModel(cur, text));
          requestAnimationFrame(() => ref.current?.focus());
        }} />
        {meet && <MeetButton onClick={() => setMeetOpen(true)} />}
        <span className="text-faint">
          {settings.delaySec ? `annulable ${settings.delaySec} s · ` : ""}⌘↵ pour envoyer
        </span>
      </div>
      {meetDialog}
    </div>
  );
}

// ── Transfert ───────────────────────────────────────────────────────────────
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] ?? c);
const notInline = (a: MailMessage["attachments"][number]) => !(a as typeof a & { inline?: boolean }).inline;

export type ForwardReopen = { message: MailMessage; subject: string; sourceBox?: MailBox; defaultBox: MailBox };

export function ForwardDialog({
  message, subject, defaultBox, sourceBox, onClose, onReopen,
}: {
  message: MailMessage | null; subject: string; defaultBox: MailBox;
  /** Boîte où se trouve le mail d'origine (pour en joindre les pièces jointes). */
  sourceBox?: MailBox;
  onClose: () => void;
  /** Envoi échoué ou annulé : rouvrir la fenêtre avec son contenu. */
  onReopen?: (p: ForwardReopen) => void;
}) {
  if (!message) return null;
  return (
    <ForwardPanel key={message.id} message={message} subject={subject} defaultBox={defaultBox} sourceBox={sourceBox} onClose={onClose} onReopen={onReopen} />
  );
}

function ForwardPanel({
  message, subject, defaultBox, sourceBox, onClose, onReopen,
}: {
  message: MailMessage; subject: string; defaultBox: MailBox; sourceBox?: MailBox;
  onClose: () => void; onReopen?: (p: ForwardReopen) => void;
}) {
  const settings = useMailSettings();
  const key = `fwd:${message.id}`;
  const [d] = useState(() => readDraft<FwdDraft>(key));
  const [to, setTo] = useState(d?.to ?? "");
  const [cc, setCc] = useState(d?.cc ?? "");
  const [bcc, setBcc] = useState(d?.bcc ?? "");
  const [keepOriginal, setKeepOriginal] = useState(d?.keepOriginal ?? true);
  const att = useAttachments();
  const [note, setNote] = useState(d?.note ?? "");
  const [box, setBox] = useState<MailBox>(d?.box ?? defaultBox);
  const sig = settings.signatureOn; // celle des Réglages Mails, d'office
  const signature = sig ? settings.signatureHtml : "";
  const [ask, setAsk] = useState(false);
  const phone = useIosPhone();
  const [copyOpen, setCopyOpen] = useState(!!(d?.cc || d?.bcc));
  useEffect(() => {
    const files = getDraftFiles(key);
    if (files.length) att.setFiles(files);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasContent = !!(to.trim() || cc.trim() || bcc.trim() || note.trim() || att.files.length);
  // Brouillon gardé tant que la fenêtre est ouverte.
  useEffect(() => {
    if (hasContent) writeDraft(key, { to, cc, bcc, note, box, keepOriginal, sig, at: Date.now() } satisfies FwdDraft);
    else if (readDraftRaw<FwdDraft>(key) && !readDraftRaw<FwdDraft>(key)?.sendingAt) writeDraft(key, null);
    setDraftFiles(key, att.files);
  }, [key, hasContent, to, cc, bcc, note, box, keepOriginal, sig, att.files]);

  const requestClose = () => {
    if (!hasContent) {
      writeDraft(key, null);
      return onClose();
    }
    if (ask) return onClose(); // 2ᵉ demande : on garde le brouillon
    setAsk(true);
  };
  useEscape(requestClose);

  // Les pièces jointes d'origine ne sont jointes que si on connaît la boîte du mail.
  const originals = message.attachments.filter(notInline);
  const canKeep = !!sourceBox && originals.length > 0;
  const withOriginal = canKeep && keepOriginal;
  const fwdSubject = /^(tr|fwd?)\s*:/i.test(subject) ? subject : `Tr: ${subject}`;

  const send = () => {
    const dest = parseEmails(to);
    const copy = parseEmails(cc);
    const hidden = parseEmails(bcc);
    if (dest.ok.length !== 1 || dest.bad.length) return toast("Indique une adresse de destinataire valide");
    if (copy.bad.length) return toast(`Adresse en copie invalide : ${copy.bad[0]}`);
    if (hidden.bad.length) return toast(`Adresse en copie cachée invalide : ${hidden.bad[0]}`);
    const header = `<p style="color:#71717a;font-size:12px">---------- Message transféré ----------<br>De : ${esc(message.from)} &lt;${esc(message.fromEmail)}&gt;<br>Date : ${esc(new Date(message.ts).toLocaleString("fr-FR"))}<br>Objet : ${esc(subject)}<br>À : ${esc(message.to)}</p>`;
    const original = message.html || `<pre style="white-space:pre-wrap;font:inherit">${esc(message.text)}</pre>`;
    const html = buildHtml(note, { signature, quoted: header + original });
    const forward = withOriginal ? { box: sourceBox ?? box, messageId: message.id } : undefined;
    const files = att.files;
    writeDraft(key, { to, cc, bcc, note, box, keepOriginal, sig, at: Date.now() } satisfies FwdDraft);
    setDraftFiles(key, files);
    markDraftSending(key);
    const label = `Transfert à ${dest.ok[0]}`;
    const reopen = () => {
      restoreDraft(key);
      onReopen?.({ message, subject, sourceBox, defaultBox });
    };
    scheduleSend(label, settings.delaySec, async () => {
      const r = await sendGmail({ to: dest.ok[0], cc: copy.ok, bcc: hidden.ok, subject: fwdSubject, html, box, source: "manual", attachments: files, forward }, { label });
      if (r.ok) {
        clearSentDraft(key);
        toast("Mail transféré ✓");
      } else {
        toast(sendFailText(r.error));
        reopen();
      }
    }, { onCancel: reopen });
    onClose();
  };

  const origine = (
    <div className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-[12px] text-muted-foreground">
      Message transféré : <span className="font-medium text-foreground">{message.from}</span>, {fmtDay(message.ts)}
      {canKeep ? (
        <label className="mt-1.5 flex cursor-pointer select-none items-center gap-1.5">
          <input type="checkbox" checked={keepOriginal} onChange={(e) => setKeepOriginal(e.target.checked)} className="h-3.5 w-3.5 accent-[var(--color-primary)]" />
          Joindre ses pièces jointes ({originals.map((a) => a.filename).join(", ")})
        </label>
      ) : originals.length > 0 ? (
        <span className="block text-faint">Les pièces jointes d'origine ne sont pas transférées.</span>
      ) : null}
    </div>
  );

  return (
    <Overlay className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClose={requestClose} label="Transférer">
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-border bg-surface shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
          <PenLine className="h-4 w-4 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-foreground">{fwdSubject}</span>
          <button type="button" onClick={requestClose} aria-label="Fermer" className="grid h-8 w-8 place-items-center rounded-full text-faint hover:bg-rowhover hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        {phone ? (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <div className={row}>
              <span className="w-10 shrink-0 text-[12.5px] text-muted-foreground">De</span>
              <BoxPicker value={box} onChange={setBox} />
            </div>
            <div className={row}>
              <span aria-hidden className="w-10 shrink-0 text-[12.5px] text-muted-foreground">À</span>
              <AddressInput value={to} onChange={setTo} placeholder="adresse@exemple.com ou @nom" className={bare} autoFocus inputMode="email" aria-label="Destinataire" />
              <button type="button" onClick={() => setCopyOpen((v) => !v)} aria-expanded={copyOpen}
                className={cn("shrink-0 rounded px-1 text-[12px] font-medium", copyOpen ? "text-foreground" : "text-muted-foreground")}>
                Cc · Cci
              </button>
            </div>
            {copyOpen && (
              <>
                <label className={row}>
                  <span className="w-10 shrink-0 text-[12.5px] text-muted-foreground">Cc</span>
                  <AddressInput value={cc} onChange={setCc} placeholder="Facultatif, @nom pour chercher" className={bare} inputMode="email" aria-label="Copie" />
                </label>
                <label className={row}>
                  <span className="w-10 shrink-0 text-[12.5px] text-muted-foreground">Cci</span>
                  <AddressInput value={bcc} onChange={setBcc} placeholder="Facultatif, invisible pour les autres" className={bare} inputMode="email" aria-label="Copie cachée" />
                </label>
              </>
            )}
            <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ajoute un mot (facultatif)…" aria-label="Message"
              className="block min-h-[96px] w-full shrink-0 resize-none bg-transparent px-4 py-3 text-[13px] leading-relaxed text-foreground outline-none [field-sizing:content] placeholder:text-faint" />
            <div className="space-y-3 px-4 pb-4">
              <ApercuSignature html={signature} />
              {origine}
              <AttachChips files={att.files} onRemove={att.remove} onRename={att.rename} />
            </div>
          </div>
        ) : (
        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          <AddressInput value={to} onChange={setTo} placeholder="À : adresse@exemple.com ou @nom" className={field} autoFocus inputMode="email" aria-label="Destinataire" />
          <div className="grid gap-2.5 sm:grid-cols-2">
            <AddressInput value={cc} onChange={setCc} placeholder="Cc (facultatif) : @nom pour chercher" className={field} inputMode="email" aria-label="Copie" />
            <AddressInput value={bcc} onChange={setBcc} placeholder="Cci (facultatif)" className={field} inputMode="email" aria-label="Copie cachée" />
          </div>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
            }}
            rows={4}
            placeholder="Ajoute un mot (facultatif)…"
            aria-label="Message"
            className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2 text-[13px] text-foreground outline-none placeholder:text-faint focus:border-primary"
          />
          <ApercuSignature html={signature} />
          {origine}
          <AttachChips files={att.files} onRemove={att.remove} onRename={att.rename} />
        </div>
        )}
        {ask ? (
          <KeepDraftBar onKeep={onClose} onDiscard={() => { writeDraft(key, null); onClose(); }} />
        ) : (
          <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-3">
            {!phone && <BoxPicker value={box} onChange={setBox} />}
            <AttachButton onFiles={(f) => void att.add(f)} total={att.total} className="text-[12px] text-muted-foreground" />
            <button type="button" onClick={send}
              className="ml-auto flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40">
              <Send className="h-4 w-4" /> Transférer
            </button>
          </div>
        )}
      </div>
    </Overlay>
  );
}

// ── Nouveau mail libre (n'importe quelle adresse, boîte au choix) ────────────
export function NewMailDialog({
  open, defaultBox, onClose, onSent, onReopen, floating, expandKey, gmailDraft, onGmailDraftDone, prefill,
}: {
  open: boolean; defaultBox: MailBox; onClose: () => void;
  /** Envoyé : destinataire et adresses en copie (ex. noter la prise de contact). */
  onSent?: (p: { to: string; cc: string[] }) => void;
  /**
   * Brouillon Gmail repris (dossier « Brouillons ») : la fenêtre est pré-remplie, ses
   * modifications sont gardées sur cet appareil, et le brouillon est supprimé de Gmail
   * une fois le mail envoyé depuis l'app.
   */
  gmailDraft?: GmailDraftRow | null;
  /** Brouillon Gmail envoyé (et supprimé de Gmail si `deleted`). */
  onGmailDraftDone?: (d: GmailDraftRow, deleted: boolean) => void;
  /** Envoi échoué ou annulé : rouvrir la fenêtre avec son contenu. */
  onReopen?: () => void;
  /**
   * Fenêtre flottante en bas à droite (réductible, sans fond sombre) au lieu de la
   * fenêtre centrée. Ordinateur et tablette seulement : le téléphone garde sa feuille.
   */
  floating?: boolean;
  /** Fenêtre flottante : change à chaque demande d'ouverture (la ré-agrandit si elle est réduite). */
  expandKey?: number;
  /**
   * Mail pré-rempli (page Contacts : « Écrire », « Relancer » ; Facturation : « Envoyer au
   * client », PDF joint). `key` : un brouillon par contact ou par document, gardé sur
   * l'appareil s'il est modifié puis fermé. `attachments` : pièces déjà jointes.
   */
  prefill?: MailPrefill | null;
}) {
  if (!open) return null;
  const key = gmailDraft ? gmailDraftLocalKey(gmailDraft) : prefill ? `contact:${prefill.key}` : NEW_KEY;
  return (
    // Nouvelle préparation du même document (`rev`) : la fenêtre déjà ouverte est refaite.
    <NewMailPanel key={prefill?.rev ? `${key}#${prefill.rev}` : key} draftKey={key} gmailDraft={gmailDraft ?? null} onGmailDraftDone={onGmailDraftDone} prefill={prefill ?? null}
      defaultBox={defaultBox} onClose={onClose} onSent={onSent} onReopen={onReopen} floating={floating} expandKey={expandKey} />
  );
}

const NEW_KEY = "new";

/** Mail pré-rempli d'une fenêtre « Nouveau mail ». */
export type MailPrefill = {
  key: string; to: string; subject?: string; body?: string; attachments?: OutAttachment[];
  /** Boîte d'envoi imposée (facture : partnerships@), sinon la dernière utilisée sur l'appareil. */
  box?: MailBox;
  /**
   * Préparation du contenu à partir d'un document (Facturation : chaque « Envoyer au
   * client ») : une nouvelle valeur refait la fenêtre déjà ouverte avec le nouveau PDF, le
   * nouveau texte et le nouveau destinataire, et un brouillon gardé suit le document corrigé
   * (`rebasePrefillDraft`) ou le signale à relire. Sans `rev` (Contacts) : le brouillon gardé
   * l'emporte, tel quel.
   */
  rev?: number;
  /** Repère au-dessus des champs tant que le destinataire proposé est gardé (adresse devinée, à vérifier). */
  toNote?: string;
  /** Ajouté au message d'un envoi non confirmé (réseau) : ce qui reste à faire s'il est parti quand même. */
  unconfirmedHint?: string;
};
const NO_FILES: OutAttachment[] = [];
/**
 * Pièces jointes d'office d'un mail pré-rempli (PDF d'une facture ou d'un devis) : jamais
 * reprises d'un brouillon gardé, la nouvelle préparation joint le PDF à jour (même si son
 * nom a changé, marque ou créateur corrigé).
 */
const prefillFiles = new WeakSet<OutAttachment>();
/**
 * Pièce d'office renommée à la main → la pièce telle que préparée : son titre est repris
 * quand la même préparation est rouverte (envoi annulé ou échoué), sans la joindre deux fois.
 */
const prefillRenamed = new WeakMap<OutAttachment, OutAttachment>();
/** Mêmes pièces jointes (nom et taille), dans le même ordre. */
const sameFiles = (a: OutAttachment[], b: OutAttachment[]) => a.length === b.length && a.every((f, i) => f.filename === b[i].filename && f.size === b[i].size);

/**
 * Ouvre un PDF joint dans un nouvel onglet (le relire avant d'envoyer). PDF seulement, type
 * imposé : un autre fichier (HTML, SVG) ouvert ici tournerait dans l'origine de l'app.
 */
function openAttachment(f: OutAttachment) {
  if (!isPdfAttachment(f)) return;
  try {
    const bin = atob(f.contentBase64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 120_000);
  } catch {
    toast("Ouverture impossible");
  }
}

/** Boîte du dernier mail envoyé depuis « Nouveau mail » (cet appareil) : proposée d'office la fois suivante. */
const LAST_BOX_KEY = "ttp:mail-last-box";
function lastBox(): MailBox | null {
  try {
    const v = localStorage.getItem(LAST_BOX_KEY);
    return v === "partnerships" || v === "talent" ? v : null;
  } catch {
    return null;
  }
}
function rememberBox(b: MailBox) {
  try {
    localStorage.setItem(LAST_BOX_KEY, b);
  } catch {
    /* stockage indisponible : on garde la boîte par défaut */
  }
}

/** Brouillon Gmail → contenu de la fenêtre (avant toute modification sur l'appareil). */
function gmailSeed(g: GmailDraftRow): Omit<NewDraft, "sig" | "at"> {
  return { ...composerPrefill(g), box: g.box };
}

function NewMailPanel({ draftKey: dkey, gmailDraft, onGmailDraftDone, defaultBox, onClose, onSent, onReopen, floating, expandKey, prefill }: {
  draftKey: string; gmailDraft: GmailDraftRow | null; onGmailDraftDone?: (d: GmailDraftRow, deleted: boolean) => void;
  defaultBox: MailBox; onClose: () => void; onSent?: (p: { to: string; cc: string[] }) => void; onReopen?: () => void; floating?: boolean; expandKey?: number;
  prefill: MailPrefill | null;
}) {
  const settings = useMailSettings();
  // Brouillon Gmail ou mail pré-rempli : la copie modifiée sur cet appareil d'abord, sinon tel quel.
  const [seed] = useState(() =>
    gmailDraft ? gmailSeed(gmailDraft) : prefill ? { to: prefill.to, cc: "", bcc: "", subject: prefill.subject ?? "", body: prefill.body ?? "", box: prefill.box ?? lastBox() ?? defaultBox } : null,
  );
  // Mail pré-rempli dont le texte proposé a changé depuis le brouillon gardé (facture ou devis
  // corrigé) : ce que Marc n'a pas retouché suit le document, le reste est signalé à relire.
  const tracked = !!prefill?.rev && !gmailDraft;
  const [init] = useState(() => {
    const raw = readDraft<NewDraft>(dkey);
    if (!raw || !tracked || !seed) return { local: raw, stale: null as PrefillText | null };
    const old = asPrefillText(raw.seed);
    const r = rebasePrefillDraft({ to: raw.to ?? "", subject: raw.subject ?? "", body: raw.body ?? "" }, old, { to: seed.to, subject: seed.subject, body: seed.body });
    return { local: { ...raw, ...r.text }, stale: r.clean ? null : old };
  });
  const local = init.local;
  // Texte proposé du brouillon tant que Marc n'a pas vu le changement du document (null : rien à relire).
  const [staleSeed, setStaleSeed] = useState<PrefillText | null>(init.stale);
  const seedText: PrefillText | undefined = tracked && seed ? (staleSeed ?? { to: seed.to, subject: seed.subject, body: seed.body }) : undefined;
  const d: Partial<NewDraft> | null = local ?? seed;
  const [to, setTo] = useState(d?.to ?? "");
  const [cc, setCc] = useState(d?.cc ?? "");
  const [bcc, setBcc] = useState(d?.bcc ?? "");
  const [subject, setSubject] = useState(d?.subject ?? "");
  const [body, setBody] = useState(d?.body ?? "");
  const [box, setBox] = useState<MailBox>(() => d?.box ?? lastBox() ?? defaultBox);
  const sig = settings.signatureOn; // celle des Réglages Mails, d'office (ou celle de l'alias choisi)
  const sender = useSender(box, local?.from ?? "");
  const from = sender.from;
  const signature = sig ? senderSignature(sender.sender, settings.signatureHtml) : "";
  const [ask, setAsk] = useState(false);
  // Pièces jointes : celles du mail pré-rempli (le PDF tout juste fabriqué du document), plus
  // celles que Marc a jointes lui-même à ce brouillon (gardées en mémoire), jamais un PDF
  // d'une préparation précédente.
  const [seedFiles] = useState<OutAttachment[]>(() => {
    const files = prefill?.attachments ?? NO_FILES;
    for (const f of files) prefillFiles.add(f);
    return files;
  });
  const att = useAttachments(() => {
    const kept = getDraftFiles(dkey);
    return [...seedFiles.map((f) => kept.find((k) => prefillRenamed.get(k) === f) ?? f), ...kept.filter((f) => !prefillFiles.has(f))];
  });
  // Titre donné à une pièce : une pièce d'office renommée reste une pièce d'office.
  const renameFile = (i: number, titre: string) => {
    const before = att.files[i];
    const renamed = att.rename(i, titre);
    if (!renamed || !prefillFiles.has(before)) return;
    prefillFiles.add(renamed);
    prefillRenamed.set(renamed, prefillRenamed.get(before) ?? before);
  };

  const hasContent = !!(to.trim() || cc.trim() || bcc.trim() || subject.trim() || body.trim() || att.files.length);
  // Brouillon Gmail : une copie locale n'est gardée que s'il a été modifié sur cet appareil.
  const changed = !seed || to !== seed.to || cc !== seed.cc || bcc !== seed.bcc || subject !== seed.subject || body !== seed.body || box !== seed.box || !!from || !sameFiles(att.files, seedFiles);
  const keepLocal = hasContent && changed;
  // Brouillon gardé tant que la fenêtre est ouverte.
  useEffect(() => {
    if (keepLocal) writeDraft(dkey, { to, cc, bcc, subject, body, box, sig, from, seed: seedText, at: Date.now() } satisfies NewDraft);
    else if (readDraftRaw<NewDraft>(dkey) && !readDraftRaw<NewDraft>(dkey)?.sendingAt) writeDraft(dkey, null);
    setDraftFiles(dkey, att.files);
  }, [keepLocal, to, cc, bcc, subject, body, box, sig, from, att.files, staleSeed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fenêtre flottante (pas sur téléphone) : réductible, Cc / Cci repliés par défaut.
  const phone = useIosPhone();
  const float = !!floating && !phone;
  const [min, setMin] = useState(false);
  const [copyOpen, setCopyOpen] = useState(!!(d?.cc || d?.bcc));
  const requestClose = () => {
    // Vide, ou pré-rempli et pas retouché : rien à garder.
    if (!hasContent || (prefill && !changed)) {
      writeDraft(dkey, null);
      return onClose();
    }
    if (gmailDraft) {
      // Le brouillon reste dans Gmail ; les modifications faites ici restent sur cet appareil.
      if (changed) toast("Gardé sur cet appareil");
      return onClose();
    }
    if (ask) return onClose(); // 2ᵉ demande : on garde le brouillon
    setMin(false); // fenêtre flottante réduite : la question doit se voir
    setAsk(true);
  };
  useEffect(() => {
    if (expandKey) setMin(false);
  }, [expandKey]);
  useEscape(() => {
    if (float && min) return; // réduite : Échap ne la ferme pas
    requestClose();
  });

  const send = () => {
    const dest = parseEmails(to);
    const copy = parseEmails(cc);
    const hidden = parseEmails(bcc);
    if (dest.ok.length !== 1 || dest.bad.length) return toast("Écris une adresse valide. Les autres vont en Cc.");
    if (copy.bad.length) return toast(`Adresse en copie invalide : ${copy.bad[0]}`);
    if (hidden.bad.length) return toast(`Adresse en copie cachée invalide : ${hidden.bad[0]}`);
    if (!subject.trim() || !body.trim()) return toast("Objet et message requis");
    if (sender.unverified) return toast(UNVERIFIED_FROM);
    // Alias choisi : sa signature Gmail (comme Gmail), sinon celle des Réglages Mails.
    const alias = sender.sender;
    const html = buildHtml(body, { signature });
    const params = {
      to: dest.ok[0], cc: copy.ok, bcc: hidden.ok, subject: subject.trim(), html, box,
      attachments: att.files, source: "manual", ...(alias ? { from: alias.email } : {}),
    };
    const fromLabel = alias?.email ?? BOX_LABEL[box];
    writeDraft(dkey, { to, cc, bcc, subject, body, box, sig, from, seed: seedText, at: Date.now() } satisfies NewDraft);
    setDraftFiles(dkey, att.files);
    markDraftSending(dkey);
    rememberBox(box);
    const label = `Mail à ${dest.ok[0]}`;
    const reopen = () => {
      restoreDraft(dkey);
      onReopen?.();
    };
    scheduleSend(label, settings.delaySec, async () => {
      // Mail pré-rempli : sa clé suit un envoi échoué, pour qu'un renvoi par « Réessayer » fasse
      // la même chose qu'ici (devis passé « Envoyé », brouillon effacé).
      const r = await sendGmail(params, { label, ...(prefill ? { draftKey: dkey } : {}) });
      if (!r.ok) {
        const hint = r.error === "reseau" && prefill?.unconfirmedHint ? ` ${prefill.unconfirmedHint}` : "";
        toast(`${sendFailText(r.error, r.detail)}${hint}`);
        return reopen();
      }
      clearSentDraft(dkey);
      onSent?.({ to: params.to, cc: params.cc });
      if (!gmailDraft) return toast(`Mail envoyé depuis ${fromLabel} ✓`);
      // Envoyé : le brouillon Gmail part de Brouillons (un échec ne touche pas au mail envoyé).
      const del = await deleteGmailDraft({ id: gmailDraft.draftId, box: gmailDraft.box });
      toast(del.ok
        ? `Mail envoyé depuis ${fromLabel} ✓`
        : "Mail envoyé ✓ Pense à retirer le brouillon.");
      onGmailDraftDone?.(gmailDraft, del.ok);
    }, { onCancel: reopen });
    onClose();
  };

  // Brouillon Gmail : ce que l'app ne reprend pas (pièces jointes, fin d'un texte très long).
  const gmailNotes = gmailDraft
    ? [
        gmailDraft.attachments.length ? `Joins de nouveau : ${gmailDraft.attachments.join(", ")}` : "",
        gmailDraft.bodyCut ? "Texte trop long, coupé. Relis-le avant d'envoyer." : "",
      ].filter(Boolean)
    : [];
  const gmailNote = gmailNotes.length > 0 && (
    <div role="note" className="flex items-start gap-2 border-b border-border bg-muted/50 px-4 py-2 text-[12px] text-muted-foreground">
      <CircleAlert className="mt-px h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1">{gmailNotes.join(" ")}</span>
    </div>
  );
  // Mail pré-rempli : document corrigé depuis le brouillon (« Actualiser » reprend son texte),
  // adresse devinée à vérifier tant qu'elle est gardée.
  const refresh = () => {
    if (!seed) return;
    setTo(seed.to);
    setSubject(seed.subject);
    setBody(seed.body);
    setStaleSeed(null);
  };
  const guessedTo = !!prefill?.toNote && !!to.trim() && to.trim().toLowerCase() === prefill.to.trim().toLowerCase();
  const prefillNotes = [
    staleSeed ? "Le document a changé. Relis tout avant d'envoyer." : "",
    guessedTo ? (prefill?.toNote ?? "") : "",
  ].filter(Boolean);
  const prefillNote = prefillNotes.length > 0 && (
    <div role="note" className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-border bg-muted/50 px-4 py-2 text-[12px] text-muted-foreground">
      <CircleAlert className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1">{prefillNotes.join(" ")}</span>
      {staleSeed && (
        <span className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={refresh} title="Remplacer par le texte du document"
            className="min-h-11 rounded-full px-3 text-[12px] font-semibold text-foreground transition-colors hover:bg-rowhover sm:min-h-7">
            Actualiser
          </button>
          <button type="button" onClick={() => setStaleSeed(null)} aria-label="Masquer" title="Masquer"
            className="grid h-11 w-11 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-foreground sm:h-7 sm:w-7">
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      )}
    </div>
  );
  const title = gmailDraft ? "Brouillon Gmail" : d ? "Brouillon" : "Nouveau message";

  const lignes = (
    <>
      {phone && (
        <div className={row}>
          <span className="w-10 shrink-0 text-[12.5px] text-muted-foreground">De</span>
          <BoxPicker value={box} onChange={setBox} />
        </div>
      )}
      {(!phone || sender.aliases.length > 0 || (sender.unverified && !sender.loading)) && <SenderLine s={sender} className={cn(row, "gap-3")} labelClassName="w-10" />}
      <div className={row}>
        <span aria-hidden className="w-10 shrink-0 text-[12.5px] text-muted-foreground">À</span>
        <AddressInput value={to} onChange={setTo} placeholder="adresse@exemple.com ou @nom" className={bare} autoFocus={!prefill} inputMode="email" aria-label="Destinataire" />
        <button type="button" onClick={() => setCopyOpen((v) => !v)} aria-expanded={copyOpen}
          className={cn("shrink-0 rounded px-1 text-[12px] font-medium hover:text-foreground", copyOpen ? "text-foreground" : "text-muted-foreground")}>
          Cc · Cci
        </button>
      </div>
      {copyOpen && (
        <>
          <label className={row}>
            <span className="w-10 shrink-0 text-[12.5px] text-muted-foreground">Cc</span>
            <AddressInput value={cc} onChange={setCc} placeholder="Facultatif, @nom pour chercher" className={bare} inputMode="email" aria-label="Copie" />
          </label>
          <label className={row}>
            <span className="w-10 shrink-0 text-[12.5px] text-muted-foreground">Cci</span>
            <AddressInput value={bcc} onChange={setBcc} placeholder="Facultatif, invisible pour les autres" className={bare} inputMode="email" aria-label="Copie cachée" />
          </label>
        </>
      )}
      <label className={row}>
        <span className="w-10 shrink-0 text-[12.5px] text-muted-foreground">Objet</span>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} autoFocus={!!prefill && !prefill.subject} placeholder="Objet du mail" className={cn(bare, "font-medium")} aria-label="Objet" />
      </label>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
        }}
        onFocus={(e) => {
          // Mail pré-rempli : curseur après « Bonjour Prénom, ».
          if (prefill) e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length);
        }}
        autoFocus={!!prefill?.subject}
        placeholder="Ton message…"
        aria-label="Message"
        className="block min-h-[160px] w-full flex-1 resize-none [field-sizing:content] sm:min-h-[220px] bg-transparent px-4 py-3 text-[13px] leading-relaxed text-foreground outline-none placeholder:text-faint"
      />
      {!sender.unverified && <ApercuSignature html={signature} className="px-4 pb-4" />}
      {att.files.length > 0 && <div className="px-4 pb-3"><AttachChips files={att.files} onRemove={att.remove} onOpen={(i) => openAttachment(att.files[i])} onRename={renameFile} /></div>}
    </>
  );

  if (float) {
    return createPortal(
      <section
        role="dialog"
        aria-label="Nouveau mail"
        className={cn(
          "fixed bottom-4 right-4 z-[120] flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl shadow-black/15 dark:shadow-black/50",
          min ? "w-[min(340px,calc(100vw-2rem))]" : "max-h-[min(640px,calc(100dvh-2rem))] w-[min(560px,calc(100vw-2rem))]",
        )}
      >
        <div className={cn("flex shrink-0 items-center gap-2 px-4 py-2.5", !min && "border-b border-border")}>
          {min ? (
            <button type="button" onClick={() => setMin(false)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
              <PenLine className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-foreground">{subject.trim() || "Nouveau message"}</span>
            </button>
          ) : (
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-[13px] font-semibold text-foreground">{title}</span>
              <span className="text-[12px] text-muted-foreground">de</span>
              <BoxPicker value={box} onChange={setBox} />
            </div>
          )}
          <button type="button" onClick={() => setMin((v) => !v)} aria-label={min ? "Agrandir" : "Réduire"} title={min ? "Agrandir" : "Réduire"}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
            {min ? <ChevronUp className="h-4 w-4" /> : <Minus className="h-4 w-4" />}
          </button>
          <button type="button" onClick={requestClose} aria-label="Fermer" title="Fermer"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        {!min && (
          <>
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
              {gmailNote}
              {prefillNote}
              {lignes}
            </div>
            {ask ? (
              <KeepDraftBar onKeep={onClose} onDiscard={() => { writeDraft(dkey, null); onClose(); }} />
            ) : (
              <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-4 py-2.5 text-[12px] text-muted-foreground">
                <button type="button" onClick={send}
                  className="flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90">
                  <Send className="h-4 w-4" /> Envoyer
                </button>
                <AttachButton onFiles={(f) => void att.add(f)} total={att.total} />
                <ModelPicker vars={{ marque: brandFromEmail(to.split(/[,;\s]+/)[0]) }} onPick={(text) => setBody((cur) => insertModel(cur, text))} />
                <span className="ml-auto text-faint">{settings.delaySec ? `Annulable ${settings.delaySec} s · ` : ""}⌘↵</span>
              </div>
            )}
          </>
        )}
      </section>,
      document.body,
    );
  }

  return (
    <Overlay className="fixed inset-0 z-[120] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" onClose={requestClose} label="Nouveau mail">
      <div className="flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-2xl border border-border bg-surface shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-border px-5 py-3.5">
          <PenLine className="h-4 w-4 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-foreground">{gmailDraft ? "Brouillon Gmail" : d ? "Nouveau mail · brouillon" : "Nouveau mail"}</span>
          <button type="button" onClick={requestClose} aria-label="Fermer" className="grid h-8 w-8 place-items-center rounded-full text-faint hover:bg-rowhover hover:text-foreground">
            <X className="h-4 w-4" />
          </button>
        </div>
        {gmailNote}
        {prefillNote}
        {phone ? <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{lignes}</div> : (
        <div className="flex-1 space-y-2.5 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
            <span>Envoyer depuis</span>
            <BoxPicker value={box} onChange={setBox} />
          </div>
          <SenderLine s={sender} />
          <AddressInput value={to} onChange={setTo} placeholder="À : adresse@exemple.com ou @nom" className={field} autoFocus={!prefill} inputMode="email" aria-label="Destinataire" />
          <div className="grid gap-2.5 sm:grid-cols-2">
            <AddressInput value={cc} onChange={setCc} placeholder="Cc (facultatif) : @nom pour chercher" className={field} inputMode="email" aria-label="Copie" />
            <AddressInput value={bcc} onChange={setBcc} placeholder="Cci (facultatif)" className={field} inputMode="email" aria-label="Copie cachée" />
          </div>
          <input value={subject} onChange={(e) => setSubject(e.target.value)} autoFocus={!!prefill && !prefill.subject} placeholder="Objet" className={cn(field, "font-medium")} aria-label="Objet" />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
            }}
            onFocus={(e) => {
              if (prefill) e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length);
            }}
            autoFocus={!!prefill?.subject}
            rows={10}
            placeholder="Ton message…"
            aria-label="Message"
            className="w-full resize-y rounded-md border border-border bg-surface px-3 py-2.5 text-[13px] leading-relaxed text-foreground outline-none placeholder:text-faint focus:border-primary"
          />
          {!sender.unverified && <ApercuSignature html={signature} />}
          <AttachChips files={att.files} onRemove={att.remove} onOpen={(i) => openAttachment(att.files[i])} onRename={renameFile} />
        </div>
        )}
        {ask ? (
          <KeepDraftBar onKeep={onClose} onDiscard={() => { writeDraft(dkey, null); onClose(); }} />
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-5 py-3 text-[12px] text-muted-foreground">
            <AttachButton onFiles={(f) => void att.add(f)} total={att.total} label="Joindre un fichier" />
            <ModelPicker vars={{ marque: brandFromEmail(to.split(/[,;\s]+/)[0]) }} onPick={(text) => setBody((cur) => insertModel(cur, text))} />
            <span className="text-faint max-sm:hidden">{settings.delaySec ? `Annulable ${settings.delaySec} s · ` : ""}⌘↵</span>
            <button type="button" onClick={send}
              className="ml-auto flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40">
              <Send className="h-4 w-4" /> Envoyer
            </button>
          </div>
        )}
      </div>
    </Overlay>
  );
}
