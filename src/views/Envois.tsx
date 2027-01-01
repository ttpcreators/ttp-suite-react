import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Ban, Copy, FileText, Search, Send, Undo2 } from "@/components/icons";
import { LiensOuverts } from "@/components/liens-ouverts";
import { TtpSend } from "@/components/icons/ttp-icons";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import type { MailPrefill } from "@/components/mail-tools";
import { CarteAction, ListeActions, type LigneAction } from "@/components/ui/carte-action";
import { CarteTotal } from "@/components/ui/carte-total";
import { EmptyState } from "@/components/ui/empty-state";
import { TitreGroupe } from "@/components/ui/ligne-reglage";
import { ListeLongue } from "@/components/ui/liste-longue";
import { LoadingRows } from "@/components/ui/loading";
import { FolderTabs } from "@/components/ui/folder-tabs";
import { LogoMarque } from "@/components/ui/logo-marque";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/toast";
import { useAppState, type AppState } from "@/lib/appState";
import { lazyImport } from "@/lib/appUpdate";
import { colKey } from "@/lib/briefStatus";
import { fmtDay, fmtDayTime } from "@/lib/dates";
import { ETATS_ENVOI, etatEnvoi, mailRelanceEnvoi, pourQui, titreEnvoi, type Envoi, type EtatEnvoi } from "@/lib/envois";
import { adresseEnvoi, copierLienEnvoi, fermerEnvoi, useEnvois } from "@/lib/envoisDb";
import { openLater } from "@/lib/openLater";
import { useIntent } from "@/lib/openIntent";
import { matchQuery, useSearch } from "@/lib/search";
import { supabase } from "@/lib/supabase";
import { useStickyState } from "@/lib/useStickyState";

const NewMailDialog = lazy(lazyImport(() => import("@/components/mail-tools").then((m) => ({ default: m.NewMailDialog }))));

/*
 * « Envois » (Marc, 31 déc. 2026) : les briefs, bilans, factures et contrats partis par lien, qui les a bien reçus,
 * et qui relancer. Règles : src/lib/envois.ts. Un membre ne voit ni facture, ni avoir, ni devis (RLS).
 */

const GROUPES: { titre: string; etats: EtatEnvoi[] }[] = [
  { titre: "À relancer", etats: ["relancer"] },
  { titre: "Envoyés", etats: ["envoye"] },
  { titre: "Reçus", etats: ["recu"] },
  { titre: "Terminés", etats: ["fini", "ferme", "expire"] },
];
const MONO = new Set(["facture", "avoir"]);

type Ligne = { id?: unknown; status?: unknown };
const finisDe = (l: unknown, fini: (statut: string) => boolean): string[] => (Array.isArray(l) ? (l as Ligne[]) : []).filter((x) => fini(String(x?.status ?? ""))).map((x) => String(x.id));

/** Ce qui n'attend plus personne : facture payée ou annulée, devis répondu, contrat signé, brief terminé. */
function useFinis(envois: Envoi[]): Set<string> {
  const { data: app } = useAppState((s: AppState) => ({ quotes: s.quotes, marque: s.brandContractHistory, repr: s.contractHistory }));
  const [lignes, setLignes] = useState<string[]>([]);
  useEffect(() => {
    const ids = (f: (e: Envoi) => boolean) => [...new Set(envois.filter((e) => !e.recu_le && f(e)).flatMap((e) => (e.objet_id ? [e.objet_id] : [])))].slice(0, 200);
    let vif = true;
    void Promise.all([
      ["invoices", ids((e) => MONO.has(e.type)), (s: string) => s === "payee" || s === "annulee"] as const,
      ["briefs", ids((e) => e.type === "brief"), (s: string) => colKey(s) === "terminé"] as const,
    ].map(async ([table, l, fini]) => (l.length ? finisDe((await supabase.from(table).select("id,status").in("id", l)).data, fini) : []))).then((x) => vif && setLignes(x.flat()));
    return () => {
      vif = false;
    };
  }, [envois]);
  return useMemo(() => new Set([
    ...lignes, ...finisDe(app?.quotes, (s) => s !== "envoye" && s !== "brouillon"), ...finisDe(app?.marque, (s) => s === "signed"), ...finisDe(app?.repr, (s) => s === "signed"),
  ]), [lignes, app]);
}

/** Les documents à confirmer, et les media kits et pages de vente envoyés (qui les a ouverts). */
export function Envois() {
  const [vue, setVue] = useStickyState<"documents" | "liens">("envois:vue", ["documents", "liens"], "documents");
  return (
    <FolderTabs label="Sous-pages Envois" value={vue} onValueChange={(v) => setVue(v as typeof vue)} items={[{ value: "documents", label: "Documents" }, { value: "liens", label: "Media kits" }]}>
      {vue === "liens" ? <LiensOuverts /> : <DocumentsEnvoyes />}
    </FolderTabs>
  );
}

function DocumentsEnvoyes() {
  const { etat, envois, relire } = useEnvois();
  const finis = useFinis(envois);
  const phone = useIosPhone();
  const { query } = useSearch();
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [mail, setMail] = useState<(MailPrefill & { n: number }) | null>(null);
  // La notification « Facture 2026-014 : bien reçue » : son envoi s'ouvre.
  useIntent("envois:open", (id) => {
    if (id) setOuvert(id);
    relire();
  });

  if (etat === "lecture") return <LoadingRows label="Chargement" />;
  if (etat === "absente") return <EmptyState icon={TtpSend} title="Bientôt prête" text="Tes prochains envois s'afficheront ici, avec le nom de ceux qui les ont bien reçus." />;
  if (etat === "erreur") return <EmptyState icon={TtpSend} title="Lecture impossible" text="Vérifie ta connexion : la page se relit toute seule." />;

  const maintenant = Date.now();
  const etats = new Map(envois.map((e) => [e.id, etatEnvoi(e, maintenant, !!e.objet_id && finis.has(e.objet_id))]));
  const nb = (x: EtatEnvoi) => [...etats.values()].filter((v) => v === x).length;
  const visibles = envois.filter((e) => matchQuery(query, titreEnvoi(e), e.marque ?? "", e.createur ?? "", e.destinataire ?? "", e.recu_par ?? ""));
  const choisi = envois.find((e) => e.id === ouvert);

  const relancer = (e: Envoi) => {
    const n = Date.now();
    setOuvert(null);
    setMail({ key: `envoi:${e.id}`, to: e.destinataire ?? "", ...mailRelanceEnvoi(e), box: e.vers === "createur" ? "talent" : "partnerships", rev: n, n });
  };
  const actions = (e: Envoi): LigneAction[] => {
    const s = etats.get(e.id)!;
    if (s === "expire") return [];
    const fermer = async (ferme: boolean) => {
      setOuvert(null);
      if (!(await fermerEnvoi(e.id, ferme))) return void toast("Lien inchangé, réessaie");
      relire();
      toast(ferme ? "Lien fermé" : "Lien rouvert ✓", ferme ? { action: { label: "Annuler", onClick: () => void fermer(false) } } : undefined);
    };
    return [
      ...(e.recu_le || e.ferme_le ? [] : [{ key: "relancer", label: "Relancer", icon: Send, onClick: () => relancer(e) }]),
      { key: "voir", label: "Voir le document", icon: FileText, onClick: () => { setOuvert(null); void openLater(() => adresseEnvoi(e)).then((ok) => { if (!ok) toast("Document introuvable"); }); } },
      ...(e.ferme_le
        ? [{ key: "rouvrir", label: "Rouvrir le lien", icon: Undo2, onClick: () => void fermer(false) }]
        : [
            { key: "copier", label: "Copier le lien", icon: Copy, onClick: () => void copierLienEnvoi(e).then((ok) => { toast(ok ? "Lien copié ✓" : "Copie impossible, réessaie"); if (ok) setOuvert(null); }) },
            { key: "fermer", label: "Fermer le lien", icon: Ban, danger: true, onClick: () => void fermer(true) },
          ]),
    ];
  };
  const resume = (e: Envoi): string => {
    const f = e.type === "facture" ? "e" : "", s = etats.get(e.id)!;
    return [
      `Envoyé${f}${e.destinataire ? ` à ${e.destinataire}` : ""} le ${fmtDayTime(e.envoye_le)}.`,
      e.relance_le && !e.recu_le ? `Relancé${f} le ${fmtDay(e.relance_le)}.` : "",
      e.recu_le ? `Reçu${f}${e.recu_par ? ` par ${e.recu_par}` : ""} le ${fmtDayTime(e.recu_le)}.` : "",
      s === "expire" ? "Le lien a expiré : renvoie le document depuis sa page." : "",
    ].filter(Boolean).join(" ");
  };

  // La pastille dit déjà « Reçu » : la ligne dit chez qui, puis par qui et quand (dessous, sur téléphone).
  const detail = (e: Envoi) => {
    const qui = pourQui(e), quand = e.recu_le ? fmtDay(e.recu_le) : e.relance_le ? `relancé le ${fmtDay(e.relance_le)}` : fmtDay(e.envoye_le);
    if (!e.recu_le || !e.recu_par || e.recu_par === qui || !qui) return [e.recu_par || qui, quand].filter(Boolean).join(" · ");
    return <>{qui}<span className="max-md:hidden"> · </span><span className="max-md:block max-md:truncate">{e.recu_par} · {quand}</span></>;
  };
  const rendre = (e: Envoi) => {
    const s = etats.get(e.id)!, meta = ETATS_ENVOI[s];
    return (
      <div key={e.id} data-objet={e.id} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-rowhover iphone:[--retrait:70px]">
        <button type="button" onClick={() => setOuvert(e.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <LogoMarque marque={pourQui(e) || "?"} email={e.vers === "marque" ? e.destinataire : null} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-titre leading-snug text-foreground">{titreEnvoi(e)}</span>
            <span className="block truncate text-[13px] leading-snug text-muted-foreground">{detail(e)}</span>
          </span>
          {s !== "relancer" && <StatusPill tone={meta.tone} className="iphone:h-[22px]">{meta.label}</StatusPill>}
        </button>
        {s === "relancer" && (
          <button type="button" onClick={() => relancer(e)} className="flex h-9 shrink-0 items-center rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90">Relancer</button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {envois.length > 0 && (phone ? (
        <CarteTotal label="Bien reçus" valeur={`${nb("recu")} sur ${envois.length}`} blocs={[{ label: "À relancer", valeur: String(nb("relancer")) }, { label: "Envoyés", valeur: String(nb("envoye")) }]} />
      ) : (
        <div className="tuiles grid grid-cols-3 gap-x-4 rounded-[24px] bg-surface p-5 sm:p-6">
          {([["Bien reçus", nb("recu")], ["À relancer", nb("relancer")], ["Envoyés", nb("envoye")]] as const).map(([l, v]) => (
            <div key={l} className="min-w-0 px-1 py-1">
              <div className="truncate text-[13px] text-muted-foreground">{l}</div>
              <div className="mt-1.5 text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]">{v}</div>
            </div>
          ))}
        </div>
      ))}
      {!envois.length && <EmptyState icon={TtpSend} title="Aucun envoi" text="Envoie une facture, un contrat, un brief ou un bilan par mail : il s'affiche ici." />}
      {envois.length > 0 && !visibles.length && <EmptyState icon={Search} title={`Aucun résultat pour « ${query} »`} />}
      {GROUPES.map((g) => {
        const l = visibles.filter((e) => g.etats.includes(etats.get(e.id)!));
        return l.length ? (
          <section key={g.titre}>
            <TitreGroupe>{g.titre}</TitreGroupe>
            <div className="lignes divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-card iphone:divide-y-0">
              <ListeLongue id={`envois:${g.titre}`} balise="div" ligne={67} lignes={l} rendre={rendre} paquet="divide-y divide-border iphone:divide-y-0" />
            </div>
          </section>
        ) : null;
      })}

      {choisi && (
        <CarteAction onClose={() => setOuvert(null)} label={titreEnvoi(choisi)}>
          <ListeActions title={titreEnvoi(choisi)} message={resume(choisi)} onClose={() => setOuvert(null)} actions={actions(choisi)} />
        </CarteAction>
      )}
      {mail && (
        <Suspense fallback={null}>
          <NewMailDialog open floating expandKey={mail.n} defaultBox="partnerships" prefill={mail} onClose={() => setMail(null)} onReopen={() => setMail({ ...mail, n: Date.now() })} onSent={() => setTimeout(relire, 1500)} />
        </Suspense>
      )}
    </div>
  );
}
