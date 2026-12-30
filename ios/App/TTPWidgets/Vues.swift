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
    let encre: Encre
    var body: some View {
        HStack(spacing: 10) {
            Button(intent: CocherTache(id: tache.id)) {
                Image(systemName: faite ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 20, weight: .medium)).foregroundStyle(faite ? encre.base : encre.doux)
                    .frame(width: 32, height: 32).contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .padding(-5)
            .accessibilityLabel(faite ? "Remettre à faire : \(tache.texte)" : "Terminer : \(tache.texte)")
            Text(tache.texte).font(.system(size: 17, weight: .medium)).kerning(-0.2).strikethrough(faite)
                .foregroundStyle(faite ? encre.doux : encre.base).lineLimit(1)
            Spacer(minLength: 0)
        }
        .frame(height: 30)
    }
}

// ─── Les phrases ────────────────────────────────────────────────────────────

/// Une ligne de phrase et la page qu'elle ouvre. `icone` : en colonne, devant une liste de lignes.
struct Ligne {
    var icone: String?
    let mots: [Mot]
    var url: String?
}

extension Mots {
    /// « Dans 49 min » devient « dans 49 min », sans coupure au milieu.
    func bas(_ s: String) -> String { s.prefix(1).lowercased() + s.dropFirst() }
    func colle(_ s: String) -> String { s.replacingOccurrences(of: " ", with: "\u{00A0}") }

    /// « demain », « jeudi », « le 14 janv. » ; `icone` : un calendrier devant le jour.
    func echeance(_ iso: String, _ maintenant: Date, icone: Bool = false) -> [Mot] {
        guard let d = Mots.date(iso) else { return [] }
        let proche = (0...6).contains(Mots.jours(de: maintenant, a: d))
        let mot = Mot.fort(colle(proche && !anglais ? bas(jour(iso, maintenant, court: false)) : jour(iso, maintenant, court: false)))
        return icone ? [.icone("calendar"), mot] : proche ? [mot] : [.doux(t("le", "on")), mot]
    }

    /// « Visio Nordik à 14:30 dans 49 min », « Studio Kali demain à 09:00 » ; `icone` : une horloge au lieu de « à ».
    func rendezVous(_ r: Etat.RendezVous, _ maintenant: Date, attente: Bool, icone: Bool = false) -> [Mot] {
        let demain = Mots.jours(de: maintenant, a: r.date) > 0
        let titre = Mot.fort(court(r.titre, icone ? 24 : 30))
        let jour = demain ? t("demain", "tomorrow") : t("aujourd'hui", "today"), a = t("à", "at")
        if r.journee { return [titre, .doux(jour)] }
        let avant: [Mot] = icone ? (demain ? [.doux(jour)] : []) + [.icone("clock.fill")] : [.doux(demain ? "\(jour) \(a)" : a)]
        let heure = [titre] + avant + [.fort(heure(r.date))]
        return demain || !attente ? heure : heure + [.doux(colle(bas(dans(r, maintenant))))]
    }

    /// Un intitulé trop long s'arrête à un mot entier.
    func court(_ s: String, _ max: Int = 30) -> String {
        guard s.count > max else { return s }
        let debut = s.prefix(max - 1)
        return (debut.lastIndex(of: " ").map { String(debut[..<$0]) } ?? String(debut)) + "…"
    }
}

extension Etat {
    var mots: Mots { Mots(anglais: anglais) }

    /// La prochaine publication, si elle tombe un jour avant le prochain rendez-vous (ou s'il n'y en a pas).
    func publicationDabord(_ maintenant: Date) -> Mission? {
        guard let p = publier, let d = Mots.date(p.jour) else { return nil }
        guard let r = aVenir(maintenant).first else { return p }
        return d < Calendar.current.startOfDay(for: r.date) ? p : nil
    }

    /// Le prochain rendez-vous, ou la prochaine publication d'un créateur.
    func prochain(_ maintenant: Date) -> Ligne {
        let m = mots
        if createur, publicationDabord(maintenant) != nil || aVenir(maintenant).isEmpty {
            guard let p = publier else { return Ligne(mots: [.fort(m.t("Rien", "Nothing")), .doux(m.t("à publier", "to post"))], url: "/?open=cs-tab&tab=missions") }
            return Ligne(mots: [.fort(m.court(p.titre, 24)), .doux(m.t("à publier", "to post"))]
                + (p.jour.map { m.echeance($0, maintenant, icone: true) } ?? []) + (p.detail.isEmpty ? [] : [.doux(m.bas(p.detail))]), url: p.url)
        }
        guard let r = aVenir(maintenant).first else { return Ligne(mots: [.fort("Rien"), .doux("de prévu aujourd'hui")], url: "/?open=view&view=planning") }
        return Ligne(mots: m.rendezVous(r, maintenant, attente: true, icone: true), url: r.url)
    }

    /// Ce qu'il reste à encaisser, ou les gains d'un créateur.
    func argentEnMots(_ maintenant: Date) -> Ligne {
        let m = mots
        let url = createur ? "/?open=cs-tab&tab=gains" : "/?open=view&view=facturation"
        guard let a = argent else {
            return Ligne(mots: createur ? [.fort(m.t("Rien", "Nothing")), .doux(m.t("à venir", "coming"))] : [.fort("Montants"), .doux("réservés aux"), .fort("fondateurs")], url: url)
        }
        if !createur {
            if a.ligne.hasPrefix("Aucun") { return Ligne(mots: [.fort("Rien"), .doux("à encaisser")], url: url) }
            return Ligne(mots: [.fort(m.colle(a.valeur)), .doux("à encaisser"), .fort(m.colle(a.ligne))] + (a.ton == "retard" ? [.doux("dont"), .retard(a.detail)] : []), url: url)
        }
        // « En décembre » : « gagnés en décembre », le mois en blanc. « À venir » : tout en gris.
        let morceaux = m.bas(a.ligne).split(separator: " ", maxSplits: 1).map(String.init)
        let periode: [Mot] = a.ton == "" && a.ligne == m.t("À venir", "Coming") || morceaux.count < 2 ? [.doux(m.bas(a.ligne))] : [.doux(m.t("gagnés", "earned") + " " + morceaux[0]), .fort(morceaux[1])]
        return Ligne(mots: [.fort(m.colle(a.valeur))] + periode + (a.verse.map { [.doux(m.bas(m.verse($0, maintenant)))] } ?? []), url: url)
    }

    /// La journée : les deux prochains rendez-vous, ou les deux prochaines missions.
    func journee(_ maintenant: Date) -> [Ligne] {
        let m = mots
        if createur {
            guard nbMissions > 0 else { return [Ligne(mots: [.fort(m.t("Aucune mission", "No jobs")), .doux(m.t("en cours", "active"))])] }
            let tete = m.t("\(nbMissions) mission\(nbMissions > 1 ? "s" : "")", "\(nbMissions) job\(nbMissions > 1 ? "s" : "")")
            return [Ligne(mots: [.fort(tete), .doux(m.t("en cours", "active"))])] + missions.prefix(2).enumerated().map { i, x in
                let quand = x.jour.map { [.doux(m.t("pour", "due"))] + m.echeance($0, maintenant) } ?? []
                let etape = i == 0 ? x.detail.components(separatedBy: " · ").last.map { [Mot.doux(m.bas($0))] } ?? [] : []
                return Ligne(mots: (i == 0 ? [] : [.doux(m.t("puis", "then"))]) + [.fort(m.court(x.titre))] + quand + etape, url: x.url)
            }
        }
        let l = aVenir(maintenant)
        guard !l.isEmpty else { return [Ligne(mots: [.fort("Rien"), .doux("de prévu aujourd'hui ni demain")])] }
        let auj = l.filter { Mots.jours(de: maintenant, a: $0.date) <= 0 }.count
        return [Ligne(mots: [.fort(auj == 0 ? "Rien" : "\(auj) rendez-vous"), .doux("aujourd'hui")])] + l.prefix(2).enumerated().map { i, r in
            Ligne(mots: (i == 0 ? [] : [.doux("puis")]) + m.rendezVous(r, maintenant, attente: i == 0), url: r.url)
        }
    }

    /// Ce qui attend l'agence. Un chiffre inconnu (lecture ratée, réservé aux fondateurs) ne se dit pas.
    func aTraiter() -> [Ligne] {
        func ligne(_ icone: String, _ n: Int?, _ un: String, _ des: String, _ suite: String, _ url: String) -> Ligne? {
            guard let n else { return nil }
            return Ligne(icone: icone, mots: [n == 0 ? .doux("0\u{00A0}\(un)") : .fort("\(n)\u{00A0}\(n > 1 ? des : un)"), .doux(suite)], url: url)
        }
        return [
            ligne("envelope.fill", compteurs.mails, "mail", "mails", "à lire", "/?open=mails"),
            ligne("play.rectangle.fill", compteurs.valider, "contenu", "contenus", "à valider", "/?open=view&view=briefs"),
            ligne("hand.raised.fill", compteurs.accords, "accord", "accords", "à donner", "/?open=view&view=agent"),
            ligne("checkmark.circle.fill", compteurs.taches, "tâche", "tâches", "aujourd'hui", "/?open=view&view=todo"),
        ].compactMap(\.self)
    }
}

// ─── Les widgets ────────────────────────────────────────────────────────────

/// Petit : une phrase.
struct PhraseVue: View {
    let ligne: Ligne, encre: Encre
    var prive = false
    var body: some View {
        Ajuste { Phrase(ligne.mots, $0, encre) }
            .privacySensitive(prive)
            .widgetURL(ligne.url.flatMap(lien))
    }
}

/// Plusieurs phrases à la suite, chacune ouvre sa page.
struct Lignes: View {
    let lignes: [Ligne], taille: CGFloat, encre: Encre
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(lignes.enumerated()), id: \.offset) { _, l in
                if let u = l.url.flatMap(lien) { Link(destination: u) { ligne(l) } } else { ligne(l) }
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder private func ligne(_ l: Ligne) -> some View {
        if let i = l.icone {
            HStack(alignment: .firstTextBaseline, spacing: taille * 0.36) {
                Image(systemName: i).font(.system(size: taille * 0.86, weight: .semibold)).foregroundStyle(encre.couleur(l.mots[0].ton))
                    .frame(width: taille * 1.2).accessibilityHidden(true)
                Phrase(l.mots, taille, encre).lineLimit(1)
            }
        } else {
            Phrase(l.mots, taille, encre)
        }
    }
}

struct JourneeVue: View {
    let e: Etat, faites: Set<String>, maintenant: Date, grand: Bool, encre: Encre
    var body: some View {
        Group {
            if grand {
                // Autant de tâches que la place le permet.
                ViewThatFits(in: .vertical) {
                    bloc(23, 6)
                    bloc(23, 5)
                    bloc(23, 4)
                    bloc(23, 3)
                    bloc(19, 3)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            } else {
                Ajuste { Lignes(lignes: e.journee(maintenant), taille: $0, encre: encre) }
            }
        }
        .widgetURL(lien(e.createur ? "/?open=cs-tab&tab=missions" : "/?open=view&view=planning"))
    }
}

extension JourneeVue {
    private func bloc(_ taille: CGFloat, _ combien: Int) -> some View {
        VStack(alignment: .leading, spacing: 18) {
            Lignes(lignes: e.journee(maintenant), taille: taille, encre: encre)
            TachesVue(e: e, faites: faites, combien: combien, encre: encre)
        }
    }
}

struct TachesVue: View {
    let e: Etat, faites: Set<String>, combien: Int, encre: Encre
    var body: some View {
        let m = e.mots, n = e.nbTaches
        VStack(alignment: .leading, spacing: 4) {
            Phrase([.fort(n == 0 ? m.t("Aucune tâche", "Nothing") : m.t("\(n) tâche\(n > 1 ? "s" : "")", "\(n) task\(n > 1 ? "s" : "")")), .doux(m.t("à faire", "to do"))], 23, encre)
            ForEach(e.taches.prefix(combien)) { LigneTache(tache: $0, faite: faites.contains($0.id), encre: encre) }
        }
        .frame(maxWidth: .infinity, alignment: .topLeading)
    }
}

struct TraiterVue: View {
    let e: Etat, faites: Set<String>, encre: Encre
    var body: some View {
        if e.createur {
            ViewThatFits(in: .vertical) {
                TachesVue(e: e, faites: faites, combien: 3, encre: encre)
                TachesVue(e: e, faites: faites, combien: 2, encre: encre)
            }
            .frame(maxHeight: .infinity, alignment: .topLeading)
            .widgetURL(lien("/?open=cs-tab&tab=todo"))
        } else {
            Ajuste { Lignes(lignes: e.aTraiter(), taille: $0, encre: encre) }
        }
    }
}
