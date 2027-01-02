import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BarChart3, Bookmark, CalendarDays, Check, ChevronRight, Heart, MessageCircle, Send, User, X, type LucideIcon } from "@/components/icons";
import { Overlay } from "@/components/mobile/ios-sheet";
import { Accordeon } from "@/components/ui/accordeon";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { TitreFeuille } from "@/components/ui/titre-feuille";
import { toast } from "@/components/ui/toast";
import { adresseProfil, casesStats, MAX_CAPTURES, rangerCaptures, type CaseStats, type EcranStats, type ReseauStats } from "@/lib/capturesStats";
import { useT } from "@/lib/i18n";
import { openExternal } from "@/lib/openLater";
import { cn } from "@/lib/utils";

/*
 * « Envoyer mes stats » : on montre l'écran à capturer au lieu de l'expliquer (Marc, 2 janv. 2027 :
 * « c'est pas parlant »). Un petit téléphone par capture ; on le touche, la capture prend sa place.
 * Les dessins sont les nôtres : le titre de l'écran et ce qu'on y regarde, rien de copié.
 */

type Capture = { fichier: File; url: string };

/** Ce qu'on voit sur l'écran à capturer. Le chiffre qui compte est dans la couleur de l'app. */
function DessinEcran({ ecran }: { ecran: EcranStats }) {
  const t = useT();
  const ligne = (Icone: LucideIcon, l: string) => (
    <div key={l} className="flex items-center gap-[7%]">
      <Icone aria-hidden className="h-[15px] w-[15px] shrink-0 text-foreground" />
      <span className="h-[7px] rounded-full bg-primary" style={{ width: l }} />
    </div>
  );
  const barre = (nom: string, l: string) => (
    <div key={nom} className="flex flex-col gap-[3px]">
      <span className="text-[9px] leading-none text-muted-foreground">{nom}</span>
      <span className="h-[7px] rounded-full bg-primary" style={{ width: l }} />
    </div>
  );
  const anneau = (part: number, centre?: string) => (
    <div className="relative mx-auto aspect-square w-[78%]">
      <svg viewBox="0 0 64 64" aria-hidden className="h-full w-full -rotate-90">
        <circle cx="32" cy="32" r="27" fill="none" strokeWidth="6" className="stroke-foreground/10" />
        <circle cx="32" cy="32" r="27" fill="none" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${part * 169.6} 169.6`} className="stroke-primary" />
      </svg>
      {centre && <span className="absolute inset-0 grid place-items-center text-[15px] font-medium tabular-nums tracking-tight text-foreground">{centre}</span>}
    </div>
  );
  const gris = (l: string) => <span className="block h-[5px] rounded-full bg-foreground/10" style={{ width: l }} />;
  if (ecran === "vues") return <div className="flex flex-col gap-3">{anneau(0.68, "128 K")}<div className="flex flex-col gap-[6px]">{gris("88%")}{gris("62%")}{gris("74%")}</div></div>;
  if (ecran === "interactions") return <div className="flex flex-col gap-[11px]"><span className="text-[17px] font-medium leading-none tabular-nums tracking-tight text-foreground">7,3 K</span>{ligne(Heart, "66%")}{ligne(MessageCircle, "34%")}{ligne(Bookmark, "46%")}{ligne(Send, "24%")}</div>;
  if (ecran === "followers") return (
    <div className="flex flex-col gap-[9px]">
      <span className="text-[17px] font-medium leading-none tabular-nums tracking-tight text-foreground">24,8 K</span>
      {barre("18-24", "54%")}{barre("25-34", "88%")}{barre("35-44", "36%")}
    </div>
  );
  if (ecran === "ensemble") return (
    <div className="flex flex-col gap-3">
      <span className="text-[17px] font-medium leading-none tabular-nums tracking-tight text-foreground">86 K</span>
      <svg viewBox="0 0 80 46" aria-hidden className="w-full overflow-visible"><path d="M2 38 C12 34 16 22 26 25 S42 36 50 20 S68 12 78 5" fill="none" strokeWidth="4" strokeLinecap="round" className="stroke-primary" /></svg>
      <div className="flex flex-col gap-[6px]">{gris("80%")}{gris("56%")}</div>
    </div>
  );
  if (ecran === "public") return <div className="flex flex-col gap-3">{anneau(0.58, "58 %")}<div className="flex flex-col gap-[7px]">{barre("18-24", "82%")}{barre("25-34", "50%")}</div></div>;
  return (
    <div className="flex flex-col items-center gap-2 pt-2">
      <BarChart3 aria-hidden className="h-8 w-8 text-primary" />
      <div className="mt-1 flex w-full flex-col items-center gap-[6px]">{gris("70%")}{gris("48%")}</div>
      <span className="sr-only">{t("Statistiques")}</span>
    </div>
  );
}

function CaseCapture({ c, capture, onChoisir, onRetirer }: { c: CaseStats; capture?: Capture; onChoisir: () => void; onRetirer: () => void }) {
  const t = useT();
  // Une photo que le navigateur ne sait pas dessiner (HEIC sur un ordinateur) : son nom à la place.
  const [illisible, setIllisible] = useState<string | null>(null);
  return (
    <div className="relative w-[calc((100%-28px)/3)] min-w-0 md:w-[calc((100%-40px)/3)]">
      <button type="button" onClick={onChoisir} aria-label={capture ? t("Changer la capture : {nom}", { nom: t(c.nom) }) : t("Ajouter la capture : {nom}", { nom: t(c.nom) })} className="flex w-full flex-col items-center gap-2.5 text-center">
        <span className={cn("relative block aspect-[9/16] w-full overflow-hidden rounded-[20px] bg-surface text-left", capture ? "shadow-[0_0_0_2px_var(--pill-ok)]" : "shadow-[0_0_0_1.5px_color-mix(in_srgb,var(--foreground)_22%,transparent)]")}>
          {capture ? (
            illisible === capture.url ? (
              <span className="grid h-full place-items-center break-all p-3 text-center text-[12px] text-muted-foreground">{capture.fichier.name}</span>
            ) : (
              <img src={capture.url} alt="" onError={() => setIllisible(capture.url)} className="h-full w-full object-cover object-top" />
            )
          ) : (
            <span aria-hidden className="flex h-full flex-col px-[11%] pt-[9%]">
              <span className="mx-auto h-[4px] w-[26%] rounded-full bg-foreground/15" />
              <span className="-mx-[9%] mb-[13%] mt-[9%] block truncate text-center text-[11px] font-medium tracking-[-0.02em] text-foreground">{t(c.nom)}</span>
              <DessinEcran ecran={c.ecran} />
            </span>
          )}
          {capture && (
            <span aria-hidden className="absolute bottom-2 right-2 grid h-7 w-7 place-items-center rounded-full bg-[var(--pill-ok)] text-white">
              <Check className="h-4 w-4" />
            </span>
          )}
        </span>
        <span className="rounded-full border border-border bg-surface px-3.5 py-1.5 text-[14px] leading-tight text-foreground">{capture ? t("Changer") : t("Ajouter")}</span>
      </button>
      {capture && (
        <button type="button" onClick={onRetirer} aria-label={t("Retirer la capture : {nom}", { nom: t(c.nom) })} className="absolute -right-1.5 -top-1.5 grid h-11 w-11 place-items-center">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-[var(--background)] text-foreground shadow-[0_0_0_1px_var(--border),0_2px_6px_rgb(0_0_0/0.2)]"><X className="h-4 w-4" /></span>
        </button>
      )}
    </div>
  );
}

/** Le chemin jusqu'aux écrans : trois ronds reliés, qu'on lit sans phrase. */
function Chemin({ periode }: { periode: string }) {
  const t = useT();
  const etapes: [LucideIcon, string][] = [[User, t("Ton profil")], [BarChart3, t("Statistiques")], [CalendarDays, periode]];
  return (
    <ol className="flex items-start justify-between">
      {etapes.map(([Icone, nom], i) => (
        <li key={nom} className="contents">
          {i > 0 && <ChevronRight aria-hidden className="mt-[15px] h-4 w-4 shrink-0 text-faint" />}
          <span className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <span className="grid h-[46px] w-[46px] place-items-center rounded-full border border-border bg-surface text-foreground"><Icone aria-hidden className="h-[21px] w-[21px]" /></span>
            <span className="text-center text-[13px] leading-tight text-foreground">{nom}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function EnvoiStats({ open, onClose, envoi, dejaEnvoye, tiktokConnecte, comptes, onEnvoyer, children }: {
  open: boolean;
  onClose: () => void;
  envoi: boolean;
  /** Ses captures du mois sont déjà parties. */
  dejaEnvoye: boolean;
  tiktokConnecte: boolean;
  comptes: { instagram?: string | null; tiktok?: string | null };
  /** Vrai si au moins une capture est partie : la fenêtre se vide. */
  onEnvoyer: (fichiers: File[]) => Promise<boolean>;
  /** Cartes de connexion des réseaux, quand l'agence les ouvre. */
  children?: ReactNode;
}) {
  const t = useT();
  const cases = useMemo(() => casesStats(tiktokConnecte), [tiktokConnecte]);
  const reseaux = useMemo(() => [...new Set(cases.map((c) => c.reseau))], [cases]);
  const [reseau, setReseau] = useState<ReseauStats>("instagram");
  const [captures, setCaptures] = useState<Record<string, Capture>>({});
  const champ = useRef<HTMLInputElement>(null);
  const depart = useRef<string | null>(null);
  // Les images choisies restent en mémoire tant que la fenêtre existe ; libérées au départ.
  const ref = useRef(captures);
  useEffect(() => { ref.current = captures; }, [captures]);
  useEffect(() => () => Object.values(ref.current).forEach((c) => URL.revokeObjectURL(c.url)), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;

  const n = cases.filter((c) => captures[c.id]).length;
  const choisir = (id: string | null) => { depart.current = id; champ.current?.click(); };
  const ajouter = (liste: FileList | null) => {
    const fichiers = Array.from(liste ?? []);
    const { rangees, refusees } = rangerCaptures(cases, new Set(Object.keys(captures)), depart.current, fichiers);
    if (refusees > 0) toast(t("{n} images au plus par envoi", { n: MAX_CAPTURES }));
    if (!rangees.length) return;
    const suite = { ...captures };
    for (const { id, fichier } of rangees) {
      if (suite[id]) URL.revokeObjectURL(suite[id].url);
      suite[id] = { fichier, url: URL.createObjectURL(fichier) };
    }
    setCaptures(suite);
  };
  const retirer = (id: string) => {
    const { [id]: partie, ...reste } = captures;
    if (partie) URL.revokeObjectURL(partie.url);
    setCaptures(reste);
  };
  const envoyer = async () => {
    if (!n) return choisir(cases.find((c) => c.reseau === reseau && !captures[c.id])?.id ?? null);
    if (!(await onEnvoyer(cases.flatMap((c) => captures[c.id]?.fichier ?? [])))) return;
    Object.values(captures).forEach((c) => URL.revokeObjectURL(c.url));
    setCaptures({});
  };

  const ici = cases.filter((c) => c.reseau === reseau);
  const profil = adresseProfil(reseau, reseau === "autre" ? null : comptes[reseau]);
  const nomReseau = { instagram: "Instagram", tiktok: "TikTok", autre: t("Autre") };
  return (
    <Overlay className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4" onClose={onClose} label={t("Envoyer mes stats")}>
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <input ref={champ} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { ajouter(e.target.files); e.target.value = ""; }} />
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-8 md:px-7 md:pt-7">
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <TitreFeuille>{t("Mes stats")}</TitreFeuille>
              <p className="mt-2 text-[15px] leading-snug text-muted-foreground">{dejaEnvoye ? t("Déjà envoyées ce mois-ci. Tu peux en ajouter.") : t("Tes captures, une fois par mois.")}</p>
            </div>
            <button type="button" onClick={onClose} aria-label={t("Fermer")} className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground"><X className="h-5 w-5" /></button>
          </div>
          {children && <div className="mt-5">{children}</div>}

          <div role="group" aria-label={t("Réseau")} className="mt-5 flex gap-2">
            {reseaux.map((r) => {
              const total = cases.filter((c) => c.reseau === r).length, faits = cases.filter((c) => c.reseau === r && captures[c.id]).length;
              return (
                <button key={r} type="button" aria-pressed={reseau === r} onClick={() => setReseau(r)} className={cn("flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full border px-3.5 text-[15px]", reseau === r ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-surface text-foreground")}>
                  {r !== "autre" && <PlatformIcon platform={r} className="h-[18px] w-[18px]" />}
                  {nomReseau[r]}
                  {faits > 0 && <span className="text-[13px] tabular-nums opacity-80">{r === "autre" ? faits : `${faits}/${total}`}</span>}
                </button>
              );
            })}
          </div>

          <div className="mt-6 flex min-h-[68px] flex-col justify-center">
            {reseau === "autre" ? (
              <p className="text-balance text-center text-[15px] leading-snug text-foreground">{t("YouTube, Snapchat : l'écran de tes statistiques du mois.")}</p>
            ) : (
              <Chemin periode={reseau === "instagram" ? t("30 jours") : t("28 jours")} />
            )}
          </div>

          <div className="mt-6 flex justify-center gap-3.5 md:gap-5">
            {ici.map((c) => <CaseCapture key={c.id} c={c} capture={captures[c.id]} onChoisir={() => choisir(c.id)} onRetirer={() => retirer(c.id)} />)}
          </div>

          {/* Gardé à sa place sur les autres réseaux : la fenêtre ne change pas de hauteur. */}
          <div className={cn("mt-6", reseau !== "instagram" && "invisible")} inert={reseau !== "instagram"}>
            <Accordeon
              lignes={[{ cle: "edits", titre: t("Plus rapide avec l'app Edits"), contenu: t("Ouvre Edits, l'app d'Instagram. Va dans Statistiques, en bas à droite. Touche Partager : ta capture est prête.") }]}
            />
          </div>
        </div>
        <div className="flex gap-2.5 border-t border-border px-5 pb-5 pt-4 md:px-7">
          {/* D'abord l'app du réseau, pour faire les captures ; dès qu'il y en a une, on l'envoie. */}
          {profil && (
            <button type="button" onClick={() => openExternal(profil)} className={cn("h-[50px] whitespace-nowrap rounded-full px-4 text-[16px]", n ? "shrink-0 border border-border bg-surface text-foreground" : "min-w-0 flex-1 bg-primary font-medium text-primary-foreground")}>
              {t("Ouvrir {reseau}", { reseau: nomReseau[reseau] })}
            </button>
          )}
          {(n > 0 || !profil) && (
            <button type="button" onClick={() => void envoyer()} disabled={envoi} className="h-[50px] min-w-0 flex-1 whitespace-nowrap rounded-full bg-primary px-3 text-[16px] font-medium text-primary-foreground disabled:opacity-50">
              {envoi ? t("Envoi en cours…") : n === 0 ? t("Choisir") : n === 1 ? t("Envoyer 1 capture") : t("Envoyer {n} captures", { n })}
            </button>
          )}
        </div>
      </div>
    </Overlay>
  );
}
