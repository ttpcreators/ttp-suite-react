import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ImagePlus, Plus, Trash2, Video } from "@/components/icons";
import { SelectField, TextAreaField, TextField } from "@/components/ui/form";
import { Spin } from "@/components/ui/loader";
import { toast } from "@/components/ui/toast";
import { deposerMedia } from "@/lib/pagesVenteDb";
import { cn } from "@/lib/utils";
import type { ChiffrePage, Idee, PagePublique, Temps } from "../../supabase/functions/_shared/pageVente.ts";
import { languePage, type LanguePage } from "../../supabase/functions/_shared/pageVenteLangue.ts";
import { TitreChamp } from "@/components/ui/titre-champ";

/* Briques de l'éditeur des pages de vente : blocs repliables, listes, images et aperçu. */

export const PETIT = "flex min-h-11 items-center gap-1.5 rounded-full bg-field px-4 text-[14px] font-semibold text-foreground transition-colors hover:bg-rowhover disabled:opacity-50";

/** Un bloc de la page, replié par défaut. */
export function Bloc({ titre, resume, ouvert, children }: { titre: string; resume?: string; ouvert?: boolean; children: ReactNode }) {
  const [on, setOn] = useState(!!ouvert);
  return (
    <section className="rounded-[24px] bg-surface">
      <button type="button" aria-expanded={on} onClick={() => setOn(!on)} className="flex min-h-14 w-full items-center gap-3 rounded-[24px] px-5 py-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold text-foreground">{titre}</span>
          {!on && resume && <span className="block truncate text-[13px] text-muted-foreground">{resume}</span>}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", on && "rotate-180")} />
      </button>
      {on && <div className="flex flex-col gap-4 px-5 pb-5">{children}</div>}
    </section>
  );
}

export const Rang = ({ children }: { children: ReactNode }) => <div className="flex flex-col gap-3 sm:flex-row">{children}</div>;

/** Le titre d'un bloc de la page : une partie fine, une partie grasse. */
export function DeuxTitres({ label, v, onChange }: { label: string; v: { fin: string; gras: string }; onChange: (v: { fin: string; gras: string }) => void }) {
  return (
    <Rang>
      <TextField label={`${label}, partie fine`} value={v.fin} onChange={(fin) => onChange({ fin, gras: v.gras })} />
      <TextField label="Partie grasse" value={v.gras} onChange={(gras) => onChange({ fin: v.fin, gras })} />
    </Rang>
  );
}

/** Une image ou une vidéo de la page : la choisir, la remplacer, la retirer. */
export function Media({ label, genre, url, onChange }: { label: string; genre: "image" | "video"; url: string; onChange: (url: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const Icone = genre === "image" ? ImagePlus : Video;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <button type="button" disabled={busy} onClick={() => ref.current?.click()} aria-label={url ? `Remplacer : ${label}` : `Choisir : ${label}`}
        className="grid h-16 w-12 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-field text-muted-foreground transition-colors hover:bg-rowhover">
        {busy ? <Spin size={16} /> : url ? (genre === "image" ? <img src={url} alt="" className="h-full w-full object-cover" /> : <video src={url} muted playsInline preload="metadata" className="h-full w-full object-cover" />) : <Icone className="h-4 w-4" />}
      </button>
      <span className="min-w-0 flex-1">
        <span className="block text-[12px] font-medium text-muted-foreground">{label}</span>
        <span className="flex gap-3">
          <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="min-h-11 text-[14px] font-semibold text-primary sm:min-h-8">{url ? "Remplacer" : "Choisir"}</button>
          {url && <button type="button" onClick={() => onChange("")} className="min-h-11 text-[14px] font-medium text-muted-foreground hover:text-foreground sm:min-h-8">Retirer</button>}
        </span>
      </span>
      <input ref={ref} type="file" className="hidden" accept={genre === "image" ? "image/*,.heic,.heif" : "video/mp4"}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          const r = await deposerMedia(f, genre);
          setBusy(false);
          if ("refus" in r) toast(r.refus);
          else onChange(r.url);
        }} />
    </div>
  );
}

/** Une liste qu'on allonge, réordonne et raccourcit. */
export function Liste<T>({ items, max, onChange, neuf, ajouter, nom, children }: {
  items: T[]; max: number; onChange: (l: T[]) => void; neuf: () => T; ajouter: string; nom: (x: T, i: number) => string; children: (x: T, set: (x: T) => void, i: number) => ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      {items.map((x, i) => (
        <div key={i} className="flex flex-col gap-3 rounded-[20px] bg-panel p-4">
          <div className="flex items-center gap-1">
            <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-foreground">{nom(x, i)}</span>
            {i > 0 && (
              <button type="button" aria-label={`Monter ${nom(x, i)}`} title="Monter" onClick={() => onChange(items.map((y, k) => (k === i - 1 ? x : k === i ? items[i - 1] : y)))} className="grid h-11 w-11 place-items-center rounded-full text-muted-foreground hover:bg-rowhover sm:h-9 sm:w-9">
                <ChevronDown className="h-4 w-4 rotate-180" />
              </button>
            )}
            <button type="button" aria-label={`Retirer ${nom(x, i)}`} title="Retirer" onClick={() => onChange(items.filter((_, k) => k !== i))} className="grid h-11 w-11 place-items-center rounded-full text-muted-foreground hover:bg-rowhover sm:h-9 sm:w-9">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
          {children(x, (n) => onChange(items.map((y, k) => (k === i ? n : y))), i)}
        </div>
      ))}
      {items.length < max && (
        <button type="button" onClick={() => onChange([...items, neuf()])} className={cn(PETIT, "self-start")}>
          <Plus className="h-4 w-4" /> {ajouter}
        </button>
      )}
    </div>
  );
}

const TEMPS: Temps = { titre: "", texte: "", secondes: 10, image: "", video: "" };
export function IdeeChamps({ v, onChange }: { v: Idee; onChange: (v: Idee) => void }) {
  return (
    <>
      <DeuxTitres label="Titre de l'idée" v={v} onChange={(t) => onChange({ ...v, ...t })} />
      <Liste items={v.temps} max={5} onChange={(temps) => onChange({ ...v, temps })} neuf={() => ({ ...TEMPS })} ajouter="Un temps" nom={(t, i) => t.titre || `Temps ${i + 1}`}>
        {(t, set) => (
          <>
            <Rang>
              <TextField label="Ce qui se passe" value={t.titre} onChange={(titre) => set({ ...t, titre })} />
              <TextField label="Durée en secondes" keyboard="numeric" value={t.secondes ? String(t.secondes) : ""} onChange={(s) => set({ ...t, secondes: Number(s.replace(/\D/g, "")) || 0 })} className="sm:max-w-[170px]" />
            </Rang>
            <TextAreaField label="En deux phrases" rows={2} value={t.texte} onChange={(texte) => set({ ...t, texte })} />
            <Rang>
              <Media label="Image" genre="image" url={t.image} onChange={(image) => set({ ...t, image })} />
              <Media label="Vidéo (facultatif)" genre="video" url={t.video} onChange={(video) => set({ ...t, video })} />
            </Rang>
          </>
        )}
      </Liste>
    </>
  );
}

export function ChiffresChamps({ v, onChange }: { v: ChiffrePage[]; onChange: (v: ChiffrePage[]) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[12px] font-medium text-muted-foreground"><TitreChamp>Ses chiffres</TitreChamp></span>
      {v.map((c, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-[16px] bg-field/50 p-3">
          <div className="flex items-end gap-2">
            <TextField label="Le chiffre" value={c.valeur} onChange={(valeur) => onChange(v.map((x, k) => (k === i ? { ...x, valeur } : x)))} />
            <button type="button" aria-label={`Retirer ${c.valeur || `le chiffre ${i + 1}`}`} onClick={() => onChange(v.filter((_, k) => k !== i))} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-rowhover"><Trash2 className="h-4 w-4" /></button>
          </div>
          <TextField label="Ce qu'il mesure" value={c.nom} onChange={(nom) => onChange(v.map((x, k) => (k === i ? { ...x, nom } : x)))} />
          <Rang>
            <TextField label="D'où il vient" value={c.source} onChange={(source) => onChange(v.map((x, k) => (k === i ? { ...x, source } : x)))} placeholder="statistiques de son compte" />
            <TextField label="Relevé le" type="date" value={c.date} onChange={(date) => onChange(v.map((x, k) => (k === i ? { ...x, date } : x)))} />
          </Rang>
        </div>
      ))}
      {v.length < 6 && <button type="button" onClick={() => onChange([...v, { nom: "", valeur: "", source: "", date: "" }])} className={cn(PETIT, "self-start")}><Plus className="h-4 w-4" /> Un chiffre</button>}
    </div>
  );
}

/** La vraie page (public/proposition), avec le contenu en cours : exactement ce que la marque verra. Rien n'en part. */
export function Apercu({ page, className }: { page: PagePublique; className?: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const contenu = useRef(page);
  useEffect(() => { contenu.current = page; });
  const texte = JSON.stringify(page);
  const envoyer = () => ref.current?.contentWindow?.postMessage({ type: "ttp-page", page: contenu.current }, window.location.origin);
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.source === ref.current?.contentWindow && (e.data as { type?: string })?.type === "ttp-page-prete") envoyer();
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, []);
  useEffect(() => {
    const t = setTimeout(envoyer, 200);
    return () => clearTimeout(t);
  }, [texte]);
  return <iframe ref={ref} title="Aperçu de la page" src="/proposition/index.html?apercu=1" className={cn("border-0 bg-white", className)} />;
}

/** La langue de la page : celle de la marque. */
export const LanguePicker = ({ value, onChange }: { value: LanguePage; onChange: (l: LanguePage) => void }) => (
  <SelectField label="Langue" value={value} onChange={(v) => onChange(languePage(v))} options={[{ value: "fr", label: "Français" }, { value: "en", label: "English" }]} className="sm:max-w-[170px]" />
);
