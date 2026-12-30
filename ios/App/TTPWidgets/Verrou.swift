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
    /// Ce qui reste à faire aujourd'hui (créateur : tout ce qu'il a à faire), sans ce qui vient d'être coché.
    func aFaire(_ faites: Set<String>, _ maintenant: Date) -> Int {
        let cochees = taches.filter { t in
            faites.contains(t.id) && (createur || Mots.date(t.jour).map { Mots.jours(de: maintenant, a: $0) <= 0 } ?? false)
        }
        return max(0, (createur ? nbTaches : compteurs.taches) - cochees.count)
    }

    func enTaches(_ n: Int) -> String { mots.t("\(n) tâche\(n > 1 ? "s" : "")", "\(n) task\(n > 1 ? "s" : "")") }

    /// Le prochain rendez-vous, sauf si une publication tombe un jour avant lui.
    func suivant(_ maintenant: Date, _ faites: Set<String>, compte: Bool = true) -> Suivant {
        let m = mots, r = aVenir(maintenant).first
        if let p = publicationDabord(maintenant), let d = Mots.date(p.jour) {
            let j = m.jour(p.jour, maintenant, court: false), n = Mots.jours(de: maintenant, a: d)
            let quand = n > 6 ? m.t("le \(j)", "on \(j)") : anglais && n > 1 ? j : m.bas(j)
            return Suivant(icone: p.etape == 0 ? "arrow.up.circle" : "paperplane", quand: p.echeance(m, quand), titre: sansMontant(p.titre), detail: p.detail, ligne: "\(j) · \(sansMontant(p.titre))", url: p.url)
        }
        if let r {
            let n = Mots.jours(de: maintenant, a: r.date), heure = m.heure(r.date)
            let minutes = r.date.timeIntervalSince(maintenant) / 60, quand = m.dans(r, maintenant, compte: compte)
            return Suivant(
                icone: Etat.icone(r.genre), quand: quand,
                quandHeure: r.journee || compte && minutes <= 60 ? nil : quand + (n > 0 ? " " : " · ") + heure, titre: sansMontant(r.titre),
                detail: r.journee ? m.t("Toute la journée", "All day") : [heure, r.detail].filter { !$0.isEmpty }.joined(separator: " · "),
                ligne: (n > 1 ? m.jourBref(Mots.iso(r.date), maintenant) + " " : n > 0 ? m.t("Demain ", "Tomorrow ") : "") + (r.journee ? "" : heure + " ") + sansMontant(r.titre),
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

    /// Dans le même ordre que sur l'écran d'accueil. Le jour n'est dit que s'il n'est pas aujourd'hui.
    func rangs(_ maintenant: Date, _ faites: Set<String>) -> [Rang] {
        let m = mots
        func plusTard(_ iso: String?) -> String {
            guard let d = Mots.date(iso), Mots.jours(de: maintenant, a: d) > 0 else { return "" }
            return m.jourBref(iso, maintenant)
        }
        let tout: [Rang] = moments(maintenant).compactMap { x in
            switch x {
            case .rdv(let r): Rang(icone: Etat.icone(r.genre), fort: [plusTard(Mots.iso(r.date)), r.journee ? "" : m.heure(r.date)].filter { !$0.isEmpty }.joined(separator: " "), texte: sansMontant(r.titre))
            case .mission(let p): Rang(icone: p.etape == 0 ? "arrow.up.circle" : "paperplane", fort: m.jourBref(p.jour, maintenant), texte: sansMontant(p.titre))
            case .tache(let t): faites.contains(t.id) ? nil : Rang(icone: "circle", fort: plusTard(t.jour), texte: sansMontant(t.texte))
            }
        }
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

/// « Ma journée » : chaque titre en entier. Trois choses si leurs titres sont courts, sinon deux, sinon la
/// première seule, avec le compte de ce qui attend, en gris, s'il reste de la place.
struct VerrouJourneeVue: View {
    let rangs: [Rang]
    /// « 1 collab · 4 tâches ».
    let bilan: String
    let vers: String

    var body: some View {
        ViewThatFits(in: .vertical) {
            liste(3, 14)
            liste(3, 13)
            avecBilan(2)
            liste(2, 13)
            avecBilan(1, lignes: 3)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetURL(lien(vers))
    }

    private func avecBilan(_ n: Int, lignes: Int? = nil) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            liste(n, 13, lignes: lignes)
            if !bilan.isEmpty { Text(bilan).font(.system(size: 13)).foregroundStyle(.secondary).lineLimit(1).padding(.leading, 21) }
        }
    }

    private func liste(_ n: Int, _ corps: CGFloat, lignes: Int? = nil) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            ForEach(Array(rangs.prefix(n).enumerated()), id: \.offset) { _, r in
                HStack(alignment: .firstTextBaseline, spacing: 5) {
                    Image(systemName: r.icone).font(.system(size: 12, weight: .semibold)).frame(width: 16).widgetAccentable().accessibilityHidden(true)
                    Text("\(Text(r.fort).fontWeight(.bold))\(r.fort.isEmpty ? "" : " ")\(r.texte)").font(.system(size: corps, weight: .medium))
                        .lineLimit(lignes).allowsTightening(true).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }
}

/// Un rond : l'icône, puis le nombre. `part` : le cadran de « Prochain », dont les traits s'allument
/// jusqu'au jour dit.
struct VerrouRond: View {
    let icone: String
    let nombre: String
    /// Lu par VoiceOver : « 4 tâches ».
    let dit: String
    let vers: String
    var part: Double?

    var body: some View {
        ZStack {
            if let part {
                traits(0, 42).opacity(0.3)
                traits(0, Int((part * 42).rounded()))
            } else {
                AccessoryWidgetBackground()
            }
            VStack(spacing: 0) {
                Image(systemName: icone).font(.system(size: part == nil ? 15 : 11, weight: .semibold)).frame(height: part == nil ? 18 : 12)
                Text(nombre).font(.system(size: part == nil ? 23 : 17.5, weight: .semibold)).minimumScaleFactor(0.6).lineLimit(1)
            }
            .padding(.horizontal, part == nil ? 6 : 11)
        }
        .widgetAccentable()
        .widgetURL(lien(vers))
        .accessibilityElement(children: .ignore).accessibilityLabel(dit)
    }

    private func traits(_ de: Int, _ a: Int) -> some View {
        Tour(nombre: 42, de: de, a: a, rayon: .infinity, long: 5, large: 2).padding(0.5)
    }
}
