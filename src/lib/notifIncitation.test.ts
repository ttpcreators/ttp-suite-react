import { describe, expect, it } from "vitest";
import { CLE_NOTIF_COUPEES, CLE_PLUS_TARD_NOTIF, etapeNotif, feuilleNotif, finPlusTardNotif, lirePlusTardNotif, PLUS_TARD_NOTIF_MS, type EtatPush } from "./notifIncitation";

const now = Date.parse("2026-11-30T09:00:00Z");
const JOUR = 86_400_000;
const base = { etat: "default" as EtatPush | null, apercu: false, plusTardJusqua: null as number | null };

describe("carte « Installe l'app / Active les notifications » de l'Accueil créateur", () => {
  it("iPhone dans Safari (hors écran d'accueil) : d'abord installer l'app", () => {
    expect(etapeNotif({ ...base, etat: "needs-install" }, now)).toBe("installer");
  });

  it("app installée, Android ou ordinateur : activer les notifications", () => {
    expect(etapeNotif({ ...base, etat: "default" }, now)).toBe("activer");
    // Autorisées une fois puis désabonnées sur cet appareil : on repropose l'activation.
    expect(etapeNotif({ ...base, etat: "disabled" }, now)).toBe("activer");
  });

  it("ne repropose pas des notifications coupées exprès (« Désactiver ») sur cet appareil", () => {
    expect(etapeNotif({ ...base, etat: "disabled", coupeesExpres: true }, now)).toBeNull();
    // Jamais activées ici : la carte reste, même avec une vieille marque.
    expect(etapeNotif({ ...base, etat: "default", coupeesExpres: true }, now)).toBe("activer");
  });

  it("disparaît dès que c'est actif, et ne s'affiche pas si c'est impossible", () => {
    expect(etapeNotif({ ...base, etat: "enabled" }, now)).toBeNull();
    expect(etapeNotif({ ...base, etat: "unsupported" }, now)).toBeNull();
  });

  it("refusées dans le téléphone : la carte dit où les autoriser", () => {
    expect(etapeNotif({ ...base, etat: "denied" }, now)).toBe("bloquees");
  });

  it("app iPhone : reçues sans bruit, on demande encore le vrai accord", () => {
    expect(etapeNotif({ ...base, etat: "discret" }, now)).toBe("activer");
  });

  it("s'ouvre toute seule à la première arrivée, puis tous les 3 jours", () => {
    expect(feuilleNotif("activer", null, now)).toBe(true);
    expect(feuilleNotif("installer", "", now)).toBe(true);
    expect(feuilleNotif("activer", String(now - JOUR), now)).toBe(false);
    expect(feuilleNotif("activer", String(now - 3 * JOUR), now)).toBe(true);
    // Horloge changée ou valeur abîmée : elle revient, elle ne disparaît jamais pour toujours.
    expect(feuilleNotif("activer", String(now + JOUR), now)).toBe(true);
    expect(feuilleNotif("activer", "abc", now)).toBe(true);
    expect(feuilleNotif("bloquees", null, now)).toBe(false);
    expect(feuilleNotif(null, null, now)).toBe(false);
  });

  it("attend de connaître l'état de l'appareil (pas de carte qui s'affiche puis disparaît)", () => {
    expect(etapeNotif({ ...base, etat: null }, now)).toBeNull();
  });

  it("reste cachée dans l'aperçu de l'agence", () => {
    expect(etapeNotif({ ...base, apercu: true }, now)).toBeNull();
    expect(etapeNotif({ ...base, etat: "needs-install", apercu: true }, now)).toBeNull();
  });

  it("« Plus tard » la replie 3 jours, puis elle revient", () => {
    const fin = finPlusTardNotif(now);
    expect(fin - now).toBe(PLUS_TARD_NOTIF_MS);
    expect(PLUS_TARD_NOTIF_MS).toBe(3 * JOUR);
    expect(etapeNotif({ ...base, plusTardJusqua: fin }, now + JOUR)).toBeNull();
    expect(etapeNotif({ ...base, etat: "needs-install", plusTardJusqua: fin }, now + JOUR)).toBeNull();
    expect(etapeNotif({ ...base, plusTardJusqua: fin }, fin)).toBe("activer");
  });
});

describe("lecture de « Plus tard »", () => {
  it("relit une date de fin valable", () => {
    const fin = finPlusTardNotif(now);
    expect(lirePlusTardNotif(String(fin), now)).toBe(fin);
  });

  it("ignore une valeur absente, illisible ou déjà passée", () => {
    expect(lirePlusTardNotif(null, now)).toBeNull();
    expect(lirePlusTardNotif(undefined, now)).toBeNull();
    expect(lirePlusTardNotif("", now)).toBeNull();
    expect(lirePlusTardNotif("demain", now)).toBeNull();
    expect(lirePlusTardNotif(String(now - 1), now)).toBeNull();
  });

  it("ne cache jamais la carte plus de 3 jours (valeur abîmée ou horloge changée)", () => {
    expect(lirePlusTardNotif(String(now + 30 * JOUR), now)).toBeNull();
  });

  it("a ses propres clés, distinctes de la carte Instagram", () => {
    expect(CLE_PLUS_TARD_NOTIF).toBe("ttp:notif-incitation:plus-tard");
    expect(CLE_NOTIF_COUPEES).toBe("ttp:push:coupees");
  });
});
