import AppIntents
import SwiftUI
import WidgetKit

// ─── Cocher une tâche ───────────────────────────────────────────────────────

struct CocherTache: AppIntent {
    static let title: LocalizedStringResource = "Cocher une tâche"
    static let isDiscoverable = false

    @Parameter(title: "Tâche") var id: String

    init() {}
    init(id: String) { self.id = id }

    func perform() async throws -> some IntentResult {
        Magasin.basculer(tache: id)
        return .result()
    }
}

struct LigneTache: View {
    let tache: Etat.Tache
    let faite: Bool
    let quand: String
    let p: Palette
    var body: some View {
        HStack(spacing: 11) {
            Button(intent: CocherTache(id: tache.id)) {
                ZStack {
                    if faite {
                        Circle().fill(p.accent)
                        Trace(d: "M2.5 6.2 L5 8.7 L9.5 3.6", cadre: 12).stroke(p.fond, lineWidth: 2).frame(width: 12, height: 12)
                    } else {
                        Circle().strokeBorder(p.gris, lineWidth: 1.6)
                    }
                }
                .frame(width: 20, height: 20)
                .frame(width: 32, height: 32)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(-6)
            .accessibilityLabel(faite ? "Remettre à faire : \(tache.texte)" : "Terminer : \(tache.texte)")
            Text(tache.texte).font(.ttp(15, .moyen)).strikethrough(faite).foregroundStyle(faite ? p.gris : p.encre).lineLimit(1)
            Spacer(minLength: 0)
            if !faite, !quand.isEmpty { Text(quand).font(.ttp(13)).foregroundStyle(p.gris).fixedSize() }
        }
        .frame(height: 32)
    }
}

struct LigneDatee: View {
    let quand: String
    let largeur: CGFloat
    let premiere: Bool
    let titre: String
    let detail: String
    let p: Palette
    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(quand).font(.ttp(14, .gras)).monospacedDigit().foregroundStyle(premiere ? p.accent : p.gris)
                .lineLimit(1).minimumScaleFactor(0.8).frame(width: largeur, alignment: .leading)
            VStack(alignment: .leading, spacing: 1) {
                Text(titre).font(.ttp(15, .moyen)).foregroundStyle(p.encre).lineLimit(1)
                Text(detail).font(.ttp(13)).foregroundStyle(p.gris).lineLimit(1)
            }
            Spacer(minLength: 0)
        }
    }
}

// ─── Petit : un chiffre, deux lignes ────────────────────────────────────────

struct Petit: View {
    let icone: Icone
    let titre: String
    let valeur: String
    var taille: CGFloat = 30
    let ligne: String
    let detail: String
    var tonDetail: Color?
    var prive = false
    let p: Palette
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Entete(icone: icone, titre: titre, p: p)
            Spacer(minLength: 0)
            Text(valeur).font(.ttp(taille, .gras)).kerning(-0.6).foregroundStyle(p.encre).lineLimit(1).minimumScaleFactor(0.6)
                .privacySensitive(prive)
                .padding(.bottom, 4)
            Text(ligne).font(.ttp(14, .moyen)).foregroundStyle(p.encre).lineLimit(1).padding(.bottom, 2)
            Text(detail.isEmpty ? " " : detail).font(.ttp(13, tonDetail == nil ? .normal : .moyen)).foregroundStyle(tonDetail ?? p.gris).lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct ProchainVue: View {
    let e: Etat, maintenant: Date, p: Palette
    var m: Mots { Mots(anglais: e.anglais) }
    var body: some View {
        if e.createur {
            if let pub = e.publier {
                Petit(icone: .brief, titre: m.t("À publier", "To post"), valeur: m.jour(pub.jour, maintenant, court: false),
                      ligne: pub.titre, detail: pub.detail, p: p)
                    .widgetURL(lien(pub.url))
            } else {
                VStack(alignment: .leading) { Entete(icone: .brief, titre: m.t("À publier", "To post"), p: p); Vide(texte: m.t("Aucun", "None"), p: p) }
                    .widgetURL(lien("/?open=cs-tab&tab=missions"))
            }
        } else if let r = e.aVenir(maintenant).first {
            let demain = Mots.jours(de: maintenant, a: r.date) > 0
            Petit(icone: .planning, titre: "Prochain", valeur: r.journee ? (demain ? m.dans(r, maintenant) : "Journée") : m.heure(r.date),
                  taille: 34, ligne: r.titre, detail: r.journee && demain ? r.detail : m.dans(r, maintenant), p: p)
                .widgetURL(lien(r.url))
        } else {
            VStack(alignment: .leading) { Entete(icone: .planning, titre: "Prochain", p: p); Vide(texte: "Aucun", p: p) }
                .widgetURL(lien("/?open=view&view=planning"))
        }
    }
}

struct ArgentVue: View {
    let e: Etat, maintenant: Date, p: Palette
    var m: Mots { Mots(anglais: e.anglais) }
    var titre: String { e.createur ? m.t("Mes gains", "My earnings") : "À encaisser" }
    var body: some View {
        Group {
            if let a = e.argent {
                Petit(icone: .argent, titre: titre, valeur: a.valeur, ligne: a.ligne, detail: a.verse.map { m.verse($0, maintenant) } ?? a.detail,
                      tonDetail: a.ton == "retard" ? p.rouge : a.ton == "ok" ? p.vert : nil, prive: true, p: p)
            } else {
                VStack(alignment: .leading) {
                    Entete(icone: .argent, titre: titre, p: p)
                    Vide(texte: e.createur ? m.t("Aucun", "None") : "Réservé aux fondateurs", p: p)
                }
            }
        }
        .widgetURL(lien(e.createur ? "/?open=cs-tab&tab=gains" : "/?open=view&view=facturation"))
    }
}

// ─── Moyen et grand ─────────────────────────────────────────────────────────

struct JourneeVue: View {
    let e: Etat, faites: Set<String>, maintenant: Date, grand: Bool, p: Palette
    var m: Mots { Mots(anglais: e.anglais) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if e.createur {
                Entete(icone: .missions, titre: m.t("Mes missions", "My jobs"),
                       droite: e.nbMissions == 0 ? "" : m.t("\(e.nbMissions) en cours", "\(e.nbMissions) active"), p: p)
                lignes(e.missions.prefix(2).enumerated().map { i, x in
                    (x.url, LigneDatee(quand: x.jour == nil ? "—" : m.jourCourt(x.jour), largeur: 62, premiere: i == 0, titre: x.titre, detail: x.detail, p: p))
                })
            } else {
                Entete(icone: .planning, titre: "Ma journée", droite: m.jourTitre(maintenant), p: p)
                lignes(e.aVenir(maintenant).prefix(2).enumerated().map { i, r in
                    let quand = m.dans(r, maintenant)
                    let detail = i == 0 || Mots.jours(de: maintenant, a: r.date) > 0 ? [quand, r.detail].filter { !$0.isEmpty }.joined(separator: " · ") : r.detail
                    return (r.url, LigneDatee(quand: r.journee ? "Jour" : m.heure(r.date), largeur: 46, premiere: i == 0, titre: r.titre, detail: detail, p: p))
                })
            }
            if grand {
                Rectangle().fill(p.trait).frame(height: 1)
                Text(m.t("Tâches", "Tasks")).font(.ttp(13, .gras)).foregroundStyle(p.gris).padding(.top, 12).padding(.bottom, 4)
                TachesVue(e: e, faites: faites, maintenant: maintenant, combien: 4, p: p)
            }
        }
        .widgetURL(lien(e.createur ? "/?open=cs-tab&tab=missions" : "/?open=view&view=planning"))
    }

    @ViewBuilder private func lignes(_ l: [(String, LigneDatee)]) -> some View {
        if l.isEmpty {
            Vide(texte: m.t("Aucun", "None"), p: p)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(l.enumerated()), id: \.offset) { _, x in
                    Spacer(minLength: 0)
                    if let u = lien(x.0) { Link(destination: u) { x.1 } } else { x.1 }
                }
                Spacer(minLength: 0)
            }
            .padding(.top, 6)
            .frame(maxHeight: grand ? 128 : .infinity)
        }
    }
}

struct TachesVue: View {
    let e: Etat, faites: Set<String>, maintenant: Date, combien: Int, p: Palette
    var body: some View {
        let m = Mots(anglais: e.anglais)
        if e.taches.isEmpty {
            Vide(texte: m.t("Aucun", "None"), p: p)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(e.taches.prefix(combien)) { t in
                    LigneTache(tache: t, faite: faites.contains(t.id), quand: m.jour(t.jour, maintenant), p: p)
                }
                Spacer(minLength: 0)
            }
        }
    }
}

struct TraiterVue: View {
    let e: Etat, faites: Set<String>, maintenant: Date, p: Palette
    var m: Mots { Mots(anglais: e.anglais) }
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if e.createur {
                Entete(icone: .taches, titre: m.t("À faire", "To do"), droite: e.nbTaches == 0 ? "" : "\(e.nbTaches)", p: p)
                TachesVue(e: e, faites: faites, maintenant: maintenant, combien: 3, p: p).padding(.top, 10)
                    .widgetURL(lien("/?open=cs-tab&tab=todo"))
            } else {
                Entete(icone: .taches, titre: "À traiter", p: p)
                HStack(spacing: 8) {
                    tuile(.mails, e.compteurs.mails, "Mails", "/?open=mails")
                    tuile(.missions, e.compteurs.valider, "À valider", "/?open=view&view=briefs")
                    if e.compteurs.accords != nil {
                        tuile(.taches, e.compteurs.accords, "Accords", "/?open=view&view=agent")
                    } else {
                        tuile(.taches, e.compteurs.taches, "Tâches", "/?open=view&view=todo")
                    }
                }
                .padding(.top, 12)
            }
        }
    }

    private func tuile(_ i: Icone, _ n: Int?, _ nom: String, _ vers: String) -> some View {
        Link(destination: lien(vers)!) {
            VStack(alignment: .leading, spacing: 0) {
                IconeVue(icone: i, couleur: p.gris)
                Spacer(minLength: 0)
                Text(n.map(String.init) ?? "—").font(.ttp(24, .gras)).foregroundStyle(p.encre)
                Text(nom).font(.ttp(13, .moyen)).foregroundStyle(p.gris).lineLimit(1)
            }
            .padding(.vertical, 11).padding(.horizontal, 12)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .background(p.tuile, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .accessibilityElement(children: .combine)
    }
}

// ─── Écran verrouillé (police du système, jamais de montant) ────────────────

struct VerrouLignes: View {
    let e: Etat, maintenant: Date
    var body: some View {
        let m = Mots(anglais: e.anglais)
        VStack(alignment: .leading, spacing: 1) {
            if e.createur {
                if let x = e.publier {
                    let j = m.jour(x.jour, maintenant, court: false)
                    Text(x.titre).fontWeight(.semibold)
                    Text(m.t("À publier \(j.prefix(1).lowercased() + j.dropFirst())", "To post \(j.lowercased())"))
                    if !x.detail.isEmpty { Text(x.detail).opacity(0.8) }
                } else {
                    Text(m.t("À publier", "To post")).fontWeight(.semibold)
                    Text(m.t("Aucun", "None"))
                }
            } else {
                let l = e.aVenir(maintenant)
                if let a = l.first { Text("\(quand(a, m)) \(a.titre)").fontWeight(.semibold) } else { Text("Aucun rendez-vous").fontWeight(.semibold) }
                if l.count > 1 { Text("Puis \(quand(l[1], m)) \(l[1].titre)") }
                Text(e.compteurs.taches == 1 ? "1 tâche ce jour" : "\(e.compteurs.taches) tâches ce jour").opacity(0.8)
            }
        }
        .font(.system(size: 14)).lineLimit(1)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetURL(lien(e.createur ? e.publier?.url ?? "/?open=cs-tab&tab=missions" : "/?open=view&view=planning"))
    }

    private func quand(_ r: Etat.RendezVous, _ m: Mots) -> String {
        if Mots.jours(de: maintenant, a: r.date) > 0 { return m.t("Demain", "Tomorrow") }
        return r.journee ? "Auj." : m.heure(r.date)
    }
}

struct VerrouRond: View {
    let nombre: String
    let nom: String
    let vers: String
    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            VStack(spacing: -1) {
                Text(nombre).font(.system(size: 22, weight: .semibold)).minimumScaleFactor(0.6)
                Text(nom).font(.system(size: 11, weight: .medium)).minimumScaleFactor(0.8)
            }
            .lineLimit(1).padding(.horizontal, 4)
        }
        .widgetURL(lien(vers))
        .accessibilityElement(children: .combine)
    }
}
