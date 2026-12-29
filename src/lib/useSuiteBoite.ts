import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listMails, type MailList, type MailThreadLite } from "@/lib/creatorMail";
import { garderLaSuite, memeSuite, reunir, type PageTokens } from "@/lib/creatorMailPages";

type Suite = { threads: MailThreadLite[]; next: PageTokens | null; pages: number };
type Resultats = Suite & { q: string; etat: "cherche" | "ok" | "incomplet" | "rate" };

const VIDE: Suite = { threads: [], next: null, pages: 0 };
const AUCUN: MailThreadLite[] = [];
const PAUSE = 450; // ms sans frappe avant de chercher
const PAGES_PAR_CLIC = 3;

/**
 * La boîte du créateur au-delà de la première page : « Voir plus » charge les échanges plus anciens,
 * et la recherche va dans toute la boîte, pas seulement dans ce qui est affiché. Avec une ancienne
 * version du serveur, il n'y a ni suite ni recherche : la première page se filtre sur place.
 */
export function useSuiteBoite(premiere: MailThreadLite[] | null, creator: string | undefined, q: string) {
  const [suite, setSuite] = useState<Suite>(VIDE);
  const [res, setRes] = useState<Resultats | null>(null);
  const [sait, setSait] = useState(false); // le serveur sait donner la suite et chercher
  const [occupe, setOccupe] = useState(false);
  const [essai, setEssai] = useState(0);
  const boite = useRef(0); // change avec le créateur : une réponse en retard ne va pas chez un autre
  const ratee = useRef<PageTokens | null>(null);

  /** Autre créateur, ou boîte rouverte : on repart de la première page. */
  const vider = useCallback(() => {
    boite.current++;
    ratee.current = null;
    setSuite(VIDE);
    setRes(null);
    setSait(false);
    setOccupe(false);
  }, []);

  /** La première page vient d'être (re)lue. `fresh` (« Actualiser ») repart d'elle seule. */
  const premierePageLue = useCallback((r: MailList, avant: MailThreadLite[] | null, fresh: boolean) => {
    const next = r.nextPageTokens ?? null;
    setSait(r.nextPageTokens !== undefined);
    setSuite((s) => (!next || fresh || !s.pages ? { ...VIDE, next } : { ...s, threads: garderLaSuite(avant ?? [], r.threads, s.threads) }));
  }, []);

  /** Un statut ou une remarque a changé : la suite et les résultats suivent, comme la première page. */
  const changer = useCallback((f: (l: MailThreadLite[]) => MailThreadLite[]) => {
    const dans = <S extends Suite>(s: S): S => {
      const threads = f(s.threads);
      return threads === s.threads ? s : { ...s, threads };
    };
    setSuite(dans);
    setRes((r) => (r ? dans(r) : r));
  }, []);

  const cherchable = sait && q.length >= 2;
  useEffect(() => {
    if (!cherchable) return;
    let alive = true;
    const attente = window.setTimeout(() => {
      setRes((r) => ({ ...(r?.q === q ? r : { ...VIDE, q }), etat: "cherche" }));
      listMails(creator, { q }).then(
        (r) => alive && setRes({ q, threads: r.threads, next: r.nextPageTokens ?? null, pages: 1, etat: r.partial ? "incomplet" : "ok" }),
        () => alive && setRes({ ...VIDE, q, etat: "rate" }),
      );
    }, PAUSE);
    return () => {
      alive = false;
      window.clearTimeout(attente);
    };
  }, [cherchable, q, creator, essai]);

  const base = useMemo(() => reunir(premiere, suite.threads), [premiere, suite.threads]);
  const resultats = cherchable && res?.q === q ? res : null;
  const next = q ? resultats?.next ?? null : suite.next;

  /**
   * « Voir plus » : lit la suite de la liste, ou des résultats de la recherche, jusqu'à montrer au
   * moins un échange de plus dans la vue choisie (`visible`), sans dépasser trois pages par clic.
   * Rend l'erreur s'il y en a une.
   */
  const voirPlus = async (visible: (t: MailThreadLite) => boolean): Promise<unknown> => {
    if (occupe || !next) return null;
    const ici = boite.current;
    const deja = new Set([...base, ...(resultats?.threads ?? [])].map((t) => t.id));
    setOccupe(true);
    try {
      let page: PageTokens | null = next;
      for (let i = 0; i < PAGES_PAR_CLIC && page; i++) {
        const demandee: PageTokens = page;
        const r = await listMails(creator, { pageTokens: demandee, q: q || undefined });
        if (ici !== boite.current) return null;
        // Page mal lue : le prochain clic la redemande, une seule fois.
        page = r.partial && !memeSuite(demandee, ratee.current) ? demandee : r.nextPageTokens ?? null;
        ratee.current = r.partial ? demandee : null;
        const ajouter = <S extends Suite>(s: S): S => ({ ...s, threads: reunir(s.threads, r.threads), next: page, pages: s.pages + 1 });
        if (q) setRes((s) => (s?.q === q ? ajouter(s) : s));
        else setSuite(ajouter);
        if (r.partial || r.threads.some((t) => !deja.has(t.id) && visible(t))) break;
      }
      return null;
    } catch (e) {
      return ici === boite.current ? e : null;
    } finally {
      if (ici === boite.current) setOccupe(false);
    }
  };

  return {
    /** Tout ce qui est chargé (première page et suite), du plus récent au plus ancien. */
    base,
    /** Échanges trouvés par le serveur pour la recherche en cours. */
    trouves: resultats?.threads ?? AUCUN,
    sait,
    /** Il reste des échanges à charger (dans la liste, ou dans les résultats de la recherche). */
    encore: !!next,
    /** La liste (hors recherche) n'est pas chargée en entier : ses nombres sont des minimums. */
    incomplete: !!suite.next,
    occupe,
    recherche: !cherchable ? null : resultats?.etat ?? "cherche",
    rechercher: () => {
      setRes((r) => r && { ...r, etat: "cherche" });
      setEssai((n) => n + 1);
    },
    voirPlus, premierePageLue, changer, vider,
  };
}
