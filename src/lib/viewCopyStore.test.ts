import { describe, expect, it } from "vitest";
import { COPY_MAX_AGE_MS, makeCopyRecord } from "./viewCopy";
import { CopyStore, LS_PREFIX, OWNER_KEY, clearStorageCopies, memoryBackend, storageBackend, storageOwner, type CopyBackend, type OwnerStore } from "./viewCopyStore";

const NOW = new Date(2026, 10, 30, 14, 32).getTime();
const DAY = 24 * 3600_000;

/** Stockage clé-valeur en mémoire (même interface que localStorage). */
class FakeStorage {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  keys() {
    return [...this.m.keys()];
  }
}

function memoryOwner(): OwnerStore & { value: string | null } {
  const o = {
    value: null as string | null,
    get: () => o.value,
    set: (uid: string) => {
      o.value = uid;
    },
    clear: () => {
      o.value = null;
    },
  };
  return o;
}

/** Un « appareil » : la même copie et le même propriétaire, relus par un nouveau CopyStore à chaque ouverture. */
function device() {
  const backend = memoryBackend();
  const owner = memoryOwner();
  let now = NOW;
  const open = (b: CopyBackend = backend) => new CopyStore({ open: async () => b, owner, now: () => now, debounceMs: 5 });
  return {
    backend,
    owner,
    open,
    setNow: (t: number) => {
      now = t;
    },
  };
}

describe("CopyStore", () => {
  it("première ouverture : rien à lire, le compte est noté", async () => {
    const d = device();
    const s = d.open();
    expect(await s.prepare("compte-a")).toEqual({ uid: "compte-a", entries: [], profile: null });
    expect(d.owner.value).toBe("compte-a");
  });

  it("écrit seulement les écrans de la liste blanche, une fois le compte activé", async () => {
    const d = device();
    const s = d.open();
    await s.prepare("compte-a");
    s.write("compte-a", "todos", [{ id: "t1" }]);
    await s.flush();
    expect(d.backend.rows.size).toBe(0); // pas encore activé (rôle agence pas confirmé)

    s.enable("compte-a");
    s.write("compte-a", "todos", [{ id: "t1" }]);
    s.write("compte-a", "invoices", [{ id: "f1", amount: 1200 }]);
    s.write("compte-a", "relanceInvoices", [{ id: "f1" }]);
    s.write("compte-b", "events", [{ id: "e1" }]);
    await s.flush();
    expect([...d.backend.rows.keys()]).toEqual(["compte-a|todos"]);
  });

  it("à l'ouverture suivante, rend la copie du même compte", async () => {
    const d = device();
    const s = d.open();
    await s.prepare("compte-a");
    s.enable("compte-a");
    s.write("compte-a", "todos", [{ id: "t1" }]);
    s.write("compte-a", "events", [{ id: "e1" }]);
    await s.flush();
    await s.saveProfile("compte-a", { role: "agency", agency_role: "founder" });

    d.setNow(NOW + 3600_000);
    const again = await d.open().prepare("compte-a");
    expect(again.entries.map((e) => e.key).sort()).toEqual(["events", "todos"]);
    expect(again.entries.find((e) => e.key === "todos")).toEqual({ key: "todos", value: [{ id: "t1" }], at: NOW });
    expect(again.profile).toEqual({ role: "agency", agency_role: "founder" });
  });

  it("changement de compte : tout est effacé avant de lire", async () => {
    const d = device();
    const s = d.open();
    await s.prepare("compte-a");
    s.enable("compte-a");
    s.write("compte-a", "todos", [{ id: "t1" }]);
    await s.flush();
    await s.saveProfile("compte-a", { role: "agency", agency_role: "member" });

    const other = await d.open().prepare("compte-b");
    expect(other).toEqual({ uid: "compte-b", entries: [], profile: null });
    expect(d.backend.rows.size).toBe(0);
    expect(d.owner.value).toBe("compte-b");
  });

  it("une copie posée sous un autre compte n'est jamais rendue, même si le propriétaire noté correspond", async () => {
    const d = device();
    d.owner.set("compte-a");
    const stray = makeCopyRecord("compte-b", "todos", [{ id: "x" }], NOW)!;
    await d.backend.put(stray);
    const got = await d.open().prepare("compte-a");
    expect(got.entries).toEqual([]);
    await new Promise((r) => setTimeout(r, 0));
    expect(d.backend.rows.has(stray.id)).toBe(false);
  });

  it("au-delà de 7 jours, la copie est ignorée puis effacée", async () => {
    const d = device();
    const s = d.open();
    await s.prepare("compte-a");
    s.enable("compte-a");
    s.write("compte-a", "collabs", [{ id: "c1" }]);
    await s.flush();
    await s.saveProfile("compte-a", { role: "agency", agency_role: "member" });

    d.setNow(NOW + COPY_MAX_AGE_MS + DAY);
    const late = await d.open().prepare("compte-a");
    expect(late.entries).toEqual([]);
    expect(late.profile).toBeNull();
    await new Promise((r) => setTimeout(r, 0));
    expect(d.backend.rows.size).toBe(0);
  });

  it("déconnexion : tout est effacé, le compte n'est plus noté, les écritures en attente tombent", async () => {
    const d = device();
    const s = d.open();
    await s.prepare("compte-a");
    s.enable("compte-a");
    s.write("compte-a", "todos", [{ id: "t1" }]);
    await s.flush();
    s.write("compte-a", "events", [{ id: "e1" }]); // en attente
    await s.wipe();
    await s.flush();
    await new Promise((r) => setTimeout(r, 20));
    expect(d.backend.rows.size).toBe(0);
    expect(d.owner.value).toBeNull();
    // Plus d'écriture après l'effacement, même si la page range encore quelque chose.
    s.write("compte-a", "todos", [{ id: "t2" }]);
    await s.flush();
    expect(d.backend.rows.size).toBe(0);
  });

  it("un effacement pendant une écriture ne laisse rien sur l'appareil", async () => {
    const d = device();
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    // L'ouverture de la copie traîne : l'écriture attend, l'effacement arrive entre-temps.
    const s = new CopyStore({ open: () => gate.then(() => d.backend), owner: d.owner, now: () => NOW, debounceMs: 5 });
    d.owner.set("compte-a");
    void s.prepare("compte-a");
    s.enable("compte-a");
    s.write("compte-a", "todos", [{ id: "t1" }]);
    const writing = s.flush();
    const wiping = s.wipe();
    release();
    await Promise.all([writing, wiping]);
    expect(d.backend.rows.size).toBe(0);
  });

  it("rôle autre qu'agence : le rôle retenu est oublié", async () => {
    const d = device();
    const s = d.open();
    await s.prepare("compte-a");
    await s.saveProfile("compte-a", { role: "agency", agency_role: "founder" });
    await s.saveProfile("compte-a", null);
    expect((await d.open().prepare("compte-a")).profile).toBeNull();
  });

  it("copie lue trop tard : rien n'est rendu tant que la lecture n'est pas finie", async () => {
    const d = device();
    const s = d.open();
    const p = s.prepare("compte-a");
    expect(s.stagedFor("compte-a")).toBeNull();
    await p;
    expect(s.stagedFor("compte-a")).toEqual({ uid: "compte-a", entries: [], profile: null });
    expect(s.stagedFor("compte-b")).toBeNull();
  });

  it("sans stockage disponible, rien ne casse", async () => {
    const owner = memoryOwner();
    const s = new CopyStore({ open: async () => null, owner, now: () => NOW, debounceMs: 5 });
    expect(await s.prepare("compte-a")).toEqual({ uid: "compte-a", entries: [], profile: null });
    s.enable("compte-a");
    s.write("compte-a", "todos", [1]);
    await s.flush();
    await s.saveProfile("compte-a", { role: "agency", agency_role: "member" });
    await s.wipe();
  });
});

describe("repli localStorage", () => {
  it("range, relit, efface seulement ses propres clés", async () => {
    const st = new FakeStorage();
    st.setItem("ttp:ui:briefs:vue", "list");
    st.setItem(OWNER_KEY, "compte-a");
    const b = storageBackend(st);
    const rec = makeCopyRecord("compte-a", "todos", [{ id: "t1" }], NOW)!;
    await b.put(rec);
    expect(st.getItem(LS_PREFIX + rec.id)).not.toBeNull();
    expect(await b.all()).toEqual([rec]);
    await b.remove([rec.id]);
    expect(await b.all()).toEqual([]);
    await b.put(rec);
    await b.clear();
    expect(st.keys().sort()).toEqual([OWNER_KEY, "ttp:ui:briefs:vue"].sort());
  });

  it("plafond de taille : une copie trop lourde n'est pas gardée et l'ancienne part", async () => {
    const st = new FakeStorage();
    const b = storageBackend(st, 600);
    const small = makeCopyRecord("u1", "todos", [{ id: "t1" }], NOW)!;
    await b.put(small);
    expect(await b.all()).toHaveLength(1);
    const big = makeCopyRecord("u1", "todos", [{ text: "x".repeat(800) }], NOW)!;
    await b.put(big);
    expect(await b.all()).toEqual([]);
    // Les autres clés comptent dans le plafond.
    const ev = makeCopyRecord("u1", "events", [{ text: "y".repeat(300) }], NOW)!;
    const td = makeCopyRecord("u1", "todos", [{ text: "z".repeat(300) }], NOW)!;
    await b.put(ev);
    await b.put(td);
    expect((await b.all()).map((r) => (r as { key: string }).key)).toEqual(["events"]);
  });

  it("stockage plein : l'écriture échoue sans casser, rien de périmé ne reste", async () => {
    const st = new FakeStorage();
    const b = storageBackend(st);
    const rec = makeCopyRecord("u1", "todos", [{ id: "t1" }], NOW)!;
    await b.put(rec);
    st.setItem = () => {
      throw new Error("QuotaExceededError");
    };
    await b.put(makeCopyRecord("u1", "todos", [{ id: "t2" }], NOW)!);
    expect(await b.all()).toEqual([]);
  });

  it("propriétaire noté à part, effacé avec la copie", () => {
    const st = new FakeStorage();
    const o = storageOwner(() => st);
    expect(o.get()).toBeNull();
    o.set("compte-a");
    expect(st.getItem(OWNER_KEY)).toBe("compte-a");
    st.setItem(LS_PREFIX + "compte-a|todos", "{}");
    clearStorageCopies(st);
    expect(st.getItem(LS_PREFIX + "compte-a|todos")).toBeNull();
    expect(o.get()).toBe("compte-a");
    o.clear();
    expect(o.get()).toBeNull();
    // Stockage inaccessible (mode privé) : pas d'erreur.
    const blocked = storageOwner(() => {
      throw new Error("SecurityError");
    });
    expect(blocked.get()).toBeNull();
    blocked.set("x");
    blocked.clear();
  });

  it("de bout en bout : déconnexion puis autre compte sur le même appareil", async () => {
    const st = new FakeStorage();
    const owner = storageOwner(() => st);
    const open = () => new CopyStore({ open: async () => storageBackend(st), owner, now: () => NOW, debounceMs: 5, clearExtra: () => clearStorageCopies(st) });
    const a = open();
    await a.prepare("compte-a");
    a.enable("compte-a");
    a.write("compte-a", "mails:list:inbox", { threads: [{ threadId: "t1", subject: "Brief", snippet: "Le budget" }] });
    await a.flush();
    expect(st.keys().some((k) => k.startsWith(LS_PREFIX))).toBe(true);
    expect(JSON.stringify([...st.keys()].map((k) => st.getItem(k)))).not.toContain("budget");
    await a.wipe();
    expect(st.keys()).toEqual([]);
    expect((await open().prepare("compte-b")).entries).toEqual([]);
  });
});
