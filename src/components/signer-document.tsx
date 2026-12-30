import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as Pointeur, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, FileSignature, MoreHorizontal, PencilLine, Type, X, type LucideIcon } from "@/components/icons";
import { CarteAction, ListeActions } from "@/components/ui/carte-action";
import { askConfirm } from "@/components/ui/action-menu";
import { Spin } from "@/components/ui/loader";
import { toast } from "@/components/ui/toast";
import { base64EnFichier } from "@/lib/fichierNavigateur";
import type { DocASigner } from "@/lib/docASigner";
import { estPdf } from "@/lib/fichierSur";
import { useLang, useT } from "@/lib/i18n";
import { chargerPdfJs } from "@/lib/pdfJs";
import { garderSignatures, lireSignatures, traceAgence, type Signatures } from "@/lib/signatureDb";
import { cn } from "@/lib/utils";
import {
  avecTextes, chemin, dateDuJour, dejaCertifie, demandeParaphes, hauteur, imageEnPdf, lirePage, nomSigne, placeSignature, placesParaphes, rogner, tamponner, type PageLue, type Tampon, type Trace,
} from "../../supabase/functions/_shared/signature.ts";

/*
 * Signer un document : ses pages, et en bas Signature, Paraphe, Date, Texte. La signature se trace
 * une fois au doigt, puis se pose d'un toucher, là où le document la demande ; les paraphes se
 * posent sur toutes les pages. Tout se déplace et se redimensionne au doigt. Le PDF signé est un
 * nouveau fichier, l'original ne change pas (règles : _shared/signature.ts).
 */

type Pose = Tampon & { id: number };
type PdfOuvert = Awaited<ReturnType<Awaited<ReturnType<typeof chargerPdfJs>>["getDocument"]>["promise"]>;
const ENCRE = "#0d123d";
const LETTRE = "Helvetica, Arial, sans-serif";
let suite = 0;

/** Une photo remise droite (iPhone) et ramenée à une taille raisonnable, en JPEG. */
async function photoDroite(blob: Blob): Promise<Uint8Array> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise((ok, non) => {
      img.onload = ok;
      img.onerror = non;
      img.src = url;
    });
    const k = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext("2d")!;
    x.fillStyle = "#fff";
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    const jpeg = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.9));
    return new Uint8Array(await jpeg!.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Le document en PDF, quel que soit son format : PDF, photo, ou contrat fait dans l'app (page web). */
async function enPdf(doc: DocASigner): Promise<Uint8Array> {
  const blob = await doc.lire();
  const octets = new Uint8Array(await blob.arrayBuffer());
  if (estPdf(octets)) return octets;
  if (/\.html?$/i.test(doc.nom) || /html/.test(blob.type)) {
    const { htmlToPdfAttachment } = await import("@/lib/htmlPdf");
    const p = await htmlToPdfAttachment(new TextDecoder().decode(octets));
    return new Uint8Array(await base64EnFichier(p.contentBase64, "d.pdf", "application/pdf").arrayBuffer());
  }
  return imageEnPdf(await import("pdf-lib"), await photoDroite(blob).catch(() => Promise.reject(new Error("format"))));
}

export default function SignerDocument({ doc, role, signataire, onClose, onFini }: { doc: DocASigner; role: "agence" | "createur"; /** Nom du créateur connecté : « Pour Léna Essai » est sa place. */ signataire?: string; onClose: () => void; onFini: (signe: File) => void }) {
  const t = useT();
  const anglais = useLang() === "en";
  const [octets, setOctets] = useState<Uint8Array | null>(null);
  const [pdf, setPdf] = useState<PdfOuvert | null>(null);
  const [pages, setPages] = useState<PageLue[]>([]);
  const [erreur, setErreur] = useState("");
  const [traces, setTraces] = useState<Signatures>({ signature: null, paraphe: null });
  const [poses, setPoses] = useState<Pose[]>([]);
  const [choisi, setChoisi] = useState<number | null>(null);
  const [fenetre, setFenetre] = useState<"signature" | "paraphe" | "texte" | "menu" | null>(null);
  const [fabrique, setFabrique] = useState(false);
  /** La signature proposée est celle de l'agence (Paramètres), pas celle de ce compte : elle n'y est pas enregistrée. */
  const empruntee = useRef(false);
  const defile = useRef<HTMLDivElement>(null);
  const feuilles = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    let vif = true;
    let ouvert: PdfOuvert | null = null;
    void (async () => {
      try {
        const [o, s, pdfjs] = await Promise.all([enPdf(doc), lireSignatures(), chargerPdfJs()]);
        // pdf.js garde pour lui les octets qu'on lui donne : il reçoit une copie.
        ouvert = await pdfjs.getDocument({ data: o.slice() }).promise;
        const lues: PageLue[] = [];
        for (let i = 1; i <= ouvert.numPages; i++) {
          const page = await ouvert.getPage(i);
          const v = page.getViewport({ scale: 1 });
          const { items } = await page.getTextContent();
          lues.push(lirePage(v, items));
        }
        if (!vif) return;
        if (doc.pret && role === "agence" && !s.signature) {
          s.signature = traceAgence();
          empruntee.current = !!s.signature;
        }
        if (doc.pret && s.signature) {
          const l = [...enPlace(lues, s.signature), ...(s.paraphe ? placesParaphes(lues, s.paraphe, role) : [])];
          setPoses(l.map((x) => ({ ...x, id: ++suite })));
        }
        if (doc.pret) setFenetre(!s.signature ? "signature" : !s.paraphe && demandeParaphes(lues) ? "paraphe" : null);
        setTraces(s);
        setOctets(o);
        setPages(lues);
        setPdf(ouvert);
        if (dejaCertifie(o)) {
          const oui = await askConfirm({
            title: t("Déjà signé en ligne"),
            message: t("Ce PDF porte une signature électronique (DocuSign, Yousign…). Ajouter la tienne ici l'annulerait."),
            confirmLabel: t("Signer quand même"),
          });
          if (!oui && vif) onClose();
        }
      } catch (e) {
        if (!vif) return;
        const m = (e as Error)?.name === "PasswordException" ? "protege" : (e as Error)?.message;
        setErreur(m === "protege" ? t("Ce PDF est protégé par un mot de passe.") : m === "format" ? t("Seuls les PDF et les photos se signent ici.") : t("Document illisible. Vérifie qu'il s'ouvre, puis réessaie."));
      }
    })();
    return () => {
      vif = false;
      void ouvert?.destroy();
    };
    // Un seul document par ouverture de l'écran.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Contrat de l'app : on arrive là où la signature vient de se poser.
  useEffect(() => {
    const s = pdf && doc.pret ? poses.find((p) => p.genre === "signature") : null;
    if (s) voir(s.page, s.y);
    // Une fois, à l'ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf]);

  const voir = (page: number, y: number) => {
    const f = feuilles.current[page], d = defile.current;
    if (f && d) d.scrollTo({ top: Math.max(0, f.offsetTop + f.offsetHeight * y - d.clientHeight * 0.45), behavior: "smooth" });
  };
  /** La page au milieu de l'écran, et l'endroit de cette page. */
  const milieu = () => {
    const d = defile.current!;
    const y = d.scrollTop + d.clientHeight * 0.45;
    let page = feuilles.current.findIndex((f) => !!f && f.offsetTop + f.offsetHeight > y);
    if (page < 0) page = pages.length - 1;
    const f = feuilles.current[page]!;
    return { page, y: Math.max(0.03, Math.min(0.9, (y - f.offsetTop) / f.offsetHeight)) };
  };
  const ajouter = (l: Tampon[], montrer = true) => {
    const n = l.map((x) => ({ ...x, id: ++suite }));
    setPoses((p) => [...p, ...n]);
    const principal = n.find((x) => x.genre === "signature") ?? (n.length === 1 ? n[0] : null);
    if (principal) setChoisi(principal.id);
    if (montrer && n.length) voir(n[0].page, n[0].y);
  };

  /** La signature à sa place, avec la mention et la date que le document demande à côté d'elle. */
  const enPlace = (lues: PageLue[], trace: Trace): Tampon[] => {
    const { cadre, ...auto } = placeSignature(lues, trace, role, signataire);
    return avecTextes({ ...auto, cadre }, lues[auto.page], trace, { mention: cadre?.mention, date: cadre?.date ? dateDuJour(cadre.mention === "Read and approved") : "" });
  };
  const signer = (trace = traces.signature) => {
    if (!trace) return setFenetre("signature");
    if (!poses.some((p) => p.genre === "signature")) return ajouter(enPlace(pages, trace));
    const auto = placeSignature(pages, trace, role, signataire);
    const ici = milieu();
    ajouter([{ page: ici.page, genre: "signature", l: auto.l, x: 0.5 - auto.l / 2, y: ici.y }], false);
  };
  const parapher = (trace = traces.paraphe) => {
    if (!trace) return setFenetre("paraphe");
    if (poses.some((p) => p.genre === "paraphe")) {
      setPoses((l) => l.filter((p) => p.genre !== "paraphe"));
      return toast(t("Paraphes retirés"));
    }
    const l = placesParaphes(pages, trace, role);
    ajouter(l, false);
    setChoisi(null);
    toast(l.length > 1 ? t("Paraphé sur {n} pages ✓", { n: l.length }) : t("Paraphe ajouté ✓"));
  };
  const ecrire = (texte: string) => {
    const ici = milieu();
    // Une date ou une mention se met d'habitude juste au-dessus de la signature.
    const s = poses.find((p) => p.genre === "signature");
    const l = 0.0185;
    const deja = poses.filter((p) => p.genre === "texte" && s && p.page === s.page && Math.abs(p.x - s.x) < 0.02).length;
    const bas = s ? s.y + hauteur(s, pages[s.page], traces.signature) + 0.008 + deja * 0.02 : 0;
    ajouter([s && bas < 0.96 ? { page: s.page, genre: "texte", x: s.x, y: bas, l, texte } : { page: ici.page, genre: "texte", x: 0.12, y: ici.y, l, texte }], !!s);
  };
  const garder = (genre: "signature" | "paraphe", trace: Trace) => {
    const s = { ...traces, [genre]: trace };
    setTraces(s);
    setFenetre(null);
    if (genre === "signature") empruntee.current = false;
    void garderSignatures({ ...s, signature: empruntee.current ? null : s.signature });
    // Refaite depuis le menu alors qu'elle est posée : le nouveau tracé prend sa place.
    if (poses.some((p) => p.genre === genre)) return;
    if (genre === "signature") signer(trace);
    else parapher(trace);
    // Un contrat de l'app demande aussi les initiales : la première fois, on les trace à la suite.
    if (doc.pret && genre === "signature" && !s.paraphe && demandeParaphes(pages)) setFenetre("paraphe");
  };

  const quitter = async () => {
    if (poses.length && !(await askConfirm({ title: t("Quitter sans signer ?"), message: t("Ce que tu as posé sur le document sera perdu."), confirmLabel: t("Quitter"), danger: true }))) return;
    onClose();
  };
  const terminer = async () => {
    if (!octets || !poses.length || fabrique) return;
    setFabrique(true);
    setChoisi(null);
    try {
      const r = await tamponner(await import("pdf-lib"), octets, poses, traces);
      onFini(new File([r as BlobPart], nomSigne(doc.nom), { type: "application/pdf" }));
    } catch (e) {
      setFabrique(false);
      toast((e as Error).message === "protege" ? t("Ce PDF est protégé : demande une version sans mot de passe") : t("Document non signé, réessaie"));
    }
  };

  const outils: { id: string; nom: string; icone: LucideIcon; actif?: boolean; faire: () => void }[] = [
    { id: "signature", nom: t("Signature"), icone: FileSignature, actif: poses.some((p) => p.genre === "signature"), faire: () => signer() },
    { id: "paraphe", nom: t("Paraphe"), icone: PencilLine, actif: poses.some((p) => p.genre === "paraphe"), faire: () => parapher() },
    { id: "date", nom: t("Date"), icone: CalendarDays, faire: () => ecrire(dateDuJour(anglais)) },
    { id: "texte", nom: t("Texte"), icone: Type, faire: () => setFenetre("texte") },
  ];

  return createPortal(
    <div className="fixed inset-0 z-[1100] flex flex-col bg-panel text-foreground" role="dialog" aria-modal aria-label={t("Signer un document")}>
      <header className="flex shrink-0 items-center gap-3 bg-panel px-4 pb-2.5 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Rond icone={X} nom={t("Fermer")} onClick={() => void quitter()} />
        <h1 className="min-w-0 flex-1 line-clamp-2 text-balance text-center text-[16px] font-medium leading-[1.2]">{doc.nom.replace(/\.[a-z]{3,4}$/i, "")}</h1>
        {pdf ? (
          <div className="flex shrink-0 items-center gap-2">
            {(traces.signature || traces.paraphe) && <Rond icone={MoreHorizontal} nom={t("Actions")} onClick={() => setFenetre("menu")} />}
            <button type="button" disabled={!poses.length || fabrique} onClick={() => void terminer()} className="h-11 rounded-full bg-primary px-5 text-[16px] font-medium text-primary-foreground transition-opacity active:opacity-70 disabled:opacity-35">
              {t("Terminer")}
            </button>
          </div>
        ) : <span className="w-11" />}
      </header>

      <div ref={defile} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain" onClick={() => setChoisi(null)}>
        {pdf ? (
          <div className="mx-auto flex w-full max-w-[820px] flex-col gap-3 px-3 pb-36 pt-1 md:px-6">
            {pages.map((p, i) => (
              <Feuille key={i} pdf={pdf} n={i} page={p} racine={defile} poser={(n) => (feuilles.current[i] = n)}>
                {poses.filter((x) => x.page === i).map((x) => (
                  <Marque
                    key={x.id}
                    pose={x}
                    page={p}
                    trace={x.genre === "texte" ? null : traces[x.genre]}
                    choisi={x.id === choisi}
                    onChoisir={() => setChoisi(x.id)}
                    onChange={(v) => setPoses((l) => l.map((y) => (y.id === x.id ? { ...y, ...v } : y)))}
                    onRetirer={() => setPoses((l) => l.filter((y) => y.id !== x.id))}
                  />
                ))}
              </Feuille>
            ))}
          </div>
        ) : (
          <div className="grid h-full place-items-center px-8 text-center text-[16px] text-muted-foreground">{erreur || <Spin size={26} />}</div>
        )}
      </div>

      {pdf && (
        <nav className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="pointer-events-auto grid w-full max-w-[420px] grid-cols-4 rounded-[28px] bg-surface p-1.5 shadow-[0_8px_30px_rgb(0_0_0/0.14)]">
            {outils.map((o) => (
              <button key={o.id} type="button" aria-pressed={o.actif} onClick={o.faire} className={cn("flex h-[58px] flex-col items-center justify-center gap-1 rounded-[22px] text-[12px] font-medium transition-colors active:bg-rowhover", o.actif ? "text-primary" : "text-foreground")}>
                <o.icone className="size-[22px]" />
                {o.nom}
              </button>
            ))}
          </div>
        </nav>
      )}

      {fabrique && <div className="absolute inset-0 z-10 grid place-items-center bg-panel/70"><Spin size={28} className="text-muted-foreground" /></div>}
      {(fenetre === "signature" || fenetre === "paraphe") && <Tracer key={fenetre} genre={fenetre} onClose={() => setFenetre(null)} onFini={(x) => garder(fenetre, x)} />}
      {fenetre === "texte" && <Ecrire onClose={() => setFenetre(null)} onFini={(x) => { setFenetre(null); ecrire(x); }} />}
      {fenetre === "menu" && (
        <CarteAction onClose={() => setFenetre(null)} label={t("Ma signature")}>
          <ListeActions
            title={t("Ma signature")}
            onClose={() => setFenetre(null)}
            actions={[
              { key: "s", label: traces.signature ? t("Refaire ma signature") : t("Tracer ma signature"), icon: FileSignature, onClick: () => setFenetre("signature") },
              { key: "p", label: traces.paraphe ? t("Refaire mon paraphe") : t("Tracer mon paraphe"), icon: PencilLine, onClick: () => setFenetre("paraphe") },
            ]}
          />
        </CarteAction>
      )}
    </div>,
    document.body,
  );
}

function Rond({ icone: Icone, nom, onClick }: { icone: LucideIcon; nom: string; onClick: () => void }) {
  return (
    <button type="button" aria-label={nom} title={nom} onClick={onClick} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface text-foreground transition-opacity active:opacity-60">
      <Icone className="size-5" />
    </button>
  );
}

/** Une page : sa place est réservée, son dessin se fait quand elle approche de l'écran. */
function Feuille({ pdf, n, page, racine, poser, children }: { pdf: PdfOuvert; n: number; page: PageLue; racine: React.RefObject<HTMLDivElement | null>; poser: (e: HTMLDivElement | null) => void; children: ReactNode }) {
  const boite = useRef<HTMLDivElement>(null);
  const toile = useRef<HTMLCanvasElement>(null);
  const t = useT();
  useEffect(() => {
    const b = boite.current, c = toile.current;
    if (!b || !c) return;
    let dessin: { cancel: () => void } | null = null;
    const o = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      o.disconnect();
      void pdf.getPage(n + 1).then((p) => {
        const v = p.getViewport({ scale: (b.clientWidth * Math.min(3, window.devicePixelRatio || 1)) / page.l });
        c.width = Math.round(v.width);
        c.height = Math.round(v.height);
        const r = p.render({ canvasContext: c.getContext("2d")!, viewport: v });
        dessin = r;
        r.promise.catch(() => {});
      }).catch(() => {});
    }, { root: racine.current, rootMargin: "900px 0px" });
    o.observe(b);
    return () => {
      o.disconnect();
      dessin?.cancel();
    };
  }, [pdf, n, page.l, racine]);
  return (
    <div ref={(e) => { boite.current = e; poser(e); }} data-page={n + 1} aria-label={t("Page {n}", { n: n + 1 })} className="relative w-full overflow-hidden rounded-[6px] bg-white shadow-card [container-type:inline-size]" style={{ aspectRatio: `${page.l} / ${page.h}` }}>
      <canvas ref={toile} className="absolute inset-0 size-full" />
      {children}
    </div>
  );
}

/** Une signature, un paraphe ou un texte posé : se glisse, se tire par le coin, se retire. */
function Marque({ pose, page, trace, choisi, onChoisir, onChange, onRetirer }: {
  pose: Pose; page: PageLue; trace: Trace | null; choisi: boolean; onChoisir: () => void; onChange: (v: Partial<Tampon>) => void; onRetirer: () => void;
}) {
  const t = useT();
  const boite = useRef<HTMLDivElement>(null);
  const depart = useRef<{ x: number; y: number; pose: Pose; taille: boolean } | null>(null);
  const texte = pose.texte ?? "";
  // Largeur du texte pour des lettres de 100 : la même police que dans le PDF.
  const large = useMemo(() => {
    const c = document.createElement("canvas").getContext("2d")!;
    c.font = `100px ${LETTRE}`;
    return c.measureText(texte).width;
  }, [texte]);
  const l = trace ? pose.l : (pose.l * large) / 100;
  const h = hauteur(pose, page, trace);

  const bas = (e: Pointeur, taille: boolean) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    depart.current = { x: e.clientX, y: e.clientY, pose, taille };
    onChoisir();
  };
  const bouge = (e: Pointeur) => {
    const d = depart.current, f = boite.current?.parentElement;
    if (!d || !f) return;
    const dx = (e.clientX - d.x) / f.clientWidth, dy = (e.clientY - d.y) / f.clientHeight;
    if (d.taille) {
      const k = Math.max(0.35, (l0(d.pose) + dx) / l0(d.pose));
      const max = Math.min((1 - d.pose.x) / l0(d.pose), 5);
      return onChange({ l: d.pose.l * Math.min(k, max) });
    }
    onChange({ x: Math.max(0, Math.min(1 - l, d.pose.x + dx)), y: Math.max(0, Math.min(1 - h, d.pose.y + dy)) });
  };
  const l0 = (p: Pose) => (trace ? p.l : (p.l * large) / 100);
  const fin = () => (depart.current = null);

  return (
    <div
      ref={boite}
      role="button"
      tabIndex={0}
      aria-label={pose.genre === "signature" ? t("Signature") : pose.genre === "paraphe" ? t("Paraphe") : texte}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => (e.key === "Backspace" || e.key === "Delete") && onRetirer()}
      onPointerDown={(e) => bas(e, false)}
      onPointerMove={bouge}
      onPointerUp={fin}
      onPointerCancel={fin}
      className={cn("absolute cursor-move touch-none select-none outline-none before:absolute before:-inset-2.5 before:rounded-[8px] before:content-['']", choisi && "z-10 before:border-[1.5px] before:border-primary")}
      style={{ left: `${pose.x * 100}%`, top: `${pose.y * 100}%`, width: `${l * 100}%`, height: `${h * 100}%` }}
    >
      {trace ? (
        <svg viewBox={`0 0 ${trace.l} ${trace.h}`} className="block size-full overflow-visible" aria-hidden>
          <path d={chemin(trace.traits)} fill="none" stroke={ENCRE} strokeWidth={trace.e} strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg viewBox={`0 0 ${Math.max(1, large)} 125`} className="block size-full overflow-visible" aria-hidden>
          <text x="0" y="100" fontSize="100" fontFamily={LETTRE} fill={ENCRE}>{texte}</text>
        </svg>
      )}
      {choisi && (
        <>
          <button type="button" aria-label={t("Retirer")} onPointerDown={(e) => e.stopPropagation()} onClick={onRetirer} className="absolute -left-[31px] -top-[31px] grid size-[42px] place-items-center">
            <span className="grid size-6 place-items-center rounded-full bg-foreground text-background"><X className="size-3.5" /></span>
          </button>
          <span onPointerDown={(e) => bas(e, true)} onPointerMove={(e) => { e.stopPropagation(); bouge(e); }} onPointerUp={fin} onPointerCancel={fin} className="absolute -bottom-[31px] -right-[31px] grid size-[42px] cursor-nwse-resize touch-none place-items-center" aria-hidden>
            <span className="size-4 rounded-full border-[3px] border-white bg-primary shadow-card" />
          </span>
        </>
      )}
    </div>
  );
}

/** Tracer sa signature ou ses initiales, au doigt ou à la souris. Gardé pour les fois suivantes. */
export function Tracer({ genre, onFini, onClose }: { genre: "signature" | "paraphe"; onFini: (t: Trace) => void; onClose: () => void }) {
  const t = useT();
  const zone = useRef<SVGSVGElement>(null);
  const [traits, setTraits] = useState<number[][]>([]);
  const actif = useRef(false);
  const [boite, setBoite] = useState({ l: 313, h: 200 });
  useLayoutEffect(() => {
    const r = zone.current?.getBoundingClientRect();
    if (r?.width) setBoite({ l: r.width, h: r.height });
  }, []);
  const ou = (e: { clientX: number; clientY: number }) => {
    const r = zone.current!.getBoundingClientRect();
    return [Math.round((e.clientX - r.left) * 10) / 10, Math.round((e.clientY - r.top) * 10) / 10];
  };
  const E = 3;
  const trace = rogner(traits, E);
  return (
    <CarteAction onClose={onClose} label={genre === "signature" ? t("Ta signature") : t("Tes initiales")}>
      <h2 className="text-[18px] font-medium leading-snug">{genre === "signature" ? t("Ta signature") : t("Tes initiales")}</h2>
      <p className="mt-1 text-[15px] leading-snug text-muted-foreground">{genre === "signature" ? t("Trace-la une fois, elle reste dans l'app.") : t("Trace-les une fois, elles restent dans l'app.")}</p>
      <svg
        ref={zone}
        className="mt-4 h-[200px] w-full cursor-crosshair touch-none select-none rounded-2xl bg-white ring-1 ring-inset ring-black/10"
        viewBox={`0 0 ${boite.l} ${boite.h}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          actif.current = true;
          const p = ou(e);
          setTraits((l) => [...l, p]);
        }}
        onPointerMove={(e) => {
          if (!actif.current) return;
          const pts = (e.nativeEvent.getCoalescedEvents?.() ?? []).map(ou);
          const neufs = pts.length ? pts : [ou(e)];
          setTraits((l) => {
            const d = [...(l[l.length - 1] ?? [])];
            for (const [x, y] of neufs) if (Math.hypot(x - d[d.length - 2], y - d[d.length - 1]) > 1.6 && d.length < 3000) d.push(x, y);
            return [...l.slice(0, -1), d];
          });
        }}
        onPointerUp={() => (actif.current = false)}
        onPointerCancel={() => (actif.current = false)}
      >
        <line x1="24" x2={boite.l - 24} y1={boite.h * 0.74} y2={boite.h * 0.74} stroke="#000" strokeOpacity="0.14" />
        <path d={chemin(traits)} fill="none" stroke={ENCRE} strokeWidth={E} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="mt-5 flex gap-3">
        <button type="button" disabled={!traits.length} onClick={() => setTraits([])} className="h-12 flex-1 rounded-3xl bg-panel px-5 text-[17px] font-medium text-foreground transition-opacity active:opacity-70 disabled:opacity-40">{t("Effacer")}</button>
        <button type="button" disabled={!trace} onClick={() => trace && onFini(trace)} className="h-12 flex-1 rounded-3xl bg-primary px-5 text-[17px] font-medium text-primary-foreground transition-opacity active:opacity-70 disabled:opacity-40">{t("Garder")}</button>
      </div>
    </CarteAction>
  );
}

function Ecrire({ onFini, onClose }: { onFini: (t: string) => void; onClose: () => void }) {
  const t = useT();
  const [v, setV] = useState("");
  return (
    <CarteAction onClose={onClose} label={t("Ajouter un texte")}>
      <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) onFini(v.trim()); }}>
        <h2 className="text-[18px] font-medium leading-snug">{t("Ajouter un texte")}</h2>
        <input value={v} onChange={(e) => setV(e.target.value)} maxLength={80} autoFocus placeholder={t("Fait à Lyon")} aria-label={t("Texte")} className="mt-4 h-12 w-full rounded-2xl bg-panel px-4 text-[17px] outline-none placeholder:text-faint" />
        <div className="mt-3 flex flex-wrap gap-2">
          {[t("Lu et approuvé"), t("Bon pour accord")].map((x) => (
            <button key={x} type="button" onClick={() => onFini(x)} className="h-11 rounded-full bg-panel px-4 text-[15px] font-medium transition-opacity active:opacity-70">{x}</button>
          ))}
        </div>
        <button type="submit" disabled={!v.trim()} className="mt-5 h-12 w-full rounded-3xl bg-primary text-[17px] font-medium text-primary-foreground transition-opacity active:opacity-70 disabled:opacity-40">{t("Ajouter")}</button>
      </form>
    </CarteAction>
  );
}
