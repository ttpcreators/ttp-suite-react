import SwiftUI
import WidgetKit

struct Instant: TimelineEntry {
    let date: Date
    let etat: Etat?
    let faites: Set<String>
}

/// Relit l'état écrit par l'app. Les minutes qui restent avant un rendez-vous sont des affichages
/// préparés d'avance : le widget reste juste sans réveiller l'app.
struct Horloge: TimelineProvider {
    func placeholder(in context: Context) -> Instant { Instant(date: .now, etat: .exemple(), faites: []) }

    func getSnapshot(in context: Context, completion: @escaping (Instant) -> Void) {
        let etat = Etat.lire() ?? (context.isPreview ? .exemple() : nil)
        completion(Instant(date: .now, etat: etat, faites: Set(Magasin.faites)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<Instant>) -> Void) {
        let etat = Etat.lire()
        let faites = Set(Magasin.faites)
        let dates = Horloge.moments(etat, depuis: .now)
        completion(Timeline(entries: dates.map { Instant(date: $0, etat: etat, faites: faites) }, policy: .atEnd))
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

/// Le cadre commun : fond, marges, et « Ouvre TTP Suite » tant que l'app n'a rien écrit.
struct Cadre<Contenu: View>: View {
    let i: Instant
    @ViewBuilder let contenu: (Etat, Palette) -> Contenu
    @Environment(\.colorScheme) private var theme
    @Environment(\.widgetFamily) private var taille

    private var verrou: Bool { [.accessoryRectangular, .accessoryCircular].contains(taille) }

    var body: some View {
        let p = Palette.pour(theme)
        Group {
            if let e = i.etat {
                contenu(e, p)
            } else if verrou {
                Text("TTP Suite").font(.system(size: 12, weight: .medium)).multilineTextAlignment(.center)
            } else {
                Vide(texte: "Ouvre TTP Suite", p: p)
            }
        }
        .padding(verrou ? 0 : 16)
        .containerBackground(for: .widget) { if verrou { Color.clear } else { p.fond } }
    }
}

struct Prochain: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.prochain", provider: Horloge()) { i in Cadre(i: i) { e, p in ProchainVue(e: e, maintenant: i.date, p: p) } }
            .configurationDisplayName("Prochain").description("Ton prochain rendez-vous, ou ta prochaine publication.")
            .supportedFamilies([.systemSmall]).contentMarginsDisabled()
    }
}

struct Argent: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.argent", provider: Horloge()) { i in Cadre(i: i) { e, p in ArgentVue(e: e, maintenant: i.date, p: p) } }
            .configurationDisplayName("Argent").description("Ce qu'il reste à encaisser, ou tes gains du mois.")
            .supportedFamilies([.systemSmall]).contentMarginsDisabled()
    }
}

struct JourneeCadre: View {
    let i: Instant
    @Environment(\.widgetFamily) private var taille
    var body: some View {
        Cadre(i: i) { e, p in JourneeVue(e: e, faites: i.faites, maintenant: i.date, grand: taille == .systemLarge, p: p) }
    }
}

struct Journee: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.journee", provider: Horloge()) { JourneeCadre(i: $0) }
            .configurationDisplayName("Ma journée").description("Tes rendez-vous ou tes missions, et tes tâches en grand.")
            .supportedFamilies([.systemMedium, .systemLarge]).contentMarginsDisabled()
    }
}

struct Traiter: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.traiter", provider: Horloge()) { i in Cadre(i: i) { e, p in TraiterVue(e: e, faites: i.faites, maintenant: i.date, p: p) } }
            .configurationDisplayName("À traiter").description("Ce qui t'attend, à ouvrir ou à cocher.")
            .supportedFamilies([.systemMedium]).contentMarginsDisabled()
    }
}

struct VerrouProchain: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.verrou.prochain", provider: Horloge()) { i in Cadre(i: i) { e, _ in VerrouLignes(e: e, maintenant: i.date) } }
            .configurationDisplayName("Prochain").description("Ton prochain rendez-vous, ou ta prochaine publication.")
            .supportedFamilies([.accessoryRectangular])
    }
}

/// Agence : les tâches du jour. Créateur : les jours avant sa prochaine publication.
struct VerrouPremier: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ttp.verrou.premier", provider: Horloge()) { i in
            Cadre(i: i) { e, _ in
                if e.createur {
                    let n = Mots.date(e.publier?.jour).map { max(0, Mots.jours(de: i.date, a: $0)) }
                    let un = (n ?? 2) < 2
                    VerrouRond(nombre: n.map(String.init) ?? "—", nom: e.anglais ? (un && n == 1 ? "day" : "days") : (un ? "jour" : "jours"), vers: e.publier?.url ?? "/?open=cs-tab&tab=missions")
                } else {
                    VerrouRond(nombre: "\(e.compteurs.taches)", nom: e.compteurs.taches < 2 ? "tâche" : "tâches", vers: "/?open=view&view=todo")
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
        StaticConfiguration(kind: "ttp.verrou.second", provider: Horloge()) { i in
            Cadre(i: i) { e, _ in
                if e.createur {
                    VerrouRond(nombre: "\(e.nbTaches)", nom: e.anglais ? "to do" : "à faire", vers: "/?open=cs-tab&tab=todo")
                } else {
                    VerrouRond(nombre: e.compteurs.mails.map(String.init) ?? "—", nom: (e.compteurs.mails ?? 0) < 2 ? "mail" : "mails", vers: "/?open=mails")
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
        VerrouPremier()
        VerrouSecond()
    }
}
