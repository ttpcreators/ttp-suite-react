import Foundation

/// L'état à afficher, tel que l'app l'écrit (`src/lib/widgetsApp.ts`). Les durées (« Dans 49 min »,
/// « Demain ») ne sont jamais écrites par l'app : elles se calculent ici, à l'heure de l'affichage.
struct Etat: Codable {
    struct RendezVous: Codable, Identifiable {
        var id: String
        var titre: String
        var detail: String
        /// Début en millisecondes ; `journee` : sans heure.
        var debut: Double
        var journee: Bool
        var url: String
        /// « call », « shoot »… : l'icône sur l'écran verrouillé.
        var genre: String?
        var date: Date { Date(timeIntervalSince1970: debut / 1000) }
    }
    struct Argent: Codable {
        var valeur: String
        var ligne: String
        var detail: String
        /// "retard" (rouge), "ok" (vert) ou "".
        var ton: String
        /// Jour du dernier versement (« AAAA-MM-JJ ») : « Versé hier ».
        var verse: String?
    }
    struct Compteurs: Codable {
        var mails: Int?
        var valider: Int?
        var accords: Int?
        var taches: Int
    }
    struct Mission: Codable, Identifiable {
        var id: String
        var titre: String
        var detail: String
        /// « AAAA-MM-JJ » ou nil.
        var jour: String?
        var url: String
    }
    struct Tache: Codable, Identifiable {
        var id: String
        var texte: String
        var jour: String?
    }

    var v: Int
    var role: String
    var lang: String
    var rdv: [RendezVous]
    var argent: Argent?
    var compteurs: Compteurs
    var publier: Mission?
    var missions: [Mission]
    var nbMissions: Int
    var taches: [Tache]
    var nbTaches: Int

    var createur: Bool { role == "createur" }
    var anglais: Bool { lang == "en" }

    static func lire() -> Etat? {
        guard let d = Magasin.etat, let e = try? JSONDecoder().decode(Etat.self, from: d), e.v == 1 else { return nil }
        return e
    }

    /// Rendez-vous encore à venir à cette heure (gardés un quart d'heure après leur début).
    func aVenir(_ maintenant: Date) -> [RendezVous] {
        let cal = Calendar.current
        return rdv.filter { r in
            r.journee ? cal.startOfDay(for: r.date) >= cal.startOfDay(for: maintenant) : r.date.addingTimeInterval(15 * 60) > maintenant
        }
    }
}

/// Dates en toutes lettres, en français ou en anglais.
struct Mots {
    var anglais: Bool

    func t(_ fr: String, _ en: String) -> String { anglais ? en : fr }

    private var locale: Locale { Locale(identifier: anglais ? "en_GB" : "fr_FR") }

    private func format(_ d: Date, _ modele: String) -> String {
        let f = DateFormatter()
        f.locale = locale
        f.dateFormat = modele
        return f.string(from: d)
    }

    func heure(_ d: Date) -> String { format(d, "HH:mm") }

    /// « Mar. 13 janv. »
    func jourTitre(_ d: Date) -> String {
        let s = format(d, "EEE d MMM")
        return s.prefix(1).uppercased() + s.dropFirst()
    }

    static func date(_ iso: String?) -> Date? {
        guard let iso else { return nil }
        let p = iso.split(separator: "-").compactMap { Int($0) }
        guard p.count == 3 else { return nil }
        return Calendar.current.date(from: DateComponents(year: p[0], month: p[1], day: p[2]))
    }

    static func jours(de a: Date, a b: Date) -> Int {
        let c = Calendar.current
        return c.dateComponents([.day], from: c.startOfDay(for: a), to: c.startOfDay(for: b)).day ?? 0
    }

    /// « Demain », « Jeudi », « 22 janv. » ; court : « Auj. » au lieu de « Aujourd'hui ».
    func jour(_ iso: String?, _ maintenant: Date, court: Bool = true) -> String {
        guard let d = Mots.date(iso) else { return "" }
        let n = Mots.jours(de: maintenant, a: d)
        switch n {
        case 0: return court ? t("Auj.", "Today") : t("Aujourd'hui", "Today")
        case 1: return t("Demain", "Tomorrow")
        case 2...6:
            let s = format(d, "EEEE")
            return s.prefix(1).uppercased() + s.dropFirst()
        default: return format(d, "d MMM")
        }
    }

    /// « Auj. », « Dem. », « Ven. », « 22 janv. » : devant un titre, sur l'écran verrouillé.
    func jourBref(_ iso: String?, _ maintenant: Date) -> String {
        guard let d = Mots.date(iso) else { return "" }
        switch Mots.jours(de: maintenant, a: d) {
        case 0: return t("Auj.", "Today")
        case 1: return t("Dem.", "Tmrw")
        case 2...6:
            let s = format(d, "EEE")
            return s.prefix(1).uppercased() + s.dropFirst()
        default: return format(d, "d MMM")
        }
    }

    /// « 14 janv. »
    func jourCourt(_ iso: String?) -> String {
        guard let d = Mots.date(iso) else { return "" }
        return format(d, "d MMM")
    }

    /// « Versé hier », « Versé le 12 janv. »
    func verse(_ iso: String, _ maintenant: Date) -> String {
        guard let d = Mots.date(iso) else { return "" }
        switch Mots.jours(de: d, a: maintenant) {
        case 0: return t("Versé aujourd'hui", "Paid today")
        case 1: return t("Versé hier", "Paid yesterday")
        default: return t("Versé le \(jourCourt(iso))", "Paid on \(jourCourt(iso))")
        }
    }

    /// « Dans 49 min », « Dans 3 h », « Maintenant », « Demain ».
    func dans(_ r: Etat.RendezVous, _ maintenant: Date) -> String {
        let j = Mots.jours(de: maintenant, a: r.date)
        if j == 1 { return t("Demain", "Tomorrow") }
        if j > 1 { return jourTitre(r.date) }
        if r.journee { return t("Aujourd'hui", "Today") }
        let min = Int((r.date.timeIntervalSince(maintenant) / 60).rounded(.up))
        if min <= 0 { return t("Maintenant", "Now") }
        if min < 60 { return t("Dans \(min) min", "In \(min) min") }
        return t("Dans \(min / 60) h", "In \(min / 60) h")
    }
}

extension Etat {
    /// Données d'exemple de la galerie de widgets (noms inventés).
    static func exemple(_ maintenant: Date = .now) -> Etat {
        func dans(_ min: Double) -> Double { maintenant.addingTimeInterval(min * 60).timeIntervalSince1970 * 1000 }
        return Etat(
            v: 1, role: "agence", lang: "fr",
            rdv: [
                .init(id: "1", titre: "Visio Nordik", detail: "Meet", debut: dans(49), journee: false, url: "", genre: "call"),
                .init(id: "2", titre: "Studio Kali", detail: "Appel", debut: dans(259), journee: false, url: ""),
            ],
            argent: .init(valeur: "4 800 €", ligne: "3 factures", detail: "1 en retard", ton: "retard"),
            compteurs: .init(mails: 6, valider: 2, accords: 3, taches: 4),
            publier: nil, missions: [], nbMissions: 0,
            taches: [
                .init(id: "a", texte: "Relancer Studio Kali", jour: nil),
                .init(id: "b", texte: "Préparer le brief Alba", jour: nil),
            ],
            nbTaches: 4
        )
    }
}
