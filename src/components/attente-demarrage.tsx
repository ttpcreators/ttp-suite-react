import { useEffect, useRef, useState, type ReactNode } from "react";
import { WifiOff } from "@/components/icons";
import { ATTENTE_ABANDON_MS, TEXTES_ATTENTE, delaiAvantMessage, raisonAttente } from "@/lib/demarrage";
import { LangProvider, langueAppareil, useT } from "@/lib/i18n";

/**
 * Pendant l'ouverture de l'app : `children` (les blocs gris), puis un vrai message si rien ne vient.
 * Le chargement continue derrière ; l'écran part tout seul dès que l'espace est prêt.
 */
export function AttenteDemarrage({ echec = false, onRetry, onLogout, children }: { echec?: boolean; onRetry: () => void; onLogout: () => void; children: ReactNode }) {
  const [essai, setEssai] = useState(0);
  const [montre, setMontre] = useState(false);
  const [abandon, setAbandon] = useState(false);
  const [enLigne, setEnLigne] = useState(() => navigator.onLine !== false);
  const relancer = useRef(onRetry);
  relancer.current = onRetry;

  useEffect(() => {
    setMontre(false);
    setAbandon(false);
    const t = setTimeout(() => setMontre(true), delaiAvantMessage(enLigne));
    const fin = setTimeout(() => setAbandon(true), ATTENTE_ABANDON_MS);
    return () => {
      clearTimeout(t);
      clearTimeout(fin);
    };
  }, [essai, enLigne]);
  useEffect(() => {
    const revenu = () => {
      setEnLigne(true);
      relancer.current();
    };
    const perdu = () => setEnLigne(false);
    window.addEventListener("online", revenu);
    window.addEventListener("offline", perdu);
    return () => {
      window.removeEventListener("online", revenu);
      window.removeEventListener("offline", perdu);
    };
  }, []);

  if (!montre && !echec) return children;
  return (
    <LangProvider lang={langueAppareil()}>
      <Ecran
        raison={raisonAttente(enLigne, echec || abandon)}
        onRetry={() => {
          setEssai((n) => n + 1);
          onRetry();
        }}
        onLogout={onLogout}
      />
    </LangProvider>
  );
}

function Ecran({ raison, onRetry, onLogout }: { raison: keyof typeof TEXTES_ATTENTE; onRetry: () => void; onLogout: () => void }) {
  const t = useT();
  const { titre, texte } = TEXTES_ATTENTE[raison];
  return (
    <div className="grid min-h-dvh place-items-center bg-background px-8" role="status">
      <div className="flex w-full max-w-[300px] flex-col items-center text-center">
        <WifiOff aria-hidden className="h-9 w-9 text-muted-foreground" />
        <p className="mt-4 text-balance text-[20px] font-semibold tracking-tight text-foreground">{t(titre)}</p>
        <p className="mt-1.5 text-balance text-[15px] leading-snug text-muted-foreground">{t(texte)}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-6 h-11 rounded-full bg-primary px-6 text-[15px] font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          {t("Réessayer")}
        </button>
        {/* Hors ligne, se déconnecter fermerait la porte : impossible de se reconnecter sans réseau. */}
        {raison === "echec" && (
          <button type="button" onClick={onLogout} className="mt-1 h-11 px-4 text-[15px] text-muted-foreground transition-colors hover:text-foreground">
            {t("Se déconnecter")}
          </button>
        )}
      </div>
    </div>
  );
}
