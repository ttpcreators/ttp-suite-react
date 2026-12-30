import AppIntents
import SwiftUI
import WidgetKit

/// « Modifier le widget » : le fond, noir ou en verre (Marc, 29/12/2026). iOS ne laisse voir le fond
/// d'écran à travers un widget que si l'écran d'accueil est en « Transparent » (appui long, Modifier,
/// Personnaliser) : les deux fonds deviennent alors du vrai verre. Sinon « Verre » est un gris dépoli.
enum Fond: String, AppEnum {
    case noir, verre
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Fond"
    static let caseDisplayRepresentations: [Fond: DisplayRepresentation] = [.noir: "Noir", .verre: DisplayRepresentation(title: "Verre", subtitle: "Transparent si ton écran d'accueil l'est")]
}

struct Reglage: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Apparence"
    static let isDiscoverable = false
    @Parameter(title: "Fond", default: .noir) var fond: Fond
}

struct Instant: TimelineEntry {
    let date: Date
    let etat: Etat?
    let faites: Set<String>
    var fond: Fond = .noir

    static func exemple(_ fond: Fond = .noir) -> Instant { Instant(date: .now, etat: .exemple(), faites: [], fond: fond) }
    static func present(galerie: Bool, _ fond: Fond = .noir) -> Instant {
        Instant(date: .now, etat: Etat.lire() ?? (galerie ? .exemple() : nil), faites: Set(Magasin.faites), fond: fond)
    }
    /// Relit l'état écrit par l'app. Les minutes qui restent avant un rendez-vous sont des affichages
    /// préparés d'avance : le widget reste juste sans réveiller l'app.
    static func suite(_ fond: Fond = .noir) -> Timeline<Instant> {
        let etat = Etat.lire(), faites = Set(Magasin.faites)
        return Timeline(entries: moments(etat, depuis: .now).map { Instant(date: $0, etat: etat, faites: faites, fond: fond) }, policy: .atEnd)
    }

    /// Maintenant, minuit, chaque heure ronde avant un rendez-vous, chaque minute de sa dernière heure.
    static func moments(_ etat: Etat?, depuis t0: Date) -> [Date] {
        let cal = Calendar.current
        var s: Set<Date> = [t0]
        if let minuit = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: t0)) { s.insert(minuit) }
        for r in (etat?.aVenir(t0) ?? []).filter({ !$0.journee }).prefix(2) {
            for min in 0...60 { s.insert(r.date.addingTimeInterval(-60 * Double(min))) }
            for h in 2...12 { s.insert(r.date.addingTimeInterval(-3600 * Double(h))) }
            s.insert(r.date.addingTimeInterval(15 * 60))
        }
        return s.filter { $0 >= t0 }.sorted()
    }
}

/// Les widgets de l'écran d'accueil, avec leur réglage.
struct Horloge: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> Instant { .exemple() }
    func snapshot(for r: Reglage, in context: Context) async -> Instant { .present(galerie: context.isPreview, r.fond) }
    func timeline(for r: Reglage, in context: Context) async -> Timeline<Instant> { Instant.suite(r.fond) }
}

/// Ceux de l'écran verrouillé : iOS choisit leur apparence.
struct HorlogeVerrou: TimelineProvider {
    func placeholder(in context: Context) -> Instant { .exemple() }
    func getSnapshot(in context: Context, completion: @escaping (Instant) -> Void) { completion(.present(galerie: context.isPreview)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Instant>) -> Void) { completion(Instant.suite()) }
}

/// Le cadre commun : fond, marges, et « Ouvre TTP Suite » tant que l'app n'a rien écrit.
struct Cadre<Contenu: View>: View {
    let i: Instant
    @ViewBuilder let contenu: (Etat, Encre) -> Contenu
    @Environment(\.widgetFamily) private var taille

    private var verrou: Bool { [.accessoryRectangular, .accessoryCircular, .accessoryInline].contains(taille) }

    var body: some View {
        let encre: Encre = i.fond == .verre || verrou ? .verre : .noir
        Group {
            if let e = i.etat {
                contenu(e, encre)
            } else if verrou {
                Text("TTP Suite").font(.system(size: 12, weight: .medium)).multilineTextAlignment(.center)
            } else {
                PhraseVue(ligne: Ligne(mots: [.doux("Ouvre"), .fort("TTP Suite")]), encre: encre)
            }
        }
        .padding(verrou ? 0 : 20)
        .containerBackground(for: .widget) {
            if let c = encre.fond { c } else if !verrou { Rectangle().fill(.ultraThinMaterial) }
        }
    }
}

struct Prochain: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.prochain", intent: Reglage.self, provider: Horloge()) { i in
            Cadre(i: i) { e, encre in PhraseVue(ligne: e.prochain(i.date), encre: encre) }
        }
        .configurationDisplayName("Prochain").description("Ton prochain rendez-vous, ou ta prochaine publication.")
        .supportedFamilies([.systemSmall]).contentMarginsDisabled()
    }
}

struct Argent: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.argent", intent: Reglage.self, provider: Horloge()) { i in
            Cadre(i: i) { e, encre in PhraseVue(ligne: e.argentEnMots(i.date), encre: encre, prive: true) }
        }
        .configurationDisplayName("Argent").description("Ce qu'il reste à encaisser, ou tes gains du mois.")
        .supportedFamilies([.systemSmall]).contentMarginsDisabled()
    }
}

struct JourneeCadre: View {
    let i: Instant
    @Environment(\.widgetFamily) private var taille
    var body: some View {
        Cadre(i: i) { e, encre in JourneeVue(e: e, faites: i.faites, maintenant: i.date, grand: taille == .systemLarge, encre: encre) }
    }
}

struct Journee: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.journee", intent: Reglage.self, provider: Horloge()) { JourneeCadre(i: $0) }
            .configurationDisplayName("Ma journée").description("Tes rendez-vous ou tes missions, et tes tâches en grand.")
            .supportedFamilies([.systemMedium, .systemLarge]).contentMarginsDisabled()
    }
}

struct Traiter: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.traiter", intent: Reglage.self, provider: Horloge()) { i in
            Cadre(i: i) { e, encre in TraiterVue(e: e, faites: i.faites, encre: encre) }
        }
        .configurationDisplayName("À traiter").description("Ce qui t'attend, à ouvrir ou à cocher.")
        .supportedFamilies([.systemMedium]).contentMarginsDisabled()
    }
}

struct VerrouProchain: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.verrou.prochain", provider: HorlogeVerrou()) { i in
            Cadre(i: i) { e, _ in VerrouProchainVue(s: e.suivant(i.date, i.faites)) }
        }
        .configurationDisplayName("Prochain").description("Ton prochain rendez-vous, ou ta prochaine publication.")
        .supportedFamilies([.accessoryRectangular, .accessoryInline])
    }
}

struct VerrouJournee: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.verrou.journee", provider: HorlogeVerrou()) { i in
            Cadre(i: i) { e, _ in VerrouJourneeVue(rangs: e.rangs(i.date, i.faites), vers: e.createur ? "/?open=cs-tab&tab=accueil" : "/?open=view&view=aujourdhui") }
        }
        .configurationDisplayName("Ma journée").description("Tes rendez-vous, tes publications et tes tâches.")
        .supportedFamilies([.accessoryRectangular])
    }
}

/// Agence : les tâches du jour. Créateur : les jours avant sa prochaine publication.
struct VerrouPremier: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.verrou.premier", provider: HorlogeVerrou()) { i in
            Cadre(i: i) { e, _ in
                if e.createur {
                    let n = Mots.date(e.publier?.jour).map { max(0, Mots.jours(de: i.date, a: $0)) }
                    VerrouRond(
                        icone: "paperplane", nombre: n.map { $0 == 0 ? e.mots.t("Auj.", "Today") : e.mots.t("\($0)\u{00A0}j", "\($0)d") } ?? "—",
                        dit: n.map { $0 == 0 ? e.mots.t("À publier aujourd'hui", "To post today") : e.mots.t("Prochaine publication dans \($0) jour\($0 > 1 ? "s" : "")", "Next post in \($0) day\($0 > 1 ? "s" : "")") } ?? e.mots.t("Rien à publier", "Nothing to post"),
                        vers: e.publier?.url ?? "/?open=cs-tab&tab=missions", part: n.map { 1 - Double(min($0, 7)) / 7 }
                    )
                } else {
                    let n = e.aFaire(i.faites, i.date)
                    VerrouRond(icone: "checkmark.circle", nombre: "\(n)", dit: e.enTaches(n), vers: "/?open=view&view=todo")
                }
            }
        }
        .configurationDisplayName("Tâches").description("Les tâches du jour, ou les jours avant ta publication.")
        .supportedFamilies([.accessoryCircular])
    }
}

/// Agence : les mails non lus. Créateur : ce qu'il a à faire.
struct VerrouSecond: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.verrou.second", provider: HorlogeVerrou()) { i in
            Cadre(i: i) { e, _ in
                if e.createur {
                    let n = e.aFaire(i.faites, i.date)
                    VerrouRond(icone: "checkmark.circle", nombre: "\(n)", dit: e.enTaches(n), vers: "/?open=cs-tab&tab=todo")
                } else {
                    VerrouRond(icone: "envelope", nombre: e.compteurs.mails.map(String.init) ?? "—", dit: "\(e.compteurs.mails.map(String.init) ?? "—") mails non lus", vers: "/?open=mails")
                }
            }
        }
        .configurationDisplayName("Mails").description("Les mails non lus, ou ce que tu as à faire.")
        .supportedFamilies([.accessoryCircular])
    }
}

@main
struct TTPWidgets: WidgetBundle {
    var body: some Widget {
        Prochain()
        Argent()
        Journee()
        Traiter()
        VerrouProchain()
        VerrouJournee()
        VerrouPremier()
        VerrouSecond()
    }
}
