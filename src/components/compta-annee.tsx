import { useMemo, useState } from "react";
import { ChevronDown, Download } from "@/components/icons";
import { HelpTip } from "@/components/ui/help-tip";
import { PageHeaderRow } from "@/components/ui/page-header";
import { StatusPill } from "@/components/ui/status-pill";
import { Tabs } from "@/components/ui/animated-tabs";
import { toast } from "@/components/ui/toast";
import { formatEuro } from "@/lib/money";
import { periodName, socialRate, type ComptaDetail, type ComptaInvoice, type ComptaSettings, type InvoiceLine } from "@/lib/compta";
import {
  anneeEnClair, anneesConnues, livreDesRecettes, pointsAVerifier, seuilsDeLAnnee, tvaAVerifier,
  type Emetteur, type Mois, type Montants, type Point, type Seuils, type TvaAVerifier, type Versements,
} from "@/lib/comptaAnnee";
import { EMPTY, fmtDay } from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { lazyImport } from "@/lib/appUpdate";
import { cn, titleCase } from "@/lib/utils";

/**
 * « L'année » (page Compta, fondateurs) : les 12 mois d'une année, sa place face aux seuils,
 * ce qui est à vérifier, le livre des recettes et le dossier Excel pour le comptable.
 * Calculs : src/lib/comptaAnnee.ts et comptaDossier.ts.
 */

const nomMois = (mois: string) => {
  const n = periodName(mois).split(" ")[0];
  return n.charAt(0).toUpperCase() + n.slice(1);
};
const montant = (n: number) => (n ? formatEuro(n) : EMPTY);

/** Colonnes du tableau, les mêmes sur ordinateur et dans le détail d'un mois sur téléphone. */
const COLONNES: { cle: keyof Montants; titre: string; fort?: boolean }[] = [
  { cle: "encaisse", titre: "Encaissé", fort: true },
  { cle: "tva", titre: "TVA" },
  { cle: "createurs", titre: "Part des créateurs" },
  { cle: "agence", titre: "Part de l'agence", fort: true },
  { cle: "urssaf", titre: "URSSAF" },
  { cle: "reste", titre: "Reste" },
  { cle: "verse", titre: "Versé" },
];

export function ComptaAnnee({ lines, invoices, details, payouts, settings, reglees, emetteur, today, busyTva, onTva }: {
  lines: InvoiceLine[];
  invoices: ComptaInvoice[];
  details: Record<string, ComptaDetail | undefined>;
  payouts: Versements;
  settings: ComptaSettings;
  reglees: ReadonlySet<string>;
  emetteur: Emetteur;
  today: string;
  busyTva: string | null;
  onTva: (invoiceId: string, on: boolean) => void;
}) {
  const annees = useMemo(() => anneesConnues(lines, payouts, today), [lines, payouts, today]);
  const [choix, setChoix] = useState<string | null>(null);
  const annee = choix && annees.includes(choix) ? choix : today.slice(0, 4);
  const [prepare, setPrepare] = useState(false);
  const a = useMemo(() => anneeEnClair(lines, payouts, annee), [lines, payouts, annee]);
  const seuils = useMemo(() => seuilsDeLAnnee(lines, annee), [lines, annee]);
  const recettes = useMemo(() => livreDesRecettes(lines, invoices, details, annee), [lines, invoices, details, annee]);
  const tva = useMemo(() => tvaAVerifier(lines, invoices, details, reglees), [lines, invoices, details, reglees]);
  const points = useMemo(() => pointsAVerifier({ annee, invoices, details, lines, payouts, emetteur }), [annee, invoices, details, lines, payouts, emetteur]);

  const telecharger = async () => {
    if (prepare) return;
    setPrepare(true);
    try {
      const { fichierDossier } = await lazyImport(() => import("@/lib/comptaDossierFichier"))();
      const file = fichierDossier({ annee, jour: today, settings, lines, invoices, details, payouts, tvaReglees: reglees, emetteur });
      // iPhone : la feuille de partage (Fichiers, Mail…), un lien de téléchargement y ouvre une page vide.
      if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast("Dossier téléchargé ✓");
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return; // partage fermé
      haptic("erreur");
      toast("Erreur, réessaie");
    } finally {
      setPrepare(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeaderRow>
        <button type="button" onClick={() => void telecharger()} disabled={prepare} className="flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
          <Download className="h-4 w-4" /> Télécharger
        </button>
        <HelpTip title="Dossier pour le comptable" align="end">
          <p>Un fichier Excel de l'année {annee} : les 12 mois, le livre des recettes, toutes les factures émises, les versements aux créateurs et ce qui reste à vérifier.</p>
          <p>Le mode de règlement de chaque encaissement est à compléter : l'app ne le connaît pas.</p>
        </HelpTip>
      </PageHeaderRow>

      {annees.length > 1 && <Tabs label="Année" size="sm" items={annees.map((y) => ({ value: y, label: y }))} value={annee} onValueChange={setChoix} />}

      <section className="tuiles grid grid-cols-2 gap-x-4 gap-y-6 rounded-[24px] bg-surface p-5 sm:p-6 lg:grid-cols-4">
        <Chiffre titre="Encaissé" valeur={a.total.encaisse} note={a.total.tva ? `dont TVA ${formatEuro(a.total.tva)}` : undefined} />
        <Chiffre titre="Part des créateurs" valeur={a.total.createurs} note={`Versé ${formatEuro(a.total.verse)}`} />
        <Chiffre titre="Part de l'agence" valeur={a.total.agence} />
        <Chiffre titre="Reste après URSSAF" valeur={a.total.reste} note={`URSSAF ${formatEuro(a.total.urssaf)}`} />
      </section>

      <TableauMois mois={a.mois} total={a.total} annee={annee} settings={settings} today={today} />
      <SeuilsSection seuils={seuils} annee={annee} franchise={settings.vatRegime === "franchise"} />
      <TvaSection rows={tva} busy={busyTva} onTva={onTva} />
      <PointsSection points={points} annee={annee} />

      <section className="flex flex-col gap-2">
        <h3 className="px-1 text-[15px] font-semibold text-foreground">Livre des recettes</h3>
        {recettes.length === 0 ? (
          <div className="rounded-2xl bg-surface px-4 py-6 text-center text-[13px] text-muted-foreground">Aucune</div>
        ) : (
          <div className="overflow-hidden rounded-[24px] bg-surface">
            {recettes.map((r) => (
              <div key={r.id} className="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-medium text-foreground">{r.client || titleCase(r.createur) || "Sans client"}</div>
                  <div className="truncate text-[12px] text-muted-foreground">
                    {[fmtDay(r.jour), r.numero, r.nature].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div className="shrink-0 text-[14px] font-semibold tabular-nums text-foreground">{formatEuro(r.encaisse)}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function Chiffre({ titre, valeur, note }: { titre: string; valeur: number; note?: string }) {
  return (
    <div className="min-w-0 px-1">
      <div className="text-[13px] text-muted-foreground">{titre}</div>
      <div className={cn("mt-1.5 truncate text-[22px] font-extralight leading-none tracking-[-0.03em] tabular-nums sm:text-[32px]", valeur < 0 ? "text-dangertext" : "text-foreground")}>{formatEuro(valeur)}</div>
      {note && <div className="mt-2 text-[12px] tabular-nums text-muted-foreground">{note}</div>}
    </div>
  );
}

function TableauMois({ mois, total, annee, settings, today }: { mois: Mois[]; total: Montants; annee: string; settings: ComptaSettings; today: string }) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  // Les mois à venir ne disent rien : masqués, sauf s'ils portent déjà un montant. Les mois vides
  // d'avant le premier mouvement de l'année aussi (sinon une colonne de tirets en haut du tableau).
  const premier = mois.findIndex((m) => m.encaisse || m.verse);
  const visibles = premier < 0 ? [] : mois.slice(premier).filter((m) => m.mois <= today.slice(0, 7) || m.encaisse || m.verse);
  const avecTva = total.tva > 0;
  const colonnes = COLONNES.filter((c) => c.cle !== "tva" || avecTva);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-1.5 px-1 text-[15px] font-semibold text-foreground">
        Mois par mois
        <HelpTip title="Mois par mois">
          <p>Encaissé : ce que l'agence a reçu, au jour où la facture est passée « Payée ». C'est toujours {avecTva ? "la TVA, " : ""}la part des créateurs et la part de l'agence réunies.</p>
          <p>URSSAF : {String(Math.round(socialRate(settings) * 100) / 100).replace(".", ",")} % du chiffre d'affaires du mois. Tout le HT d'une facture au nom de l'agence en fait partie, même la part du créateur : le reste peut donc être négatif.</p>
          <p>Versé : les virements aux créateurs notés dans le mois. Les dépenses de l'agence ne sont pas suivies ici.</p>
        </HelpTip>
      </h3>
      {visibles.length === 0 ? (
        <div className="rounded-2xl bg-surface px-4 py-6 text-center text-[13px] text-muted-foreground">Rien d'encaissé ni de versé cette année</div>
      ) : (
        <>
          {/* Ordinateur : tableau complet */}
          <div className="hidden overflow-x-auto rounded-[24px] bg-surface lg:block">
            <table className="w-full text-[13px] tabular-nums">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th scope="col" className="px-5 py-3 text-left font-normal">Mois</th>
                  {colonnes.map((c) => <th key={c.cle} scope="col" className="whitespace-nowrap px-3 py-3 text-right font-normal last:pr-5">{c.titre}</th>)}
                </tr>
              </thead>
              <tbody>
                {visibles.map((m) => (
                  <tr key={m.mois} className="border-b border-border">
                    <th scope="row" className={cn("px-5 py-2.5 text-left font-medium", m.encaisse || m.verse ? "text-foreground" : "text-faint")}>{nomMois(m.mois)}</th>
                    {colonnes.map((c) => (
                      <td key={c.cle} className={cn("whitespace-nowrap px-3 py-2.5 text-right last:pr-5", !m[c.cle] ? "text-faint" : m[c.cle] < 0 ? "text-dangertext" : c.fort ? "font-medium text-foreground" : "text-muted-foreground")}>{montant(m[c.cle])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold text-foreground">
                  <th scope="row" className="px-5 py-3 text-left">Total {annee}</th>
                  {colonnes.map((c) => <td key={c.cle} className={cn("whitespace-nowrap px-3 py-3 text-right last:pr-5", total[c.cle] < 0 && "text-dangertext")}>{montant(total[c.cle])}</td>)}
                </tr>
              </tfoot>
            </table>
          </div>
          {/* Téléphone et tablette : une ligne par mois, le détail au toucher */}
          <div className="overflow-hidden rounded-[24px] bg-surface lg:hidden">
            {visibles.map((m) => {
              const vide = !m.encaisse && !m.verse;
              const open = ouvert === m.mois && !vide;
              return (
                <div key={m.mois} className="border-b border-border last:border-0">
                  <button type="button" disabled={vide} aria-expanded={open} onClick={() => setOuvert(open ? null : m.mois)} className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left">
                    <span className={cn("flex-1 text-[14px] font-medium", vide ? "text-faint" : "text-foreground")}>{nomMois(m.mois)}</span>
                    <span className={cn("text-[14px] tabular-nums", vide ? "text-faint" : "font-semibold text-foreground")}>{montant(m.encaisse)}</span>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 text-faint transition-transform", open && "rotate-180", vide && "invisible")} />
                  </button>
                  {open && (
                    <dl className="flex flex-col gap-1.5 px-4 pb-4 text-[13px] tabular-nums">
                      {colonnes.filter((c) => c.cle !== "encaisse").map((c) => (
                        <div key={c.cle} className="flex justify-between gap-3">
                          <dt className="text-muted-foreground">{c.titre}</dt>
                          <dd className={m[c.cle] < 0 ? "text-dangertext" : "text-foreground"}>{montant(m[c.cle])}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

/** Chiffre d'affaires de l'année face aux seuils de TVA (en franchise) et au plafond de la micro-entreprise. */
function SeuilsSection({ seuils: s, annee, franchise }: { seuils: Seuils; annee: string; franchise: boolean }) {
  const reperes = [...(franchise ? [{ nom: "TVA", v: s.base }, { nom: "TVA, seuil majoré", v: s.majore }] : []), { nom: "Plafond micro", v: s.plafondMicro }];
  const alerte = !franchise
    ? null
    : s.majoreLe
      ? `Seuil majoré passé le ${fmtDay(s.majoreLe)} : la TVA est due dès ce jour. À voir avec un comptable.`
      : s.anneeAvantDepassee
        ? `Le seuil de TVA était dépassé en ${Number(annee) - 1} : la franchise est à confirmer pour ${annee}.`
        : s.ca > s.base
          ? `Seuil de TVA dépassé : TVA à facturer à partir du 1er janvier ${Number(annee) + 1}.`
          : null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-1.5 px-1 text-[15px] font-semibold text-foreground">
        Seuils
        <HelpTip title="Seuils">
          <p>Ton chiffre d'affaires encaissé face aux seuils officiels de 2026. Une facture au nom de l'agence compte pour tout son HT, part du créateur comprise.</p>
          <p>L'année de création de l'activité, les seuils se réduisent au prorata des jours : l'app n'en tient pas compte.</p>
        </HelpTip>
      </h3>
      <div className="flex flex-col gap-4 rounded-[24px] bg-surface p-5 sm:p-6">
        <div className="text-[13px] text-muted-foreground">
          Chiffre d'affaires {annee} : <b className="font-semibold tabular-nums text-foreground">{formatEuro(s.ca)}</b>
        </div>
        {reperes.map((r) => {
          const part = Math.round((s.ca / r.v) * 100);
          return (
            <div key={r.nom}>
              <div className="flex justify-between gap-3 text-[13px] tabular-nums">
                <span className="text-foreground">{r.nom}</span>
                <span className={s.ca > r.v ? "font-medium text-wait" : "text-muted-foreground"}>{part} % de {formatEuro(r.v)}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-field">
                <div className={cn("h-full rounded-full", s.ca > r.v ? "bg-wait" : "bg-foreground")} style={{ width: `${Math.min(100, part)}%` }} />
              </div>
            </div>
          );
        })}
        {alerte && <div className="rounded-2xl bg-wait-soft px-4 py-3 text-[13px] text-wait">{alerte}</div>}
      </div>
    </section>
  );
}

/** TVA écrite sur des factures alors que l'agence est en franchise : toutes années, jusqu'à « Réglée ». */
function TvaSection({ rows, busy, onTva }: { rows: TvaAVerifier[]; busy: string | null; onTva: (id: string, on: boolean) => void }) {
  if (!rows.length) return null;
  const reste = rows.filter((r) => !r.reglee);
  const total = reste.reduce((a, r) => a + r.tva, 0);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-1.5 px-1 text-[15px] font-semibold text-foreground">
        TVA à vérifier
        <HelpTip title="TVA à vérifier">
          <p>Ces factures portent de la TVA alors que l'agence est en franchise. Une TVA écrite sur une facture est en principe due à l'État, même par erreur.</p>
          <p>Ne modifie pas ces factures : vois avec un comptable s'il faut la déclarer ou envoyer une facture rectificative. Touche « Réglée » quand c'est fait : le montant sort de « À mettre de côté ». La facture ne change pas.</p>
        </HelpTip>
      </h3>
      <div className="overflow-hidden rounded-[24px] bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 text-[13px]">
          <span className="text-muted-foreground">{reste.length ? `${reste.length} facture${reste.length > 1 ? "s" : ""}, toutes années` : "Tout est réglé"}</span>
          <span className="font-semibold tabular-nums text-foreground">{formatEuro(total)}</span>
        </div>
        {rows.map((r) => (
          <div key={r.id} className="flex items-center gap-3 border-b border-border px-4 py-2.5 last:border-0">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-medium text-foreground">{r.client || "Sans client"}</div>
              <div className="truncate text-[12px] text-muted-foreground">{[r.numero || (r.jour && fmtDay(r.jour)), r.encaissee ? "Encaissée" : "Pas encaissée"].filter(Boolean).join(" · ")}</div>
            </div>
            <span className={cn("shrink-0 text-[14px] tabular-nums", r.reglee ? "text-faint line-through" : "font-semibold text-foreground")}>{formatEuro(r.tva)}</span>
            <button type="button" disabled={busy !== null} onClick={() => onTva(r.id, !r.reglee)} className="h-10 shrink-0 rounded-full bg-field px-3.5 text-[13px] font-semibold text-foreground transition-colors hover:bg-rowhover disabled:opacity-50">
              {r.reglee ? "Annuler" : "Réglée"}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function PointsSection({ points, annee }: { points: Point[]; annee: string }) {
  const [ouvert, setOuvert] = useState<string | null>(null);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-center gap-1.5 px-1 text-[15px] font-semibold text-foreground">
        À compléter
        <HelpTip title="À compléter">
          <p>Ce qui manque dans les factures de {annee} avant de donner le dossier au comptable. L'app constate seulement : elle ne corrige rien et ne renumérote jamais une facture émise.</p>
        </HelpTip>
      </h3>
      {points.length === 0 ? (
        <div className="rounded-2xl bg-surface px-4 py-6 text-center text-[13px] text-muted-foreground">Aucun</div>
      ) : (
        <div className="overflow-hidden rounded-[24px] bg-surface">
          {points.map((p) => {
            const open = ouvert === p.cle;
            return (
              <div key={p.cle} className="border-b border-border last:border-0">
                <button type="button" aria-expanded={open} onClick={() => setOuvert(open ? null : p.cle)} className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-rowhover">
                  <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-foreground">{p.titre}</span>
                  <StatusPill tone="wait">{p.items.length}</StatusPill>
                  <ChevronDown className={cn("h-4 w-4 shrink-0 text-faint transition-transform", open && "rotate-180")} />
                </button>
                {open && (
                  <div className="px-4 pb-4 text-[13px] leading-relaxed">
                    <p className="text-muted-foreground">{p.detail}</p>
                    <p className="mt-1.5 break-words tabular-nums text-foreground">{p.items.join(", ")}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
