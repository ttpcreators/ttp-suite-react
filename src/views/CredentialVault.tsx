import { useEffect, useState } from "react";
import { KeyRound, Copy, Plus, Trash2, Save } from "@/components/icons";
import { useAppStateKey, updateAppStateKey } from "@/lib/appState";
import { toast } from "@/components/ui/toast";
import { TitreChamp } from "@/components/ui/titre-champ";

/**
 * Boîtes e-mail que l'agence gère pour certains créateurs : libellé, adresse, note.
 * Clé `credVault`, dans sa propre ligne réservée aux fondateurs (RLS, SQL du 13/12) et jamais
 * gardée sur l'appareil (lue par cette page seule). Les MOTS DE PASSE ne sont
 * plus dans l'app (choix de Marc, 2 nov. 2026, audit n° 29) : ils vivent dans un
 * gestionnaire de mots de passe. Un ancien mot de passe encore en base n'est jamais
 * affiché ni copié ; il est conservé tel quel à l'enregistrement, en attendant sa purge.
 * Utilisé dans Accès → sous-page « E-mails créateurs ».
 */
type CredEntry = { id: string; label: string; email: string; password?: string; note: string };
const CRED_KEY = "credVault";
let _cid = 0;
const cid = () => `c${Date.now().toString(36)}${(_cid += 1)}`;
const CIN = "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none transition-shadow focus:border-primary focus:ring-2 focus:ring-primary/15";

export function CredentialVault() {
  const { data, loading, error } = useAppStateKey<CredEntry[]>(CRED_KEY, (v) => (Array.isArray(v) ? (v as CredEntry[]) : []));
  const [list, setList] = useState<CredEntry[] | null>(null);
  // Copie telle que chargée + suppressions : à l'enregistrement, seules MES modifications
  // sont fusionnées dans la liste relue (celles d'un collègue entre-temps sont gardées).
  const [base, setBase] = useState<CredEntry[]>([]);
  const [deleted, setDeleted] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  // Initialisée UNE fois (ne pas écraser une saisie en cours à chaque rafraîchissement).
  useEffect(() => {
    if (!loading && !error && list === null) {
      setList((data ?? []).slice());
      setBase((data ?? []).slice());
    }
  }, [loading, error, data, list]);

  const rows = list ?? [];
  const add = () => setList([{ id: cid(), label: "", email: "", note: "" }, ...rows]);
  const edit = (id: string, patch: Partial<CredEntry>) => setList(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const del = (id: string) => { setList(rows.filter((r) => r.id !== id)); setDeleted((d) => [...d, id]); setConfirmDel(null); };
  const copy = async (text: string, what: string) => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text); toast(`${what} copié ✓`); } catch { toast("Copie impossible"); }
  };
  const save = async () => {
    if (saving || list === null) return; // jamais d'écriture tant que la liste n'est pas chargée
    setSaving(true);
    try {
      // N'applique que mes changements (ajouts, modifs, suppressions) sur la liste À JOUR,
      // et les réapplique si un autre poste a écrit entre-temps.
      const before = new Map(base.map((r) => [r.id, JSON.stringify(r)]));
      const mine = rows.filter((r) => before.get(r.id) !== JSON.stringify(r)); // nouveaux ou modifiés
      const mineIds = new Set(mine.map((r) => r.id));
      const res = await updateAppStateKey<CredEntry[]>(CRED_KEY, (raw) => {
        const fresh: CredEntry[] = Array.isArray(raw) ? (raw as CredEntry[]) : [];
        return [
          ...mine.filter((r) => !fresh.some((f) => f.id === r.id)), // mes ajouts, en tête
          ...fresh.filter((f) => !deleted.includes(f.id)).map((f) => (mineIds.has(f.id) ? mine.find((r) => r.id === f.id)! : f)),
        ];
      });
      if (res.etat !== "ok") return res.etat === "erreur" ? toast("Erreur, réessaie") : undefined;
      const merged = res.valeur;
      setList(merged);
      setBase(merged);
      setDeleted([]);
      toast("Coffre enregistré ✓");
    } catch {
      toast("Lecture impossible : rien n'a été enregistré, réessaie");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-[24px] bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><KeyRound className="h-4 w-4" /></span>
          <div>
            <div className="text-sm font-semibold text-foreground">Boîtes e-mail des créateurs</div>
            <div className="text-[11px] text-faint">Les boîtes que tu gères. Agence uniquement. Les mots de passe ne sont plus dans l'app : garde-les dans ton gestionnaire de mots de passe.</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={add} className="flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
            <Plus className="h-3.5 w-3.5" /> Ajouter
          </button>
          <button type="button" onClick={save} disabled={saving || loading || list === null} className="flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-[12px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50">
            <Save className="h-3.5 w-3.5" /> {saving ? "…" : "Enregistrer"}
          </button>
        </div>
      </div>

      <div className="mt-4">
        {error && list === null ? (
          <div className="rounded-xl border border-dashed border-border bg-panel/40 px-4 py-8 text-center text-[13px] text-muted-foreground">
            Lecture du coffre impossible pour l'instant. Recharge la page (rien n'a été modifié).
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-panel/40 px-4 py-8 text-center text-[13px] text-muted-foreground">
            Aucune boîte enregistrée. « Ajouter » crée une entrée (créateur, e-mail, note).
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {rows.map((r) => (
              <div key={r.id} className="rounded-xl border border-border bg-panel/40 p-3.5">
                <div className="mb-2 flex items-center gap-2">
                  <input value={r.label} onChange={(e) => edit(r.id, { label: e.target.value })} placeholder="Créateur / libellé (ex : Carla, boîte pro)" className={CIN + " font-semibold"} />
                  {confirmDel === r.id ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <button type="button" onClick={() => del(r.id)} className="rounded-full bg-destructive px-2.5 py-2 text-[11px] font-semibold text-white">Supprimer</button>
                      <button type="button" onClick={() => setConfirmDel(null)} className="rounded-full border border-border px-2.5 py-2 text-[11px] font-semibold text-muted-foreground hover:bg-rowhover">Non</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setConfirmDel(r.id)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-faint transition-colors hover:bg-rowhover hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* E-mail */}
                <label className="mb-1 block text-[12px] font-medium text-muted-foreground"><TitreChamp>Adresse e-mail</TitreChamp></label>
                <div className="mb-2 flex items-center gap-2">
                  <input value={r.email} onChange={(e) => edit(r.id, { email: e.target.value })} placeholder="prenom@domaine.com" autoComplete="off" spellCheck={false} className={CIN} />
                  <button type="button" onClick={() => copy(r.email, "E-mail")} title="Copier l'e-mail" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-rowhover hover:text-foreground">
                    <Copy className="h-4 w-4" />
                  </button>
                </div>

                {/* Note */}
                <input value={r.note} onChange={(e) => edit(r.id, { note: e.target.value })} placeholder="Note (ex : hébergeur, où est rangé le mot de passe)" className={CIN + " mt-2 text-[12px]"} />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
