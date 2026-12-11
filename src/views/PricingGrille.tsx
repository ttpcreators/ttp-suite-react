import { useEffect, useMemo, useState } from "react";
import { Copy, Search } from "@/components/icons";
import { Tabs } from "@/components/ui/animated-tabs";
import { CreatorAvatar } from "@/components/ui/creator-avatar";
import { HelpTip } from "@/components/ui/help-tip";
import { ConfirmDialog } from "@/components/ui/action-menu";
import { toast } from "@/components/ui/toast";
import { formatEuro } from "@/lib/appState";
import { fmtCompact } from "@/lib/timeSeries";
import { EMPTY } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { useStickyState } from "@/lib/useStickyState";
import { parseFollowers } from "@/lib/pricing";
import { detailTranches, grillePrix, prixPacks, texteGrille, type Grille } from "@/lib/prixGrille";
import { chargerRoster, chargerScouting, type ProfilPrix } from "@/lib/prixGrilleDb";
import { T_INPUT } from "./PricingTarif";

/*
 * Onglet « Grille » de la page Tarifs : le prix Instagram de chaque créateur du roster et du
 * scouting, format par format, et les packs. Méthode : src/lib/prixGrille.ts.
 * Lecture seule : rien n'est écrit, aucun prix ne part vers une marque sans Marc.
 */

const BLOCK = "rounded-[22px] bg-surface p-5";
const SMALL = "text-[11px] text-muted-foreground";
const ORIGINE_LABEL: Record<ProfilPrix["origine"], string> = { roster: "Roster", scouting: "Scouting", sportifs: "Scouting sportif" };
/** Au-delà, on demande d'affiner la recherche (la liste reste fluide). */
const MAX_LIGNES = 200;

const fold = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const pct = (n: number) => `${String(Math.round(n * 100) / 100).replace(".", ",")} %`;

type Ligne = { p: ProfilPrix; g: Grille | null };

export function PricingGrille() {
  const [origine, setOrigine] = useStickyState("tarifs:grille-origine", ["roster", "scouting"] as const, "roster");
  const [roster, setRoster] = useState<ProfilPrix[] | null | undefined>(undefined);
  const [scouting, setScouting] = useState<ProfilPrix[] | null | undefined>(undefined);
  const [recherche, setRecherche] = useState("");
  const [choisi, setChoisi] = useState<string | null>(null);
  // Vues d'un reel lues sur une capture (non enregistrées) : profil → saisie.
  const [vuesSaisies, setVuesSaisies] = useState<Record<string, string>>({});
  const [aCopier, setACopier] = useState<{ nom: string; texte: string } | null>(null);
  const [maintenant] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    void chargerRoster(maintenant).then((r) => alive && setRoster(r)).catch(() => alive && setRoster(null));
    return () => { alive = false; };
  }, [maintenant]);
  useEffect(() => {
    if (origine !== "scouting" || scouting !== undefined) return;
    let alive = true;
    void chargerScouting().then((r) => alive && setScouting(r)).catch(() => alive && setScouting(null));
    return () => { alive = false; };
  }, [origine, scouting]);

  const source = origine === "roster" ? roster : scouting;
  const lignes: Ligne[] = useMemo(() => {
    if (!source) return [];
    const q = fold(recherche);
    const out = source
      .filter((p) => !q || fold(p.nom).includes(q) || fold(p.handle).includes(q))
      .map((p) => {
        const v = vuesSaisies[p.cle];
        const vues = v?.trim() ? parseFollowers(v) : p.vues;
        return { p, g: grillePrix({ abonnes: p.abonnes, posts: p.posts, erMoyen: p.erMoyen, vues, deals: p.deals, maintenant }) };
      });
    // Scouting : les plus gros comptes d'abord ; roster : ordre de la page Créateurs.
    if (origine === "scouting") out.sort((a, b) => (b.p.abonnes ?? -1) - (a.p.abonnes ?? -1));
    return out;
  }, [source, recherche, vuesSaisies, origine, maintenant]);

  const sel = lignes.find((l) => l.p.cle === choisi) ?? null;
  const visibles = lignes.slice(0, MAX_LIGNES);

  const detail = (l: Ligne) => (
    <Detail
      l={l}
      vues={vuesSaisies[l.p.cle] ?? ""}
      onVues={(v) => setVuesSaisies((m) => ({ ...m, [l.p.cle]: v }))}
      onCopier={(texte) => setACopier({ nom: l.p.nom, texte })}
    />
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <section className={cn(BLOCK, "min-w-0 lg:col-span-7")}>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Tabs
            size="sm"
            label="Profils"
            items={[{ value: "roster", label: "Roster" }, { value: "scouting", label: "Scouting" }]}
            value={origine}
            onValueChange={(v) => { setOrigine(v as "roster" | "scouting"); setChoisi(null); }}
          />
          <label className="relative min-w-[12rem] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom ou @" aria-label="Chercher un profil" className={cn(T_INPUT, "pl-8")} />
          </label>
          <HelpTip title="Grille Instagram">
            <p>Prix d'un reel = abonnés × barème par tranches (40, 22, 16, 12 puis 10 € pour 1 000 abonnés), minimum 100 €.</p>
            <p>±15 % si l'engagement est dans le quart le plus faible ou le plus fort des comptes de même taille, ±15 % selon les vues d'un reel quand on les connaît. Jamais sous la médiane des reels déjà signés.</p>
            <p>Post 60 %, carrousel 75 %, 3 stories 35 % du reel ; UGC entre 150 et 400 € ; plancher 75 %. Prix HT, à valider par Marc.</p>
          </HelpTip>
        </div>

        {source === undefined ? (
          <div className="py-8 text-center text-[13px] text-muted-foreground">Chargement…</div>
        ) : source === null ? (
          <div className="py-8 text-center text-[13px] text-muted-foreground">Lecture impossible, réessaie dans un instant.</div>
        ) : !lignes.length ? (
          <div className="py-8 text-center text-[13px] text-muted-foreground">Aucun</div>
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(0,1fr)_repeat(4,4.75rem)] gap-2 px-2 pb-2 text-[11px] font-medium text-muted-foreground md:grid">
              <span>Profil</span>
              <span className="text-right">Reel</span>
              <span className="text-right">Carrousel</span>
              <span className="text-right">3 stories</span>
              <span className="text-right">Plancher</span>
            </div>
            <ul className="flex flex-col">
              {visibles.map((l) => {
                const on = l.p.cle === choisi;
                return (
                  <li key={l.p.cle}>
                    <button
                      type="button"
                      onClick={() => setChoisi(on ? null : l.p.cle)}
                      aria-expanded={on}
                      className={cn("grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-xl px-2 py-2 text-left transition-colors md:grid-cols-[minmax(0,1fr)_repeat(4,4.75rem)]", on ? "bg-primary/10" : "hover:bg-rowhover")}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <CreatorAvatar name={l.p.nom} photoUrl={l.p.photo} className="h-8 w-8 shrink-0" />
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium text-foreground">{l.p.nom}</span>
                          <span className="block truncate text-[11px] text-muted-foreground">
                            {[l.p.abonnes ? `${fmtCompact(l.p.abonnes)} abonnés` : "Abonnés inconnus", l.g?.aVerifier.length ? "à vérifier" : ""].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </span>
                      {l.g ? (
                        <>
                          <span className="text-right text-[13px] font-semibold tabular-nums text-foreground">{formatEuro(l.g.prix.reel)}</span>
                          <span className="hidden text-right text-[13px] tabular-nums text-foreground md:block">{formatEuro(l.g.prix.carrousel)}</span>
                          <span className="hidden text-right text-[13px] tabular-nums text-foreground md:block">{formatEuro(l.g.prix.stories)}</span>
                          <span className="hidden text-right text-[13px] tabular-nums text-muted-foreground md:block">{formatEuro(l.g.prix.plancher)}</span>
                        </>
                      ) : (
                        <span className="text-right text-[12px] text-muted-foreground md:col-span-4">{EMPTY}</span>
                      )}
                    </button>
                    {on && <div className="mb-2 mt-1 lg:hidden">{detail(l)}</div>}
                  </li>
                );
              })}
            </ul>
            {lignes.length > MAX_LIGNES && <div className={cn(SMALL, "mt-3 text-center")}>{lignes.length - MAX_LIGNES} profils de plus : affine la recherche.</div>}
          </>
        )}
      </section>

      <section className={cn(BLOCK, "hidden min-w-0 lg:sticky lg:top-4 lg:col-span-5 lg:block lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto")}>
        {sel ? detail(sel) : <div className="py-8 text-center text-[13px] text-muted-foreground">Choisis un profil pour voir ses prix et ses packs.</div>}
      </section>

      {aCopier && (
        <ConfirmDialog
          title="Prix validé par Marc ?"
          message={`Aucun prix n'est transmis à une marque sans la validation de Marc. Copier la grille de ${aCopier.nom} ?`}
          confirmLabel="Copier"
          onCancel={() => setACopier(null)}
          onConfirm={() => {
            const t = aCopier.texte;
            setACopier(null);
            navigator.clipboard?.writeText(t).then(() => toast("Copié ✓")).catch(() => toast("Copie impossible"));
          }}
        />
      )}
    </div>
  );
}

function Detail({ l, vues, onVues, onCopier }: { l: Ligne; vues: string; onVues: (v: string) => void; onCopier: (texte: string) => void }) {
  const { p, g } = l;
  const packs = g ? prixPacks(g) : [];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <CreatorAvatar name={p.nom} photoUrl={p.photo} className="h-10 w-10 shrink-0" />
        <div className="min-w-0">
          <div className="truncate text-[15px] font-semibold text-foreground">{p.nom}</div>
          <div className="truncate text-[12px] text-muted-foreground">
            {[ORIGINE_LABEL[p.origine], p.abonnes ? `${fmtCompact(p.abonnes)} abonnés Instagram` : ""].filter(Boolean).join(" · ")}
          </div>
        </div>
      </div>

      {!g ? (
        <div className="rounded-xl bg-panel p-3 text-[13px] text-muted-foreground">
          Pas d'abonnés Instagram connus : aucun prix calculé.{p.origine === "roster" ? " Son Instagram n'est pas relu par l'app." : " Relis son profil depuis la page Scouting."}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {([
              ["Reel", g.prix.reel],
              ["Post", g.prix.post],
              ["Carrousel", g.prix.carrousel],
              ["3 stories", g.prix.stories],
              ["UGC", g.prix.ugc],
              ["Plancher reel", g.prix.plancher],
            ] as const).map(([label, v]) => (
              <div key={label} className="rounded-xl bg-panel px-3 py-2">
                <div className={SMALL}>{label}</div>
                <div className="text-[15px] font-semibold tabular-nums text-foreground">{formatEuro(v)}</div>
              </div>
            ))}
          </div>

          <div>
            <div className="mb-2 text-[13px] font-semibold text-foreground">Packs</div>
            <ul className="flex flex-col gap-1.5">
              {packs.map((k) => (
                <li key={k.id} className="flex items-center justify-between gap-3 rounded-xl bg-panel px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-medium text-foreground">{k.nom}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{k.resume}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[13px] font-semibold tabular-nums text-foreground">{formatEuro(k.prix)}</span>
                    <span className="block text-[11px] tabular-nums text-muted-foreground"><s>{formatEuro(k.unitaire)}</s> · −{k.remise} %</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="mb-2 text-[13px] font-semibold text-foreground">Calcul</div>
            <ul className="flex flex-col gap-1 text-[12px] text-muted-foreground">
              {detailTranches(g.abonnes).map((t) => (
                <li key={t.de} className="flex justify-between gap-3">
                  <span>{`${t.de.toLocaleString("fr-FR")} à ${t.a.toLocaleString("fr-FR")} abonnés × ${t.eur} €`}</span>
                  <span className="tabular-nums text-foreground">{formatEuro(Math.round(t.montant))}</span>
                </li>
              ))}
              <li className="flex justify-between gap-3 font-medium text-foreground">
                <span>Prix de base d'un reel</span>
                <span className="tabular-nums">{formatEuro(Math.round(g.base))}</span>
              </li>
              <li>
                {g.engagement.er === null
                  ? `Engagement : non mesuré (${g.engagement.raison}), pas d'ajustement`
                  : `Engagement ${g.engagement.source === "lisse" ? `lissé ${pct(g.engagement.er)} sur ${g.engagement.posts} posts` : `moyen ${pct(g.engagement.er)}`} : ${g.engagement.position === "fort" ? "quart le plus fort de sa taille, +15 %" : g.engagement.position === "faible" ? "quart le plus faible de sa taille, −15 %" : "dans la moyenne de sa taille, pas d'ajustement"}`}
              </li>
              <li>
                {g.vues.ratio === null
                  ? "Vues : inconnues, pas d'ajustement"
                  : `Vues : ${String(g.vues.ratio).replace(".", ",")} fois l'attendu (28 % des abonnés)${g.vues.coef > 1 ? ", +15 %" : g.vues.coef < 1 ? ", −15 %" : ", pas d'ajustement"}`}
              </li>
              <li>
                {g.dealMediane === null
                  ? "Reels signés : aucun sur 12 mois"
                  : `Reels signés sur 12 mois : médiane ${formatEuro(g.dealMediane)}${g.releveParDeals ? ", le prix est relevé à ce niveau" : ""}`}
              </li>
            </ul>
            <label className="mt-3 flex flex-col gap-1">
              <span className={cn(SMALL, "flex items-center gap-1")}>
                Vues médianes d'un reel
                <HelpTip title="Vues d'un reel">
                  <p>À remplir avec une capture de ses statistiques Instagram (moins de 60 jours), surtout quand les likes sont masqués. Non enregistré.</p>
                </HelpTip>
              </span>
              <input inputMode="numeric" value={vues} onChange={(e) => onVues(e.target.value)} placeholder={p.vues ? String(p.vues) : "Ex : 8 000"} className={T_INPUT} />
            </label>
          </div>

          {g.aVerifier.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-xl bg-[var(--st-wait-bg)] p-3 text-[12px] text-[var(--st-wait)]">
              {g.aVerifier.map((x) => <li key={x}>{x}</li>)}
            </ul>
          )}

          <button
            type="button"
            onClick={() => onCopier(texteGrille(p.nom, g, packs, formatEuro))}
            className="flex h-10 items-center justify-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground max-md:h-11"
          >
            <Copy className="h-4 w-4" /> Copier
          </button>
          <div className="text-center text-[11px] text-faint">Prix HT indicatifs. Aucun prix transmis à une marque sans validation de Marc.</div>
        </>
      )}
    </div>
  );
}
