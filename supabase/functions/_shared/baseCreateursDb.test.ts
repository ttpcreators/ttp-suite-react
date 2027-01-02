// La Base créateurs se lit en entier : ni arrêt à une lettre de l'alphabet, ni créateur caché derrière les marques.
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { filtrer } from "../../../src/lib/demo/serveur.ts";
import { dansLaBase, type BaseRow } from "./baseCreateurs.ts";
import { lireProfilsBase } from "./baseCreateursDb.ts";

/** Le vrai client devant la base de démonstration, qui coupe à 1 000 lignes comme la vraie. */
function base(lignes: BaseRow[], panne = Infinity) {
  let pages = 0;
  const reseau = async (u: unknown) => {
    if (++pages > panne) return new Response(JSON.stringify({ message: "coupure" }), { status: 500 });
    return new Response(JSON.stringify(filtrer(lignes as never[], new URL(String(u)).searchParams).slice(0, 1000)), { status: 200, headers: { "content-type": "application/json" } });
  };
  return { sb: createClient("https://base.test", "cle", { global: { fetch: reseau as typeof fetch } }), pages: () => pages };
}
const profil = (n: number): BaseRow => {
  const username = `compte${String(n).padStart(5, "0")}`;
  if (n % 5 === 0) return { username, data: { followers: 5000, isBrand: true } };
  if (n % 5 === 1) return { username, data: { pending: true } };
  if (n % 5 === 2) return { username, data: null };
  return { username, data: { followers: n * 10, ...(n % 2 ? { isBrand: false, pending: false } : {}) } };
};
const tous = Array.from({ length: 6000 }, (_, i) => profil(i));

describe("lireProfilsBase", () => {
  it("rend chaque créateur lu, une seule fois, et rien d'autre", async () => {
    const { sb, pages } = base(tous);
    const { rows, error } = await lireProfilsBase(sb);
    expect(error).toBeNull();
    expect(rows.map((r) => r.username)).toEqual(tous.filter(dansLaBase).map((r) => r.username));
    expect(rows.length).toBe(2400);
    expect(pages()).toBe(3);
  });
  it("une tranche d'abonnés ne lit qu'elle", async () => {
    const { rows } = await lireProfilsBase(base(tous).sb, { min: 20_000, max: 30_000 });
    expect(rows.length).toBe(400);
    expect(rows.every((r) => r.data!.followers! >= 20_000 && r.data!.followers! < 30_000)).toBe(true);
  });
  it("une page illisible se dit, au lieu de passer pour la fin", async () => {
    const { rows, error } = await lireProfilsBase(base(tous, 1).sb);
    expect(error?.message).toBe("coupure");
    expect(rows.length).toBe(1000);
  });
});
