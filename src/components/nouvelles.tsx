import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { FeuilleFormulaire, TextAreaField, TextField } from "@/components/ui/form";
import { Overlay, useIosPhone } from "@/components/mobile/ios-sheet";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { CalendarDays, ChevronRight, X } from "@/components/icons";
import { BlocAccueil } from "@/components/accueil-iphone";
import { estMiseEnPageIphone } from "@/lib/appNative";
import { toast } from "@/components/ui/toast";
import { useLocale, useT } from "@/lib/i18n";
import { fmtDay, fmtDayTime, fmtTime, fmtDepuis } from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { cn, titleCase } from "@/lib/utils";
import { TONE_TEXT } from "@/lib/statusTone";
import { ETATS_NOUVELLE, absenceValide, descriptionAbsence, ecrireNouvelle, lireNouvelle, rangerNouvelles, type EtatNouvelle, type Nouvelle } from "@/lib/nouvelles";
import { envoyerNouvelle, useNouvelles } from "@/lib/nouvellesDb";
import { dbInsert } from "@/lib/db";
import { TexteRepliable } from "@/components/ui/texte-repliable";

/*
 * « Donner des nouvelles » (Marc, 29/12/2026) : le créateur dit où il en est en deux touches, sans
 * chercher où l'écrire. L'agence le lit sur son accueil et dans la fiche du créateur, et lui répond ;
 * Alfred lit le même fil (docs/ARCHITECTURE.md, table `messages`).
 */

/** Aujourd'hui : l'heure ; avant : la durée. */
const quand = (iso: string) => (fmtDay(iso) === fmtDay(new Date()) ? fmtTime(iso) : fmtDepuis(iso));

function Choix({ on, onClick, large, children }: { on: boolean; onClick: () => void; /** Seul sur sa ligne. */ large?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={() => {
        haptic("touche");
        onClick();
      }}
      className={cn("min-h-11 rounded-full px-4 py-2 text-center text-[14px] transition-colors", large && "col-span-2", on ? "bg-primary text-primary-foreground" : "bg-surface text-foreground")}
    >
      {children}
    </button>
  );
}

/** Feuille d'iOS sur téléphone, fenêtre au milieu sur ordinateur : même contenu. */
export function Fenetre({ title, submitLabel, disabled, onClose, onSubmit, children }: { title: string; submitLabel: string; disabled: boolean; onClose: () => void; onSubmit: (e: FormEvent) => void; children: ReactNode }) {
  const ios = useIosPhone();
  const t = useT();
  if (ios) return <FeuilleFormulaire title={title} onClose={onClose} onSubmit={onSubmit} submitLabel={submitLabel} disabled={disabled}>{children}</FeuilleFormulaire>;
  return (
    <Overlay className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClose={onClose}>
      <form role="dialog" aria-modal="true" aria-label={title} onSubmit={onSubmit} onClick={(e) => e.stopPropagation()} className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-[20px] border border-border bg-panel p-5 shadow-card">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[17px] font-medium text-foreground">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("Fermer")} className="grid h-9 w-9 place-items-center rounded-[12px] text-muted-foreground hover:bg-rowhover hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex flex-col gap-3.5">{children}</div>
        <button type="submit" disabled={disabled} className="mt-5 h-11 w-full rounded-[14px] bg-primary text-[14px] font-medium text-primary-foreground disabled:opacity-40">{submitLabel}</button>
      </form>
    </Overlay>
  );
}

/** Côté créateur. `depart` : ce qui est déjà choisi (la collab ouverte, l'état touché sur l'accueil). */
export function FenetreNouvelles({ creator, sujets, depart, onClose, onEnvoye }: {
  creator: string; sujets: string[]; depart: { sujet?: string | null; etat?: EtatNouvelle | null }; onClose: () => void; onEnvoye: () => void;
}) {
  const t = useT();
  const [sujet, setSujet] = useState<string | null>(depart.sujet ?? (sujets.length === 1 ? sujets[0] : null));
  const [etat, setEtat] = useState<EtatNouvelle | null>(depart.etat ?? null);
  const [texte, setTexte] = useState("");
  const [du, setDu] = useState("");
  const [au, setAu] = useState("");
  const [busy, setBusy] = useState(false);
  const absent = etat === "absent";
  const incomplet = absent ? !absenceValide(du, au) : !etat && !texte.trim();
  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || incomplet) return;
    setBusy(true);
    const fin = au && au !== du ? au : null;
    const dates = absent ? (fin ? `Du ${fmtDay(du)} au ${fmtDay(fin)}` : `Le ${fmtDay(du)}`) : ""; // en français : l'agence et Alfred le lisent
    const ok = await envoyerNouvelle(creator, "createur", ecrireNouvelle({ sujet: absent ? null : sujet, etat, texte: [dates, texte.trim()].filter(Boolean).join(" : ") }));
    // Une absence va aussi dans le planning : c'est là que l'agence regarde avant de caler un tournage.
    const note = ok && absent
      ? await dbInsert("events", { day: Number(du.slice(8)) || 1, date: du, time: "—", title: `${titleCase(creator).split(" ")[0]} : absence${fin ? ` jusqu'au ${fmtDay(fin)}` : ""}`, type: "event", who: creator, description: descriptionAbsence(du, fin, texte) || null, source: "creator" })
      : null;
    setBusy(false);
    if (!ok) return toast(t("Ça n'a pas marché. Réessaie dans un instant."));
    haptic("succes");
    toast(note ? t("C'est envoyé, et noté dans ton planning ✓") : t("C'est envoyé, ton agence est prévenue ✓"));
    onEnvoye();
    onClose();
  };
  return (
    <Fenetre title={t("Donner des nouvelles")} submitLabel={t("Envoyer")} disabled={busy || incomplet} onClose={onClose} onSubmit={envoyer}>
      {sujets.length > 0 && !absent && (
        <div role="group" aria-label={t("Pour quelle collab ?")}>
          <p className="mb-2 text-[13px] text-muted-foreground">{t("Pour quelle collab ?")}</p>
          <div className="flex flex-wrap gap-2">
            {sujets.map((s) => <Choix key={s} on={sujet === s} onClick={() => setSujet(sujet === s ? null : s)}>{s}</Choix>)}
          </div>
        </div>
      )}
      <div role="group" aria-label={t("Où en es-tu ?")}>
        <p className="mb-2 text-[13px] text-muted-foreground">{t("Où en es-tu ?")}</p>
        <div className="grid grid-cols-2 gap-2">
          {ETATS_NOUVELLE.map((e) => <Choix key={e.id} large={e.id === "absent"} on={etat === e.id} onClick={() => setEtat(etat === e.id ? null : e.id)}>{t(e.choix)}</Choix>)}
        </div>
      </div>
      {absent && (
        <>
          <TextField label={t("À partir du")} type="date" icon={CalendarDays} value={du} onChange={setDu} />
          <TextField label={t("Jusqu'au")} type="date" icon={CalendarDays} value={au} onChange={setAu} />
        </>
      )}
      <TextAreaField label={t("Un mot en plus (facultatif)")} value={texte} onChange={setTexte} placeholder={t("Écris, ou dicte avec le micro du clavier")} />
    </Fenetre>
  );
}

/** Accueil et page d'une collab, côté créateur : les réponses rapides, et le dernier échange. */
export function CarteNouvelles({ titre, dernier, onChoisir }: { titre: string; dernier: Nouvelle | null; onChoisir: (etat: EtatNouvelle | null) => void }) {
  const t = useT();
  const locale = useLocale();
  const lu = dernier ? lireNouvelle(dernier.body) : null;
  const reponse = dernier?.sender === "agence";
  const telephone = useIosPhone();
  const echange = dernier && lu && (
    <p className="mt-1.5 text-[14px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
      <span className={reponse ? "text-foreground" : undefined}>{reponse ? t("Ton agence") : t("Toi")}</span>
      {`, ${fmtDayTime(dernier.created_at, locale)} : ${reponse ? dernier.body : [lu.sujet, lu.etat ? t(ETATS_NOUVELLE.find((e) => e.id === lu.etat)!.choix) : "", lu.texte].filter(Boolean).join(" · ")}`}
    </p>
  );
  // Téléphone : quatre réponses toutes prêtes sur une ligne. Les carrés avec icône sont pour les actions du haut
  // de la fiche : deux rangées de carrés se faisaient concurrence (31/12/2026).
  if (telephone)
    return (
      <section aria-label={titre} data-objet="nouvelles">
        <h2 className="px-1 text-[17px] font-medium leading-tight text-foreground">{titre}</h2>
        {echange && <div className="px-1 iphone:px-0">{echange}</div>}
        <div className={cn("flex gap-1.5", echange && "mt-3")}>
          {([["avance", t("Ça avance")], ["tourne", t("C'est tourné")], ["question", t("Question"), t("J'ai une question")], [null, t("Autre"), t("Autre chose")]] as [EtatNouvelle | null, string, string?][]).map(([etat, mot, nom]) => (
            <button key={mot} type="button" aria-label={nom} onClick={() => onChoisir(etat)} className="h-11 min-w-0 flex-auto truncate rounded-full bg-surface px-2.5! text-[14px] text-foreground transition-opacity active:opacity-60">{mot}</button>
          ))}
        </div>
      </section>
    );
  return (
    <section aria-label={titre} data-objet="nouvelles" className="rounded-[20px] border border-border bg-surface p-4 shadow-card">
      <h2 className="text-[17px] font-medium leading-tight text-foreground">{titre}</h2>
      {echange}
      <div className="mt-3 grid grid-cols-2 gap-2">
        {(["avance", "tourne", "question"] as const).map((id) => (
          <button key={id} type="button" onClick={() => onChoisir(id)} className="h-11 truncate rounded-full bg-field px-3 text-[14px] text-foreground">
            {t(ETATS_NOUVELLE.find((e) => e.id === id)!.choix)}
          </button>
        ))}
        <button type="button" onClick={() => onChoisir(null)} className="h-11 truncate rounded-full bg-field px-3 text-[14px] text-primary">{t("Autre chose")}</button>
      </div>
    </section>
  );
}

/** Côté agence : le fil d'un créateur et la réponse. */
export function FenetreFilNouvelles({ creator, onClose, onRepondu }: { creator: string; onClose: () => void; onRepondu?: () => void }) {
  const { liste, relire } = useNouvelles(creator);
  const [texte, setTexte] = useState("");
  const [busy, setBusy] = useState(false);
  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !texte.trim()) return;
    setBusy(true);
    const ok = await envoyerNouvelle(creator, "agence", texte.trim().slice(0, 2000));
    setBusy(false);
    if (!ok) return toast("Ça n'a pas marché. Réessaie dans un instant.");
    haptic("succes");
    toast(`Réponse envoyée à ${titleCase(creator).split(" ")[0]} ✓`);
    setTexte("");
    relire();
    onRepondu?.();
    onClose();
  };
  return (
    <Fenetre title={titleCase(creator)} submitLabel="Répondre" disabled={busy || !texte.trim()} onClose={onClose} onSubmit={envoyer}>
      {liste.length === 0 && <p className="py-4 text-center text-[14px] text-muted-foreground">Aucune nouvelle pour l'instant.</p>}
      {[...liste].slice(0, 12).reverse().map((n) => (
        <div key={n.id} className={cn("max-w-[86%] rounded-[18px] px-3.5 py-2.5", n.sender === "agence" ? "self-end bg-primary text-primary-foreground" : "self-start bg-surface text-foreground")}>
          <TexteRepliable lignes={5} className="text-[14px] leading-snug">{n.body}</TexteRepliable>
          <p className={cn("mt-1 text-[12px]", n.sender === "agence" ? "opacity-80" : "text-muted-foreground")}>{fmtDayTime(n.created_at)}</p>
        </div>
      ))}
      <TextAreaField label="Ta réponse" value={texte} onChange={setTexte} placeholder={`Écrire à ${titleCase(creator).split(" ")[0]}…`} />
    </Fenetre>
  );
}

/** Accueil de l'agence : ce que les créateurs ont dit, ceux qui attendent une réponse d'abord. */
export function NouvellesEquipe({ creators }: { creators: { name: string; photo_url?: string | null }[] }) {
  const { liste, relire } = useNouvelles();
  const [ouvert, setOuvert] = useState<string | null>(null);
  const fils = useMemo(() => rangerNouvelles(liste), [liste]);
  const [tout, setTout] = useState(false);
  useEffect(() => setTout(false), [fils.length]);
  if (!fils.length) return null;
  const montres = tout ? fils : fils.slice(0, 4);
  return (
    <section aria-label="Nouvelles des créateurs" className="mb-6 overflow-hidden rounded-[20px] border border-border bg-surface shadow-card">
      <div className="flex items-baseline justify-between gap-3 px-4 py-3 sm:px-5">
        <h2 className="text-[17px] font-medium leading-tight text-foreground">Nouvelles des créateurs</h2>
        <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{fils.length}</span>
      </div>
      <div className="lignes divide-y divide-border">
        {montres.map((f) => (
          <button key={f.creator} type="button" onClick={() => setOuvert(f.creator)} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-rowhover sm:px-5">
            <CreatorAvatar name={f.creator} photoUrl={creators.find((c) => c.name === f.creator)?.photo_url} className="h-9 w-9 shrink-0 rounded-[12px] text-[12px]" />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[14px] text-foreground">{titleCase(f.creator)}</span>
                <span className={cn("shrink-0 text-[12px] tabular-nums", f.attend ? TONE_TEXT.wait : "text-muted-foreground")}>{f.attend ? "Attend ta réponse" : quand(f.derniere.created_at)}</span>
              </span>
              <span className="line-clamp-2 text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">{f.derniere.body}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-faint" />
          </button>
        ))}
      </div>
      {fils.length > montres.length && (
        <button type="button" onClick={() => setTout(true)} className="h-11 w-full border-t border-border text-[14px] text-primary">Tout voir</button>
      )}
      {ouvert && <FenetreFilNouvelles creator={ouvert} onClose={() => setOuvert(null)} onRepondu={relire} />}
    </section>
  );
}

/** Fiche d'un créateur : son dernier mot, et le fil à ouvrir. */
export function SesNouvelles({ creator }: { creator: string }) {
  const { liste, relire } = useNouvelles(creator);
  const [ouvert, setOuvert] = useState(false);
  const n = liste[0];
  // App iPhone : une ligne qui ouvre le fil. Sans nouvelle, rien : « Écrire » est déjà sous son nom.
  if (estMiseEnPageIphone())
    return (
      <>
        {n && (
          <BlocAccueil titre="Ses nouvelles">
            <button type="button" data-haptic="nav" onClick={() => setOuvert(true)} className="w-full rounded-[20px] bg-surface px-4 py-3.5 text-left transition-colors active:bg-muted">
              <span className="line-clamp-4 text-[15px] leading-snug text-foreground [overflow-wrap:anywhere]">{n.body}</span>
              <span className="mt-1.5 flex items-center justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate text-muted-foreground">{n.sender === "agence" ? "L'agence" : titleCase(creator).split(" ")[0]} · {quand(n.created_at)}</span>
                {n.sender === "createur" && <span className="shrink-0 text-primary">Répondre</span>}
              </span>
            </button>
          </BlocAccueil>
        )}
        {ouvert && <FenetreFilNouvelles creator={creator} onClose={() => setOuvert(false)} onRepondu={relire} />}
      </>
    );
  return (
    <section aria-label="Ses nouvelles" className="rounded-[20px] border border-border bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-medium leading-tight text-foreground">Ses nouvelles</h2>
        <button type="button" onClick={() => setOuvert(true)} className="-my-2 h-11 shrink-0 text-[14px] text-primary">{n?.sender === "createur" ? "Répondre" : "Écrire"}</button>
      </div>
      <p className="mt-1.5 text-[14px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
        {n ? `${n.sender === "agence" ? "L'agence" : titleCase(creator).split(" ")[0]}, ${fmtDayTime(n.created_at)} : ${n.body}` : "Aucune"}
      </p>
      {ouvert && <FenetreFilNouvelles creator={creator} onClose={() => setOuvert(false)} onRepondu={relire} />}
    </section>
  );
}
