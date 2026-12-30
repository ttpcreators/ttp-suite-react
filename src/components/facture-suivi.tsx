import { useState } from "react";
import { ObjectCollabLink } from "@/components/collab-links";
import { TextField } from "@/components/ui/form";
import { Spin } from "@/components/ui/loader";
import { parseAmount } from "@/lib/appState";
import { fmtRate } from "@/lib/factureHtml";
import { parseFxRate } from "@/lib/money";

/**
 * Fiche d'une facture émise : ce qui reste modifiable. La commission, le taux de change et la collab
 * servent au suivi de l'agence et ne sont jamais imprimés.
 */
export function FactureSuivi({ id, creator, commissionRate, currency, fxRate, onSave }: {
  id: string;
  creator: string | null;
  commissionRate: number;
  currency?: string;
  fxRate?: number;
  onSave: (s: { commissionRate: number; fxRate?: number }) => Promise<boolean>;
}) {
  const [com, setCom] = useState(fmtRate(commissionRate));
  const [fx, setFx] = useState(fxRate ? fmtRate(fxRate) : "");
  const [envoi, setEnvoi] = useState(false);
  const devise = !!currency && currency !== "EUR";
  const taux = parseAmount(com);
  const change = devise ? (parseFxRate(fx) ?? undefined) : undefined;
  const modifie = taux !== commissionRate || (devise && change !== fxRate);
  const enregistrer = async () => {
    setEnvoi(true);
    await onSave({ commissionRate: taux, fxRate: change });
    setEnvoi(false);
  };
  return (
    <div className="mt-4">
      <div className="mb-2 text-[12px] text-muted-foreground">Interne, non imprimé</div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField label="Commission agence (%)" value={com} onChange={setCom} keyboard="decimal" />
        {devise && <TextField label={`Valeur d'1 ${currency} en euros`} value={fx} onChange={setFx} keyboard="decimal" placeholder="ex. 0,92" />}
        <ObjectCollabLink table="invoices" id={id} creator={creator} withLabel />
      </div>
      {modifie && (
        <button type="button" onClick={() => void enregistrer()} disabled={envoi} className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-medium text-primary-foreground disabled:opacity-60">
          {envoi && <Spin size={14} />} Enregistrer
        </button>
      )}
    </div>
  );
}
