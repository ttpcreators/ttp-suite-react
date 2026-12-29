import Foundation

/// Ce que l'app et ses widgets se partagent (App Group), rien d'autre : le dernier état à afficher,
/// écrit par l'app, et les tâches cochées depuis un widget, que l'app enregistre à son retour.
/// Tout est effacé à la déconnexion. Contrat du JSON : `src/lib/widgetsApp.ts`.
enum Magasin {
    /// Suit l'identifiant de l'app (réglage `TTP_ID` du projet) : la version de test a le sien.
    static let groupe = Bundle.main.object(forInfoDictionaryKey: "TTPGroupe") as? String ?? "group.pro.ttpcreators.suite"
    private static let cleEtat = "widgets.etat"
    private static let cleFaites = "widgets.faites"

    private static var reglages: UserDefaults? { UserDefaults(suiteName: groupe) }

    static var etat: Data? { reglages?.string(forKey: cleEtat)?.data(using: .utf8) }

    static func ecrire(etat json: String) {
        reglages?.set(json, forKey: cleEtat)
    }

    /// Ids des tâches cochées dans un widget, pas encore enregistrées par l'app.
    static var faites: [String] { reglages?.stringArray(forKey: cleFaites) ?? [] }

    /// Cocher, ou décocher tant que l'app n'a rien enregistré.
    static func basculer(tache id: String) {
        var liste = faites
        if let i = liste.firstIndex(of: id) { liste.remove(at: i) } else { liste.append(id) }
        reglages?.set(liste, forKey: cleFaites)
    }

    static func retirer(faites ids: [String]) {
        reglages?.set(faites.filter { !ids.contains($0) }, forKey: cleFaites)
    }

    static func effacer() {
        reglages?.removeObject(forKey: cleEtat)
        reglages?.removeObject(forKey: cleFaites)
    }
}
