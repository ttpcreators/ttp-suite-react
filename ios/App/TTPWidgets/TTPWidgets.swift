import AppIntents
import SwiftUI
import WidgetKit

/// Le réglage commun à tous les widgets de l'écran d'accueil. Ne jamais changer son nom : iOS le garde avec
/// chaque widget posé, et un widget dont le réglage a disparu reste figé sur sa dernière image.
/// Dans la 1.0, le choix s'appelait `fond` et tout se posait en noir. Il a changé de nom exprès : un widget
/// déjà en place oublie ce noir et prend le fond prévu pour lui.
struct Reglage: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Apparence"
    static let isDiscoverable = false
    @Parameter(title: "Fond", default: .origine) var apparence: Fond
}

struct Instant: TimelineEntry {
    let date: Date
    let etat: Etat?
    let faites: Set<String>
    var fond: Fond = .auto
    /// Faux après le dernier rendez-vous préparé : on montre l'heure, jamais un « 30 min » qui ne bouge plus.
    var compte = true

    static func exemple(_ fond: Fond = .auto) -> Instant { Instant(date: .now, etat: .exemple(), faites: [], fond: fond) }
    static func present(galerie: Bool, _ fond: Fond = .auto) -> Instant {
        Instant(date: .now, etat: Etat.lire() ?? (galerie ? .exemple() : nil), faites: Set(Magasin.faites), fond: fond)
    }
    /// Relit l'état écrit par l'app. Le temps avant un rendez-vous est préparé d'avance, minute par minute :
    /// le widget reste juste sans réveiller l'app. Après les `n` premiers, iOS nous redemande la suite.
    static func suite(_ fond: Fond = .auto, rendezVous n: Int = 2) -> Timeline<Instant> {
        let etat = Etat.lire(), faites = Set(Magasin.faites), (dates, fin) = moments(etat, depuis: .now, rendezVous: n)
        return Timeline(entries: dates.map { Instant(date: $0, etat: etat, faites: faites, fond: fond, compte: $0 < fin) }, policy: n > 0 ? .after(fin) : .atEnd)
    }

    /// Quand l'affichage change : maintenant, les minuits de la semaine, la fin de chaque rendez-vous des deux
    /// prochains jours, et pour les `n` premiers chaque heure ronde avant, puis chaque minute de la dernière heure.
    static func moments(_ etat: Etat?, depuis t0: Date, rendezVous n: Int) -> (dates: [Date], fin: Date) {
        let cal = Calendar.current, jour = cal.startOfDay(for: t0)
        let minuits = (1...7).compactMap { cal.date(byAdding: .day, value: $0, to: jour) }
        var s = Set([t0] + minuits), fin = minuits.first ?? t0.addingTimeInterval(86400)
        let l = n == 0 ? [] : (etat?.aVenir(t0) ?? []).filter { !$0.journee && $0.date < t0.addingTimeInterval(48 * 3600) }
        for r in l { s.insert(r.date.addingTimeInterval(15 * 60)) }
        for r in l.prefix(n) {
            for min in 0...60 { s.insert(r.date.addingTimeInterval(-60 * Double(min))) }
            for h in 2...12 { s.insert(r.date.addingTimeInterval(-3600 * Double(h))) }
            fin = r.date.addingTimeInterval(15 * 60)
        }
        return (s.filter { $0 >= t0 }.sorted(), fin)
    }
}

/// Les widgets de l'écran d'accueil, avec leur réglage. `rendezVous` : combien d'entre eux on compte à la
/// minute ; à zéro, le widget ne change qu'à minuit.
struct Horloge: AppIntentTimelineProvider {
    var rendezVous = 0
    /// Le fond prévu pour ce widget, tant qu'on n'en choisit pas un autre.
    var origine: Fond = .auto

    func placeholder(in context: Context) -> Instant { .exemple(origine) }
    func snapshot(for r: Reglage, in context: Context) async -> Instant { .present(galerie: context.isPreview, fond(r)) }
    func timeline(for r: Reglage, in context: Context) async -> Timeline<Instant> { Instant.suite(fond(r), rendezVous: rendezVous) }
    private func fond(_ r: Reglage) -> Fond { r.apparence == .origine ? origine : r.apparence }
}

/// Ceux de l'écran verrouillé : iOS choisit leur apparence.
struct HorlogeVerrou: TimelineProvider {
    func placeholder(in context: Context) -> Instant { .exemple() }
    func getSnapshot(in context: Context, completion: @escaping (Instant) -> Void) { completion(.present(galerie: context.isPreview)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Instant>) -> Void) { completion(Instant.suite()) }
}

/// Un widget de l'écran d'accueil : son fond, ses marges, et « Ouvre TTP Suite » tant que l'app n'a rien écrit.
struct Cadre<Contenu: View>: View {
    let i: Instant
    var marge: CGFloat = 16
    /// Une donnée arrivée avec la version 1.1 manque tant que l'app mise à jour n'a pas été ouverte.
    var pret: (Etat) -> Bool = { _ in true }
    @ViewBuilder let contenu: (Etat, Encre) -> Contenu
    @Environment(\.colorScheme) private var apparence
    @Environment(\.widgetRenderingMode) private var rendu

    var body: some View {
        let e = i.etat.flatMap { pret($0) ? $0 : nil }
        let encre = Encre.pour(i.fond, sombre: apparence == .dark, uni: rendu != .fullColor, i.etat?.couleur)
        Group {
            if let e {
                contenu(e, encre)
            } else {
                VStack(spacing: 6) {
                    Image(systemName: "arrow.up.forward.app").font(.system(size: 22, weight: .medium)).foregroundStyle(encre.accent)
                    Text("Ouvre TTP Suite").font(.system(size: 13, weight: .medium)).foregroundStyle(encre.texte)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .padding(e == nil ? 16 : marge)
        .containerBackground(for: .widget) { FondVue(fond: i.fond) }
    }
}

/// Un widget de l'écran verrouillé.
struct CadreVerrou<Contenu: View>: View {
    let i: Instant
    @ViewBuilder let contenu: (Etat) -> Contenu
    var body: some View {
        Group {
            if let e = i.etat { contenu(e) } else { Text("TTP Suite").font(.system(size: 12, weight: .medium)).multilineTextAlignment(.center) }
        }
        .containerBackground(for: .widget) { Color.clear }
    }
}

struct Prochain: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.prochain", intent: Reglage.self, provider: Horloge(rendezVous: 2, origine: .verre)) { i in
            Cadre(i: i, marge: 0) { e, encre in ProchainVue(p: e.prochaine(i.date, i.faites, compte: i.compte), encre: encre) }
        }
        .configurationDisplayName("Prochain").description("Ton prochain rendez-vous ou ta prochaine publication, et le temps qu'il reste.")
        .supportedFamilies([.systemSmall]).contentMarginsDisabled()
    }
}

/// Un widget qui existe en petit et en moyen.
struct DeuxTailles<Contenu: View>: View {
    @ViewBuilder let contenu: (Bool) -> Contenu
    @Environment(\.widgetFamily) private var taille
    var body: some View { contenu(taille == .systemSmall) }
}

struct Argent: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.argent", intent: Reglage.self, provider: Horloge()) { i in
            Cadre(i: i, pret: { $0.argent != nil || $0.createur || $0.etapes != nil }) { e, encre in DeuxTailles { ArgentVue(e: e, maintenant: i.date, encre: encre, moyen: !$0) } }
        }
        .configurationDisplayName("Argent").description("L'objectif du mois, ou tes gains.")
        .supportedFamilies([.systemSmall, .systemMedium]).contentMarginsDisabled()
    }
}

struct JourneeCadre: View {
    let i: Instant
    @Environment(\.widgetFamily) private var taille
    var body: some View {
        Cadre(i: i) { e, encre in JourneeVue(e: e, faites: i.faites, maintenant: i.date, grand: taille == .systemLarge, compte: i.compte, encre: encre) }
    }
}

struct Journee: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.journee", intent: Reglage.self, provider: Horloge(rendezVous: 1)) { JourneeCadre(i: $0) }
            .configurationDisplayName("Ma journée").description("Tes rendez-vous, tes publications et tes tâches à cocher.")
            .supportedFamilies([.systemMedium, .systemLarge]).contentMarginsDisabled()
    }
}

struct Semaine: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.semaine", intent: Reglage.self, provider: Horloge()) { i in
            Cadre(i: i, pret: { $0.semaine != nil }) { e, encre in SemaineVue(e: e, maintenant: i.date, encre: encre) }
        }
        .configurationDisplayName("Ma semaine").description("Les sept prochains jours, un trait par chose prévue.")
        .supportedFamilies([.systemMedium]).contentMarginsDisabled()
    }
}

struct Traiter: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.traiter", intent: Reglage.self, provider: Horloge(origine: .verre)) { i in
            DeuxTailles { petit in
                Cadre(i: i, marge: petit ? 10 : 15) { e, encre in TraiterVue(e: e, faites: i.faites, maintenant: i.date, encre: encre, petit: petit) }
            }
        }
        .configurationDisplayName("À traiter").description("Ce qui t'attend, et par où commencer.")
        .supportedFamilies([.systemSmall, .systemMedium]).contentMarginsDisabled()
    }
}

struct Collabs: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.collabs", intent: Reglage.self, provider: Horloge()) { i in
            Cadre(i: i, pret: { $0.createur || $0.etapes != nil }) { e, encre in
                Group {
                    if e.createur { CollabsCreateur(e: e, maintenant: i.date, encre: encre) } else { CollabsBarres(e: e, encre: encre) }
                }
                .widgetURL(lien(e.createur ? "/?open=cs-tab&tab=missions" : "/?open=view&view=collabs"))
            }
        }
        .configurationDisplayName("Collabs").description("Où en est chaque collab.")
        .supportedFamilies([.systemMedium]).contentMarginsDisabled()
    }
}

struct Envoyes: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.envoyes", intent: Reglage.self, provider: Horloge()) { i in
            Cadre(i: i, pret: { $0.createur || $0.envoyes != nil }) { e, encre in EnvoyesVue(e: e, encre: encre) }
        }
        .configurationDisplayName("Mails envoyés").description("Les mails partis depuis 30 jours, ceux de la semaine en couleur.")
        .supportedFamilies([.systemSmall]).contentMarginsDisabled()
    }
}

struct Raccourcis: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "ttp.raccourcis", intent: Reglage.self, provider: Horloge()) { i in
            Cadre(i: i, marge: 10) { e, encre in RaccourcisVue(e: e, encre: encre) }
        }
        .configurationDisplayName("Raccourcis").description("Tes gestes de tous les jours, en un toucher.")
        .supportedFamilies([.systemMedium]).contentMarginsDisabled()
    }
}

struct VerrouProchain: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.verrou.prochain", provider: HorlogeVerrou()) { i in
            CadreVerrou(i: i) { e in VerrouProchainVue(s: e.suivant(i.date, i.faites, compte: i.compte)) }
        }
        .configurationDisplayName("Prochain").description("Ton prochain rendez-vous, ou ta prochaine publication.")
        .supportedFamilies([.accessoryRectangular, .accessoryInline])
    }
}

struct VerrouJournee: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.verrou.journee", provider: HorlogeVerrou()) { i in
            CadreVerrou(i: i) { e in VerrouJourneeVue(rangs: e.rangs(i.date, i.faites), bilan: e.bilan(i.faites, i.date, court: true).map { "\($0.0) \($0.1)" }.joined(separator: " · "), vers: e.createur ? "/?open=cs-tab&tab=accueil" : "/?open=view&view=aujourdhui") }
        }
        .configurationDisplayName("Ma journée").description("Tes rendez-vous, tes publications et tes tâches.")
        .supportedFamilies([.accessoryRectangular])
    }
}

/// Les tâches à faire.
struct VerrouPremier: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.verrou.premier", provider: HorlogeVerrou()) { i in
            CadreVerrou(i: i) { e in
                let n = e.aFaire(i.faites, i.date)
                VerrouRond(icone: "checkmark.circle", nombre: "\(n)", dit: e.enTaches(n), vers: e.createur ? "/?open=cs-tab&tab=todo" : "/?open=view&view=todo")
            }
        }
        .configurationDisplayName("Tâches").description("Les tâches qui t'attendent.")
        .supportedFamilies([.accessoryCircular])
    }
}

/// Agence : les mails non lus. Créateur : les jours avant son prochain contenu, à rendre ou à publier.
struct VerrouSecond: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.verrou.second", provider: HorlogeVerrou()) { i in
            CadreVerrou(i: i) { e in
                if e.createur {
                    let m = e.mots, p = e.publier, n = Mots.date(p?.jour).map { Mots.jours(de: i.date, a: $0) }.flatMap { $0 < 0 ? nil : $0 }
                    let quoi = p?.etape == 0 ? m.t("Contenu à rendre", "Content due") : m.t("Prochaine publication", "Next post")
                    VerrouRond(
                        icone: p?.etape == 0 ? "arrow.up.circle" : "paperplane", nombre: n.map { $0 == 0 ? m.t("Auj.", "Today") : m.t("\($0)\u{00A0}j", "\($0)d") } ?? "—",
                        dit: n.map { quoi + " " + ($0 == 0 ? m.t("aujourd'hui", "today") : m.t("dans \($0) jour\($0 > 1 ? "s" : "")", "in \($0) day\($0 > 1 ? "s" : "")")) } ?? m.t("Rien à rendre ni à publier", "Nothing due, nothing to post"),
                        vers: p?.url ?? "/?open=cs-tab&tab=missions", part: n.map { 1 - Double(min($0, 7)) / 7 }
                    )
                } else {
                    VerrouRond(icone: "envelope", nombre: e.compteurs.mails.map(String.init) ?? "—", dit: "\(e.compteurs.mails.map(String.init) ?? "—") mails non lus", vers: "/?open=mails")
                }
            }
        }
        .configurationDisplayName("Compteur").description("Agence : les mails non lus. Créateur : les jours avant ton prochain contenu.")
        .supportedFamilies([.accessoryCircular])
    }
}

@main
struct TTPWidgets: WidgetBundle {
    var body: some Widget {
        Prochain()
        Argent()
        Journee()
        Semaine()
        Traiter()
        Collabs()
        Envoyes()
        Raccourcis()
        VerrouProchain()
        VerrouJournee()
        VerrouPremier()
        VerrouSecond()
    }
}
