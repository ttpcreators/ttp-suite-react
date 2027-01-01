import { useState } from "react";
import { Eye, Search } from "@/components/icons";
import { CarteAction } from "@/components/ui/carte-action";
import { CarteTotal } from "@/components/ui/carte-total";
import { EmptyState } from "@/components/ui/empty-state";
import { HelpTip } from "@/components/ui/help-tip";
import { ListeLongue } from "@/components/ui/liste-longue";
import { LoadingRows } from "@/components/ui/loading";
import { LogoMarque } from "@/components/ui/logo-marque";
import { StatusPill } from "@/components/ui/status-pill";
import { Tabs } from "@/components/ui/animated-tabs";
import { useIosPhone } from "@/components/mobile/ios-sheet";
import { buildDeepLink, openDeepLink } from "@/lib/deepLink";
import { matchQuery, useSearch } from "@/lib/search";
import { nomPage, nomPersonne, parPersonne, phraseSuivi, trierPages, type Filtre, type LigneSuivi, type PersonneSuivie } from "@/lib/suiviLiens";
import { useSuiviContact, useSuiviLiens } from "@/lib/suiviLiensDb";
import { useStickyState } from "@/lib/useStickyState";

/*
 * Qui a ouvert les media kits et les pages de vente envoyés (Gianni et Marc, 1er janv. 2027) : la liste de la page
 * « Envois » et les lignes de la fiche d'un contact. Règles : src/lib/suiviLiens.ts, docs/suivi-liens.md.
 */

const AIDE = "« Pas ouvert » : le lien n'a pas été ouvert, mais le mail a pu être lu. Un créateur en copie ou un collègue qui ouvre le lien compte aussi.";

function Pages({ lignes, noms }: { lignes: LigneSuivi[]; noms?: Record<string, string> }) {
  return (
    <ul className="pile-groupee flex flex-col gap-1.5">
      {lignes.map((l) => (
        <li key={l.page} className="flex items-center justify-between gap-3 rounded-[16px] bg-panel px-3 py-2">
          <span className="min-w-0">
            <span className="block truncate text-[13px] text-foreground">{nomPage(l.page, noms)}</span>
            <span className="block truncate text-[12px] text-muted-foreground">{phraseSuivi(l)}</span>
          </span>
          <StatusPill tone={l.ouvertures ? "ok" : "closed"}>{l.ouvertures ? "Ouvert" : "Pas ouvert"}</StatusPill>
        </li>
      ))}
    </ul>
  );
}

/** Sur la fiche d'un contact. Rien ne s'affiche tant qu'aucun lien suivi ne lui a été envoyé. */
export function LiensDuContact({ email }: { email: string | null | undefined }) {
  const lignes = useSuiviContact(email);
  if (!lignes?.length) return null;
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-semibold text-foreground">Liens envoyés <HelpTip title="Ouvert ou pas">{AIDE}</HelpTip></h3>
      <Pages lignes={trierPages(lignes)} />
    </section>
  );
}

/** Page « Envois », onglet « Media kits ». */
export function LiensOuverts() {
  const { etat, lignes, contacts, pages } = useSuiviLiens();
  const [filtre, setFiltre] = useStickyState<Filtre>("envois:liens", ["ouverts", "pas"], "ouverts");
  const [choisi, setChoisi] = useState<string | null>(null);
  const phone = useIosPhone();
  const { query } = useSearch();

  if (etat === "lecture") return <LoadingRows label="Chargement" />;
  if (etat === "absente") return <EmptyState icon={Eye} title="Bientôt prête" text="Tes prochains media kits envoyés s'afficheront ici, avec ceux qui les ont ouverts." />;
  if (etat === "erreur") return <EmptyState icon={Eye} title="Lecture impossible" text="Vérifie ta connexion : la page se relit toute seule." />;
  const tous = parPersonne(lignes, contacts);
  if (!tous.length) return <EmptyState icon={Eye} title="Aucun lien envoyé" text="Envoie un media kit ou une page de vente par mail : il s'affiche ici." />;

  const ouverts = tous.filter((p) => p.ouvertures > 0);
  const visibles = tous.filter((p) => (filtre === "ouverts") === p.ouvertures > 0)
    .filter((p) => matchQuery(query, nomPersonne(p), p.email, p.contact?.person ?? "", ...p.pages.map((l) => nomPage(l.page, pages))));
  const ouvert = tous.find((p) => p.email === choisi);
  const part = `${Math.round((ouverts.length / tous.length) * 100)} %`;

  const rendre = (p: PersonneSuivie) => (
    <button key={p.email} type="button" onClick={() => setChoisi(p.email)} className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-rowhover iphone:[--retrait:70px]">
      <LogoMarque marque={nomPersonne(p)} email={p.email} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-titre leading-snug text-foreground">{nomPersonne(p)}</span>
        <span className="block truncate text-[13px] leading-snug text-muted-foreground">{[nomPage(p.pages[0].page, pages), phraseSuivi(p.pages[0])].filter(Boolean).join(" · ")}</span>
      </span>
    </button>
  );

  return (
    <div className="space-y-4">
      {phone ? (
        <CarteTotal label="Ont ouvert" valeur={`${ouverts.length} sur ${tous.length}`} blocs={[{ label: "Part", valeur: part }, { label: "Pas ouvert", valeur: String(tous.length - ouverts.length) }]} />
      ) : (
        <div className="tuiles grid grid-cols-3 gap-x-4 rounded-[24px] bg-surface p-5 sm:p-6">
          {([["Ont ouvert", ouverts.length], ["Pas ouvert", tous.length - ouverts.length], ["Part", part]] as const).map(([l, v]) => (
            <div key={l} className="min-w-0 px-1 py-1">
              <div className="truncate text-[13px] text-muted-foreground">{l}</div>
              <div className="mt-1.5 text-[26px] font-extralight leading-none tracking-[-0.03em] tabular-nums text-foreground sm:text-[36px]">{v}</div>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <Tabs label="Ouverts ou non" size="sm" value={filtre} onValueChange={(v) => setFiltre(v as Filtre)} items={[{ value: "ouverts", label: "Ouverts" }, { value: "pas", label: "Pas ouverts" }]} />
        <HelpTip title="Ouvert ou pas">{AIDE}</HelpTip>
      </div>
      {visibles.length ? (
        <div className="lignes divide-y divide-border overflow-hidden rounded-[20px] border border-border bg-surface shadow-card iphone:divide-y-0">
          <ListeLongue id={`liens:${filtre}`} balise="div" ligne={67} lignes={visibles} rendre={rendre} paquet="divide-y divide-border iphone:divide-y-0" />
        </div>
      ) : query ? <EmptyState icon={Search} title={`Aucun résultat pour « ${query} »`} /> : <EmptyState icon={Eye} title="Aucun" />}
      {ouvert && (
        <CarteAction onClose={() => setChoisi(null)} label={nomPersonne(ouvert)}>
          <div className="flex flex-col gap-4 p-5">
            <div>
              <h2 className="text-[20px] font-semibold leading-tight text-foreground">{nomPersonne(ouvert)}</h2>
              <p className="mt-0.5 truncate text-[13px] text-muted-foreground">{ouvert.email}</p>
            </div>
            <Pages lignes={ouvert.pages} noms={pages} />
            {ouvert.contact && (
              <button type="button" onClick={() => { const id = ouvert.contact!.id; setChoisi(null); openDeepLink(buildDeepLink({ open: "view", view: "contacts", item: id })); }} className="flex h-11 items-center justify-center rounded-full bg-primary px-5 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90">Voir la fiche</button>
            )}
          </div>
        </CarteAction>
      )}
    </div>
  );
}
