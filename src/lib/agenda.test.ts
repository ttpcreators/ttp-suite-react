import { describe, expect, it } from "vitest";
import { preparerAgenda } from "./agenda";

const O = "https://app.example";

describe("ajouter à l'agenda de l'iPhone", () => {
  it("garde l'heure, dure une heure, et ramène à l'app", () => {
    const e = preparerAgenda({ titre: " Appel Maison Alba ", date: "2027-01-05", heure: "15:30", notes: "Avec Léna", vers: "/?open=view&view=planning" }, O)!;
    expect(new Date(e.debut).getHours()).toBe(15);
    expect(new Date(e.debut).getMinutes()).toBe(30);
    expect(e.fin - e.debut).toBe(3_600_000);
    expect(e).toMatchObject({ titre: "Appel Maison Alba", journee: false, notes: "Avec Léna\n\nhttps://app.example/?open=view&view=planning" });
  });
  it("sans heure : la journée entière ; sans date : rien", () => {
    expect(preparerAgenda({ titre: "Rendu", date: "2027-01-05", heure: "—" }, O)).toMatchObject({ journee: true, notes: "" });
    expect(preparerAgenda({ titre: "Rendu", date: "" }, O)).toBeNull();
  });
});
