import SwiftUI
import WidgetKit

// Écran verrouillé (Marc, 29/12/2026) : une icône, ce qui compte en gras, le reste en doux. Jamais
// de montant : l'écran se lit par-dessus l'épaule. iOS choisit la couleur, et `widgetAccentable`
// prend celle que la personne a donnée à son écran verrouillé.

/// Ce qui vient ensuite : un rendez-vous, une publication, sinon la tâche la plus urgente.
struct Suivant {
    var icone: String
    /// « Dans 49 min », « Demain », « À publier jeudi ».
    var quand: String
    /// Quand le titre prend deux lignes, l'heure remonte ici : « Demain 10:00 », « Dans 3 h · 14:30 ».
    var quandHeure: String?
    var titre: String
    var detail: String
    /// Au-dessus de l'heure, une seule ligne : l'heure d'abord, iOS coupe la fin.
    var ligne: String
    var url: String
    /// Rendez-vous dans l'heure : une barre se remplit jusqu'à son début.
    var debut: Date?
}

/// Une ligne de « Ma journée ».
struct Rang {
    var icone: String
    var fort: String
    var texte: String
}

/// Une tâche ou un titre écrit à la main peut citer un montant : « Relancer Nordik pour … ».
func sansMontant(_ s: String) -> String {
    s.replacing(#/(?i)(?:[€$£]\s?\d[\d\s.,]*\d|\d[\d\s.,]*k?\s?(?:[€$£]|euros?\b|eur\b))/#, with: "…")
}

extension Etat {
    private static let icones = ["call": "video", "reunion": "person.2", "meeting": "person.2", "shoot": "camera", "voyage": "airplane", "deadline": "flag"]
    private func icone(_ r: RendezVous) -> String { Etat.icones[r.genre ?? ""] ?? "calendar" }

    /// Ce qui reste à faire aujourd'hui (créateur : tout ce qu'il a à faire), sans ce qui vient d'être coché.
    func aFaire(_ faites: Set<String>, _ maintenant: Date) -> Int {
        let cochees = taches.filter { t in
            faites.contains(t.id) && (createur || Mots.date(t.jour).map { Mots.jours(de: maintenant, a: $0) <= 0 } ?? false)
        }
        return max(0, (createur ? nbTaches : compteurs.taches) - cochees.count)
    }

    func enTaches(_ n: Int) -> String { mots.t("\(n) tâche\(n > 1 ? "s" : "")", "\(n) task\(n > 1 ? "s" : "")") }

    /// Le prochain rendez-vous, sauf si une publication tombe un jour avant lui.
    func suivant(_ maintenant: Date, _ faites: Set<String>) -> Suivant {
        let m = mots, r = aVenir(maintenant).first
        if let p = publicationDabord(maintenant), let d = Mots.date(p.jour) {
            let j = m.jour(p.jour, maintenant, court: false), n = Mots.jours(de: maintenant, a: d)
            let quand = n > 6 ? m.t("le \(j)", "on \(j)") : anglais && n > 1 ? j : m.bas(j)
            return Suivant(icone: "paperplane", quand: m.t("À publier \(quand)", "To post \(quand)"), titre: sansMontant(p.titre), detail: p.detail, ligne: "\(j) · \(sansMontant(p.titre))", url: p.url)
        }
        if let r {
            let demain = Mots.jours(de: maintenant, a: r.date) > 0, heure = m.heure(r.date)
            let minutes = r.date.timeIntervalSince(maintenant) / 60, quand = m.dans(r, maintenant)
            return Suivant(
                icone: icone(r), quand: quand,
                quandHeure: r.journee || minutes <= 60 ? nil : quand + (demain ? " " : " · ") + heure, titre: sansMontant(r.titre),
                detail: r.journee ? m.t("Toute la journée", "All day") : [heure, r.detail].filter { !$0.isEmpty }.joined(separator: " · "),
                ligne: (demain ? m.t("Demain ", "Tomorrow ") : "") + (r.journee ? "" : heure + " ") + sansMontant(r.titre),
                url: r.url, debut: !r.journee && minutes > 0 && minutes <= 60 ? r.date : nil
            )
        }
        let n = aFaire(faites, maintenant)
        if n > 0, let t = taches.first(where: { !faites.contains($0.id) }) {
            return Suivant(icone: "checkmark.circle", quand: enTaches(n), titre: sansMontant(t.texte), detail: "", ligne: enTaches(n), url: createur ? "/?open=cs-tab&tab=todo" : "/?open=view&view=todo")
        }
        let rien = m.t("Rien de prévu", "Nothing planned")
        return Suivant(icone: "calendar", quand: m.t("Aujourd'hui", "Today"), titre: rien, detail: "", ligne: rien, url: createur ? "/?open=cs-tab&tab=planning" : "/?open=view&view=planning")
    }

    /// Trois lignes au plus : les rendez-vous du jour, les publications, les tâches, puis demain.
    func rangs(_ maintenant: Date, _ faites: Set<String>) -> [Rang] {
        let m = mots, l = aVenir(maintenant)
        func rdv(_ r: RendezVous, _ jour: String) -> Rang {
            Rang(icone: icone(r), fort: [jour, r.journee ? "" : m.heure(r.date)].filter { !$0.isEmpty }.joined(separator: " "), texte: sansMontant(r.titre))
        }
        let duJour = l.filter { Mots.jours(de: maintenant, a: $0.date) <= 0 }.prefix(2).map { rdv($0, "") }
        let demain = l.filter { Mots.jours(de: maintenant, a: $0.date) > 0 }.map { rdv($0, m.t("Dem.", "Tmrw")) }
        let publier = missions.prefix(2).map { Rang(icone: "paperplane", fort: m.jourBref($0.jour, maintenant), texte: sansMontant($0.titre)) }
        let reste = taches.filter { !faites.contains($0.id) }.map { Rang(icone: "circle", fort: "", texte: sansMontant($0.texte)) }
        let tout = Array((duJour + publier + reste + demain).prefix(3))
        return tout.isEmpty ? [Rang(icone: "calendar", fort: "", texte: m.t("Rien de prévu", "Nothing planned"))] : tout
    }
}

/// « Prochain » : sous l'heure en trois lignes, au-dessus de l'heure en une seule.
struct VerrouProchainVue: View {
    let s: Suivant
    @Environment(\.widgetFamily) private var taille

    var body: some View {
        Group {
            if taille == .accessoryInline { Label(s.ligne, systemImage: s.icone) } else { bloc }
        }
        .widgetURL(lien(s.url))
    }

    /// Le nom de la marque est souvent à la fin du titre : plutôt deux lignes de titre que des points.
    var bloc: some View {
        ViewThatFits(in: .horizontal) {
            lignes(17, longues: false)
            lignes(15, longues: false)
            lignes(15, longues: true)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    func lignes(_ corps: CGFloat, longues: Bool) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            HStack(spacing: 5) {
                Image(systemName: s.icone).font(.system(size: 13, weight: .semibold)).accessibilityHidden(true)
                Text(longues ? s.quandHeure ?? s.quand : s.quand).font(.system(size: 15, weight: .semibold)).lineLimit(1)
            }
            .widgetAccentable()
            .sansPeser()
            Text(s.titre).font(.system(size: corps, weight: .semibold)).lineLimit(longues ? 2 : 1)
            if longues {
                EmptyView()
            } else if let d = s.debut {
                HStack(spacing: 7) {
                    Text(d, format: .dateTime.hour().minute()).font(.system(size: 14))
                    ProgressView(timerInterval: d.addingTimeInterval(-3600)...d, countsDown: false, label: { EmptyView() }, currentValueLabel: { EmptyView() })
                        .progressViewStyle(.linear).widgetAccentable().accessibilityHidden(true)
                }
                .sansPeser()
            } else if !s.detail.isEmpty {
                Text(s.detail).font(.system(size: 14)).foregroundStyle(.secondary).lineLimit(1).sansPeser()
            }
        }
        .minimumScaleFactor(0.8)
    }
}

private extension View {
    /// Seul le titre décide s'il faut deux lignes : le reste ne compte pas dans la largeur voulue.
    func sansPeser() -> some View { frame(minWidth: 0, idealWidth: 0, maxWidth: .infinity, alignment: .leading) }
}

/// « Ma journée » : trois lignes, chacune avec son icône.
struct VerrouJourneeVue: View {
    let rangs: [Rang]
    let vers: String
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            ForEach(Array(rangs.enumerated()), id: \.offset) { _, r in
                HStack(spacing: 6) {
                    Image(systemName: r.icone).font(.system(size: 12, weight: .semibold)).frame(width: 17).widgetAccentable().accessibilityHidden(true)
                    Text("\(Text(r.fort).fontWeight(.semibold))\(r.fort.isEmpty ? "" : " ")\(r.texte)").font(.system(size: 14)).allowsTightening(true)
                }
            }
        }
        .lineLimit(1)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetURL(lien(vers))
    }
}

/// Un rond : l'icône, puis le nombre. `part` : un arc qui se remplit (les jours avant une publication).
struct VerrouRond: View {
    let icone: String
    let nombre: String
    /// Lu par VoiceOver : « 4 tâches ».
    let dit: String
    let vers: String
    var part: Double?

    var body: some View {
        Group {
            if let part {
                Gauge(value: part) {
                    Image(systemName: icone).font(.system(size: 13, weight: .semibold))
                } currentValueLabel: {
                    Text(nombre).font(.system(size: 21, weight: .semibold)).minimumScaleFactor(0.6)
                }
                .gaugeStyle(.accessoryCircular)
            } else {
                ZStack {
                    AccessoryWidgetBackground()
                    VStack(spacing: 0) {
                        Image(systemName: icone).font(.system(size: 15, weight: .semibold)).frame(height: 18)
                        Text(nombre).font(.system(size: 23, weight: .semibold)).minimumScaleFactor(0.6).lineLimit(1)
                    }
                    .padding(.horizontal, 6)
                }
            }
        }
        .widgetAccentable()
        .widgetURL(lien(vers))
        .accessibilityElement(children: .ignore).accessibilityLabel(dit)
    }
}
