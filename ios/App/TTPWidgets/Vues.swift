import AppIntents
import SwiftUI
import WidgetKit

// Les widgets de l'écran d'accueil. Les mêmes pour l'agence et pour un créateur : même dessin, même
// place, chacun rempli avec ce qui sert à la personne. Rien n'est jamais vide : sans rendez-vous, on
// montre ce qui vient après.

// ─── Cocher une tâche ───────────────────────────────────────────────────────

struct CocherTache: AppIntent {
    static let title: LocalizedStringResource = "Cocher une tâche"
    static let isDiscoverable = false

    @Parameter(title: "Tâche") var id: String

    init() {}
    init(id: String) { self.id = id }

    func perform() async throws -> some IntentResult {
        Magasin.basculer(tache: id)
        // iOS redessine « Ma journée » tout seul ; les autres comptent aussi les tâches.
        for kind in ["ttp.prochain", "ttp.traiter", "ttp.verrou.prochain", "ttp.verrou.journee", "ttp.verrou.premier", "ttp.verrou.second"] {
            WidgetCenter.shared.reloadTimelines(ofKind: kind)
        }
        return .result()
    }
}

/// Le rond d'une tâche. iOS le coche dès le toucher, sans attendre que le widget soit redessiné. Un seul
/// symbole qui change de nom : avec deux dessins, le rond restait pâle jusqu'au toucher suivant.
struct Coche: ToggleStyle {
    let encre: Encre
    func makeBody(configuration c: Configuration) -> some View {
        Image(systemName: c.isOn ? "checkmark.circle.fill" : "circle")
            .symbolRenderingMode(encre.uni ? .monochrome : .palette)
            .foregroundStyle(c.isOn ? encre.surAccent : encre.doux.opacity(0.75), encre.accent)
            .font(.system(size: 20)).frame(width: 20, height: 20)
            .padding(6).contentShape(Rectangle())
    }
}

// ─── Les mots ───────────────────────────────────────────────────────────────

extension Mots {
    func bas(_ s: String) -> String { s.prefix(1).lowercased() + s.dropFirst() }
    func colle(_ s: String) -> String { s.replacingOccurrences(of: " ", with: "\u{00A0}") }
}

extension String {
    var majuscule: String { prefix(1).uppercased() + dropFirst() }
}

extension Etat.Mission {
    /// « à publier », « en validation »… : à lui d'agir quand c'est à rendre ou à publier.
    func etat(_ m: Mots) -> String {
        switch etape {
        case 0: m.t("à rendre", "to send")
        case 1: m.t("en validation", "under review")
        case 2: m.t("à publier", "to post")
        case -1: m.t("en signature", "being signed")
        default: m.bas(detail.components(separatedBy: " · ").last ?? "")
        }
    }
    var sienne: Bool { etape == 0 || etape == 2 }

    /// « À rendre vendredi », « À publier demain ». Un contenu pas encore validé ne se dit jamais « à publier ».
    func echeance(_ m: Mots, _ quand: String) -> String {
        let mot = switch etape {
        case 0: m.t("À rendre", "To send")
        case 1: m.t("Publication", "Goes live")
        default: m.t("À publier", "To post")
        }
        return quand.isEmpty ? mot : "\(mot) \(quand)"
    }
}

extension Etat {
    var mots: Mots { Mots(anglais: anglais) }

    /// Le prochain contenu à rendre ou à publier, s'il tombe un jour avant le prochain rendez-vous (ou s'il n'y en a pas).
    func publicationDabord(_ maintenant: Date) -> Mission? {
        guard let p = publier, let d = Mots.date(p.jour), d >= Calendar.current.startOfDay(for: maintenant) else { return nil }
        guard let r = aVenir(maintenant).first else { return p }
        return d < Calendar.current.startOfDay(for: r.date) ? p : nil
    }
}

// ─── Prochain : le cadran ───────────────────────────────────────────────────

/// Ce qui vient ensuite, en grand au milieu du cadran.
struct Prochaine {
    /// `minutes` : la dernière heure, un trait par minute qui reste. `calme` : plus loin.
    enum Reste { case calme, minutes(Int), plein, libre }
    var icone: String
    var grand: String
    var unite = ""
    var titre: String
    var detail: String
    var reste: Reste
    var url: String
}

extension Etat {
    /// `compte` : on peut dire le temps qui reste (voir `Instant.compte`).
    func prochaine(_ maintenant: Date, _ faites: Set<String>, compte: Bool = true) -> Prochaine {
        let m = mots
        if let p = publicationDabord(maintenant), let d = Mots.date(p.jour) {
            let n = Mots.jours(de: maintenant, a: d)
            let quand = m.jour(p.jour, maintenant)
            return Prochaine(
                icone: p.etape == 0 ? "arrow.up.circle" : "paperplane", grand: n > 1 ? "\(n)" : m.jour(p.jour, maintenant, court: false), unite: n > 1 ? m.t("jours", "days") : "",
                titre: p.titre, detail: p.echeance(m, n > 1 ? (anglais ? quand : m.bas(quand)) : ""),
                reste: n <= 0 ? .plein : .calme, url: p.url
            )
        }
        if let r = aVenir(maintenant).first {
            let n = Mots.jours(de: maintenant, a: r.date), icone = Etat.icone(r.genre), jour = m.jour(Mots.iso(r.date), maintenant, court: false)
            let min = Int((r.date.timeIntervalSince(maintenant) / 60).rounded(.up)), heure = m.heure(r.date)
            if n > 1 {
                return Prochaine(icone: icone, grand: "\(n)", unite: m.t("jours", "days"), titre: r.titre, detail: r.journee ? jour : "\(jour) \(heure)", reste: .calme, url: r.url)
            }
            if r.journee {
                return Prochaine(icone: icone, grand: jour, titre: r.titre, detail: m.t("Toute la journée", "All day"), reste: n > 0 ? .calme : .plein, url: r.url)
            }
            if n > 0 || min > 60 || !compte {
                return Prochaine(icone: icone, grand: heure, titre: r.titre, detail: [m.dans(r, maintenant, compte: compte), r.detail].filter { !$0.isEmpty }.joined(separator: " · "), reste: .calme, url: r.url)
            }
            return Prochaine(
                icone: icone, grand: min > 0 ? "\(min)" : m.t("Maintenant", "Now"), unite: min > 0 ? "min" : "", titre: r.titre,
                detail: [heure, r.detail].filter { !$0.isEmpty }.joined(separator: " · "), reste: min > 0 ? .minutes(min) : .plein, url: r.url
            )
        }
        let n = aFaire(faites, maintenant), page = createur ? "/?open=cs-tab&tab=todo" : "/?open=view&view=todo"
        if n > 0, let t = taches.first(where: { !faites.contains($0.id) }) {
            return Prochaine(icone: "checkmark.circle", grand: "\(n)", unite: m.t(n > 1 ? "tâches" : "tâche", n > 1 ? "tasks" : "task"), titre: t.texte, detail: m.t("À faire", "To do"), reste: .calme, url: page)
        }
        return Prochaine(icone: "checkmark", grand: m.t("Libre", "Free"), titre: m.t("Rien de prévu", "Nothing planned"), detail: "", reste: .libre, url: createur ? "/?open=cs-tab&tab=planning" : "/?open=view&view=planning")
    }

    static func icone(_ genre: String?) -> String {
        ["call": "phone", "reunion": "person.2", "meeting": "person.2", "shoot": "camera", "voyage": "airplane", "deadline": "flag"][genre ?? ""] ?? "calendar"
    }
}

/// Soixante traits autour du widget. Dans la dernière heure, il en reste un par minute.
struct Cadran: View {
    let reste: Prochaine.Reste, encre: Encre

    var body: some View {
        let (n, force, vert): (Int, Double, Bool) = switch reste {
        case .minutes(let min): (max(1, min), 1, false)
        case .calme: (60, encre.lueur ? 0.62 : 0.5, false)
        case .plein: (60, 1, false)
        case .libre: (60, 1, true)
        }
        let couleurs = vert ? [encre.fait.opacity(0.55), encre.fait, encre.fait.opacity(0.55)] : encre.jauge
        ZStack {
            Tour(nombre: 60, de: n, a: 60, rayon: 20).fill(encre.eteint)
            Tour(nombre: 60, de: 0, a: n, rayon: 20)
                .fill(LinearGradient(colors: couleurs, startPoint: .bottomLeading, endPoint: .topTrailing))
                .opacity(force).lueur(encre).widgetAccentable()
        }
        .padding(8)
        .accessibilityHidden(true)
    }
}

struct ProchainVue: View {
    let p: Prochaine, encre: Encre

    var body: some View {
        ZStack {
            Cadran(reste: p.reste, encre: encre)
            // Un titre long prend la place de l'icône, plutôt que d'être coupé.
            ViewThatFits(in: .vertical) {
                centre(icone: true, lignes: nil)
                centre(icone: false, lignes: 3)
            }
            .padding(.horizontal, 23).padding(.vertical, 17)
        }
        .widgetURL(lien(p.url))
        .accessibilityElement(children: .combine)
    }

    private func centre(icone: Bool, lignes: Int?) -> some View {
        VStack(spacing: 0) {
            if icone {
                Image(systemName: p.icone).font(.system(size: 15, weight: .medium))
                    .foregroundStyle({ if case .libre = p.reste { encre.fait } else { encre.accent } }())
                    .frame(height: 18).widgetAccentable().accessibilityHidden(true)
            }
            HStack(alignment: .firstTextBaseline, spacing: 3) {
                Text(p.grand).chiffre(p.grand.count <= 3 ? 42 : p.grand.count <= 5 ? 33 : p.grand.count <= 8 ? 26 : 22).contentTransition(.numericText())
                if !p.unite.isEmpty { Text(p.unite).font(.system(size: 15, weight: .medium)).foregroundStyle(encre.doux) }
            }
            .foregroundStyle(encre.texte).lineLimit(1).minimumScaleFactor(0.6).frame(height: 44)
            Text(p.titre).font(.system(size: 13.5, weight: .medium)).kerning(-0.15).foregroundStyle(encre.texte)
                .lineLimit(lignes).multilineTextAlignment(.center).lineSpacing(-1)
            if !p.detail.isEmpty {
                Text(p.detail).detail().foregroundStyle(encre.doux).lineLimit(1).minimumScaleFactor(0.85).padding(.top, 2)
            }
        }
    }
}

// ─── Argent ─────────────────────────────────────────────────────────────────

/// Un petit bloc : son nom, sa valeur.
struct Bloc: View {
    let nom: String, valeur: String, encre: Encre
    var retard = false
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(nom).detail().foregroundStyle(encre.doux)
            Text(montant: valeur, 18, serre: 0.022).foregroundStyle(retard ? encre.retard : encre.texte)
        }
        .lineLimit(1).minimumScaleFactor(0.75)
        .padding(.horizontal, 12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 15, style: .continuous).fill(encre.creux))
    }
}

extension Etat.Argent {
    /// Créateur : gagné ce mois. Sinon, ce qui arrive (rien versé encore ce mois).
    var duMois: Bool { ton == "ok" || ligne.hasPrefix("En ") || ligne.hasPrefix("In ") }
}

struct ArgentVue: View {
    let e: Etat, maintenant: Date, encre: Encre, moyen: Bool

    var body: some View {
        HStack(spacing: 14) {
            grand.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            if moyen {
                VStack(spacing: 6) { ForEach(blocs, id: \.nom) { Bloc(nom: $0.nom, valeur: $0.valeur, encre: encre, retard: $0.retard) } }
                    .frame(maxWidth: 142)
            }
        }
        .privacySensitive()
        .widgetURL(lien(e.createur ? "/?open=cs-tab&tab=gains" : e.objectif != nil ? "/?open=view&view=objectifs" : e.argent != nil ? "/?open=view&view=facturation" : "/?open=view&view=collabs"))
    }

    @ViewBuilder private var grand: some View {
        let m = e.mots
        if e.createur, let a = e.argent {
            VStack(alignment: .leading, spacing: 0) {
                tete(a.duMois ? m.t("Gagné \(m.bas(a.ligne))", "Earned \(m.bas(a.ligne))") : m.t("À venir", "Upcoming"), a.valeur)
                HStack(alignment: .bottom, spacing: 0) {
                    if let v = a.verse {
                        Text(m.verse(v, maintenant)).detail().foregroundStyle(encre.fait).lineLimit(2).fixedSize(horizontal: false, vertical: true)
                    } else if !moyen, let d = a.echeance {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(m.t("Échéance", "Due")).detail().foregroundStyle(encre.doux)
                            Text(m.jour(d, maintenant)).font(.system(size: 12, weight: .medium)).foregroundStyle(encre.texte)
                        }
                        .lineLimit(1).fixedSize()
                    }
                    Spacer(minLength: 5)
                    Tirelire().padding(.top, 7).padding(.bottom, -8).padding(.trailing, -7)
                }
                .frame(maxHeight: .infinity, alignment: .bottom)
            }
        } else if let o = e.objectif {
            VStack(alignment: .leading, spacing: 0) {
                tete("Signé en \(o.mois)", o.signe)
                Spacer(minLength: 8)
                Jauge(part: o.part, encre: encre, traits: 24).frame(height: 34)
                HStack(spacing: 4) {
                    Text(o.part > 1 ? "Objectif dépassé" : o.part == 1 ? "Objectif atteint" : pourcent(o.part)).foregroundStyle(o.part >= 1 ? encre.fait : encre.texte)
                    Spacer(minLength: 0)
                    if o.part < 1 { Text("sur \(m.colle(o.cible))").foregroundStyle(encre.doux) }
                }
                .font(.system(size: 12, weight: .medium)).lineLimit(1).minimumScaleFactor(0.8).padding(.top, 8)
            }
        } else if let a = e.argent {
            VStack(alignment: .leading, spacing: 0) {
                tete("À encaisser", a.valeur)
                Spacer(minLength: 0)
                Text(a.ligne).ligne().foregroundStyle(encre.texte)
                if a.ton == "retard" { Text(a.detail).detail().foregroundStyle(encre.retard).padding(.top, 1) }
            }
        } else {
            // Un membre ne voit pas l'argent : le même widget lui montre les collabs en cours.
            CollabsBarres(e: e, encre: encre, court: true)
        }
    }

    private func tete(_ nom: String, _ valeur: String) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(nom).detail().foregroundStyle(encre.doux)
            Text(montant: valeur, 30).foregroundStyle(encre.texte).minimumScaleFactor(0.6)
        }
        .lineLimit(1)
    }

    /// Jamais « 100 % » tant qu'il manque un euro, ni « 0 % » dès qu'il y en a un.
    private func pourcent(_ p: Double) -> String { "\(p > 0 ? min(99, max(1, Int((p * 100).rounded()))) : 0)\u{00A0}%" }

    private struct Ligne { var nom: String, valeur: String, retard = false }
    private var blocs: [Ligne] {
        let m = e.mots
        if e.createur {
            // Quand ce qui arrive est déjà en grand, la case dit quand (à défaut, ce que le mois a rapporté).
            let seconde = e.argent?.duMois != false ? Ligne(nom: m.t("À venir", "Upcoming"), valeur: m.colle(e.argent?.suite ?? "—"))
                : e.argent?.echeance.map { Ligne(nom: m.t("Échéance", "Due"), valeur: m.jour($0, maintenant)) } ?? Ligne(nom: m.t("Gagné ce mois", "Earned this month"), valeur: m.colle("0 €"))
            return [seconde, Ligne(nom: m.t("Collabs en cours", "Active collabs"), valeur: "\(e.nbMissions)")]
        }
        guard let a = e.argent else { return [Ligne(nom: "Rendez-vous du jour", valeur: "\(e.aVenir(maintenant).filter { Mots.jours(de: maintenant, a: $0.date) <= 0 }.count)"), Ligne(nom: "Tâches du jour", valeur: "\(e.compteurs.taches)")] }
        return [Ligne(nom: "À encaisser", valeur: m.colle(a.valeur)), a.ton == "retard" ? Ligne(nom: "En retard", valeur: m.colle(a.detail.replacingOccurrences(of: " en retard", with: a.detail.hasPrefix("1 ") ? " facture" : " factures")), retard: true) : Ligne(nom: "Factures", valeur: a.ligne.components(separatedBy: " ").first.flatMap(Int.init).map(String.init) ?? "0")]
    }
}

/// La tirelire de la page Gains : une pièce y entre, le bas déjà dans la fente.
struct Tirelire: View {
    var body: some View {
        Image("tirelire").resizable().teintable().scaledToFit()
            .overlay {
                GeometryReader { g in
                    let l = g.size.width * 0.27
                    Image("piece").resizable().teintable().scaledToFit().frame(width: l)
                        .mask(alignment: .top) { Rectangle().frame(height: l * 0.78) }
                        .rotationEffect(.degrees(-19))
                        .position(x: g.size.width * 0.505, y: g.size.height * 0.075)
                }
            }
            .accessibilityHidden(true)
    }
}

extension Image {
    /// Écran d'accueil « Teinté » : une photo reste une photo, en gris, au lieu d'une tache unie.
    @ViewBuilder func teintable() -> some View {
        if #available(iOS 18.0, macOS 15.0, *) { widgetAccentedRenderingMode(.desaturated) } else { self }
    }
}

// ─── Collabs ────────────────────────────────────────────────────────────────

/// L'agence : une barre par grande étape, la plus chargée en couleur.
struct CollabsBarres: View {
    let e: Etat, encre: Encre
    var court = false

    var body: some View {
        let etapes = e.etapes ?? [0, 0, 0, 0, 0], total = etapes.reduce(0, +), haut = max(1, etapes.max() ?? 1)
        let pic = etapes.firstIndex(of: haut)
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 7) {
                Text(total == 0 ? "Aucune collab en cours" : court ? "Collabs" : "Collabs en cours").ligne().foregroundStyle(encre.texte).lineLimit(1).minimumScaleFactor(0.8)
                if total > 0 { Rond(n: total, encre: encre) }
            }
            Spacer(minLength: 8)
            HStack(alignment: .bottom, spacing: 4) {
                ForEach(Array(zip(["Contrat", "Brief", "Contenu", "Publication", "Facture"], etapes).enumerated()), id: \.offset) { i, x in
                    let vif = i == pic && total > 0
                    VStack(spacing: 4) {
                        Text("\(x.1)").font(.system(size: 12, weight: .medium)).monospacedDigit().foregroundStyle(vif ? encre.accent : x.1 > 0 ? encre.texte : encre.doux)
                        Pile(n: x.1, sur: haut, vif: vif, encre: encre).padding(.horizontal, court ? 0 : 4)
                        if !court { Text(x.0).detail().foregroundStyle(encre.doux).fixedSize() }
                    }
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }
}

/// Une colonne de traits couchés : un par collab, jusqu'à la plus haute.
struct Pile: View {
    let n: Int, sur: Int, vif: Bool, encre: Encre
    var body: some View {
        let cases = 7, pleins = n == 0 ? 0 : sur <= cases ? n : max(1, Int((Double(n) / Double(sur) * Double(cases)).rounded()))
        GeometryReader { g in
            let haut = (g.size.height - CGFloat(cases - 1) * 2.5) / CGFloat(cases)
            VStack(spacing: 2.5) {
                ForEach((0..<cases).reversed(), id: \.self) { i in
                    RoundedRectangle(cornerRadius: min(3, haut / 2)).fill(i >= pleins ? encre.eteint : vif ? encre.accent : encre.texte.opacity(encre.uni || encre.accent == .white ? 0.62 : 0.42)).frame(height: haut)
                }
            }
            .widgetAccentable(vif)
        }
        .accessibilityHidden(true)
    }
}

/// Un créateur : ses collabs, et les cinq étapes de chacune.
struct CollabsCreateur: View {
    let e: Etat, maintenant: Date, encre: Encre

    var body: some View {
        let m = e.mots, vues = Array(e.missions.prefix(3))
        VStack(alignment: .leading, spacing: 0) {
            if vues.isEmpty {
                Text(m.t("Aucune collab en cours", "No collab in progress")).chiffre(22).foregroundStyle(encre.texte)
                Text(m.t("Ton agence s'en occupe.", "Your agency is on it.")).detail().foregroundStyle(encre.doux).padding(.top, 2)
                Spacer(minLength: 0)
                chemin(0)
            } else if vues.count == 1, let x = vues.first, let u = lien(x.url) {
                // Le titre de la carte seulement s'il reste de la place : le nom de la collab passe avant.
                Link(destination: u) {
                    ViewThatFits(in: .vertical) {
                        seule(x, titre: true)
                        seule(x, titre: false)
                    }
                }
            } else {
                if vues.count < 3 {
                    titre
                    Spacer(minLength: 0)
                }
                ForEach(Array(vues.enumerated()), id: \.element.id) { i, x in
                    if i > 0 { Spacer(minLength: 0) }
                    if let u = lien(x.url) { Link(destination: u) { ligne(x) } }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private var titre: some View {
        HStack(spacing: 7) { Text(e.mots.t("Collabs en cours", "Active collabs")).ligne().foregroundStyle(encre.texte); Rond(n: e.nbMissions, encre: encre) }
    }

    /// Une collab en grand : son nom entier (deux lignes au plus), puis le chemin et le nom des étapes.
    private func seule(_ x: Etat.Mission, titre avec: Bool) -> some View {
        let m = e.mots, jour = m.jour(x.jour, maintenant)
        return VStack(alignment: .leading, spacing: 0) {
            if avec {
                titre
                Spacer(minLength: 8)
            }
            HStack(spacing: 12) {
                tuile(x, 46)
                VStack(alignment: .leading, spacing: 1) {
                    Text(x.titre).chiffre(20).lineSpacing(-1).foregroundStyle(encre.texte).lineLimit(2)
                    Text([x.etat(m), e.anglais ? jour : m.bas(jour)].filter { !$0.isEmpty }.joined(separator: " · ").majuscule).font(.system(size: 13)).foregroundStyle(encre.doux).lineLimit(1)
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            Spacer(minLength: 8)
            chemin((x.etape ?? -1) + 1)
        }
        .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
    }

    /// L'étape en une icône, pleine quand c'est à lui d'agir.
    private func tuile(_ x: Etat.Mission, _ cote: CGFloat) -> some View {
        let sienne = x.sienne && !encre.uni
        return Image(systemName: [0: "arrow.up.circle", 1: "clock", 2: "paperplane"][x.etape ?? -1] ?? "signature")
            .font(.system(size: cote * 0.42, weight: .medium)).foregroundStyle(sienne ? encre.surAccent : encre.doux)
            .frame(width: cote, height: cote).background(RoundedRectangle(cornerRadius: cote * 0.3, style: .continuous).fill(sienne ? encre.accent : encre.creux))
            .accessibilityHidden(true)
    }

    /// Les cinq étapes et leur nom, allumées jusqu'à la `n`-ième.
    private func chemin(_ n: Int) -> some View {
        let m = e.mots
        return HStack(spacing: 6) {
            ForEach(Array(["Brief", m.t("Contenu", "Content"), m.t("Validé", "Approved"), m.t("Publié", "Posted"), m.t("Payé", "Paid")].enumerated()), id: \.offset) { i, x in
                VStack(alignment: .leading, spacing: 7) {
                    Capsule().fill(i < n ? encre.accent : encre.eteint).frame(height: 6).widgetAccentable(i < n)
                    Text(x).detail().foregroundStyle(i < n ? encre.texte : encre.doux).lineLimit(1).minimumScaleFactor(0.85)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }

    private func ligne(_ x: Etat.Mission) -> some View {
        let n = max(0, (x.etape ?? -1) + 1)
        return HStack(spacing: 11) {
            tuile(x, 36)
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(x.titre).ligne().foregroundStyle(encre.texte).layoutPriority(1)
                    Text(x.etat(e.mots)).detail().foregroundStyle(encre.doux)
                    Spacer(minLength: 0)
                    Text(e.mots.jour(x.jour, maintenant)).font(.system(size: 12, weight: .medium)).foregroundStyle(encre.texte).fixedSize()
                }
                .lineLimit(1)
                HStack(spacing: 4) {
                    ForEach(0..<5, id: \.self) { i in Capsule().fill(i < n ? encre.accent : encre.eteint).frame(height: 5).widgetAccentable(i < n) }
                }
                .accessibilityLabel(e.mots.t("Étape \(n) sur 5", "Step \(n) of 5"))
            }
        }
        .contentShape(Rectangle())
    }
}

// ─── Mails envoyés ──────────────────────────────────────────────────────────

/// Les mails d'un mois, ceux de la semaine en vif : un trait chacun, ou un trait pour plusieurs quand la place manque.
struct EnvoyesVue: View {
    let e: Etat, encre: Encre

    var body: some View {
        let m = e.mots, x = e.envoyes ?? .init(mois: 0, semaine: 0), colonnes = 22, rangs = 3
        let place = colonnes * rangs, n = min(place, x.mois)
        let vifs = x.mois <= place ? min(x.semaine, x.mois) : x.semaine > 0 ? max(1, Int((Double(x.semaine) / Double(x.mois) * Double(place)).rounded())) : 0
        VStack(alignment: .leading, spacing: 0) {
            if x.mois > 0 {
                Text(e.createur ? m.t("Pour toi, en 30 jours", "For you, in 30 days") : "Envoyés en 30 jours").detail().foregroundStyle(encre.doux)
                HStack(alignment: .firstTextBaseline, spacing: 4) {
                    Text(montant: m.nombre(x.mois), 34).foregroundStyle(encre.texte).minimumScaleFactor(0.55).contentTransition(.numericText())
                    Text(m.t(x.mois > 1 ? "mails" : "mail", x.mois > 1 ? "emails" : "email")).font(.system(size: 15, weight: .medium)).foregroundStyle(encre.doux).fixedSize()
                }
            } else {
                // Rien à compter encore : ce que l'agence est en train de faire.
                Text(e.createur ? m.t("Ton agence écrit aux marques pour toi", "Your agency writes to brands for you") : "Aucun mail en 30 jours")
                    .font(.system(size: 16, weight: .medium)).kerning(-0.3).foregroundStyle(encre.texte).lineLimit(3)
            }
            Spacer(minLength: 6)
            ZStack {
                Traits(colonnes: colonnes, rangs: rangs, de: n, a: place).fill(encre.eteint)
                Traits(colonnes: colonnes, rangs: rangs, de: vifs, a: n).fill(encre.accent.opacity(encre.uni ? 0.5 : 0.36))
                Traits(colonnes: colonnes, rangs: rangs, de: 0, a: vifs)
                    .fill(LinearGradient(colors: encre.jauge, startPoint: .leading, endPoint: UnitPoint(x: min(1, max(0.15, Double(vifs) / Double(colonnes))), y: 0.5)))
                    .lueur(encre).widgetAccentable()
            }
            .frame(height: 44).accessibilityHidden(true)
            if x.mois > 0 {
                HStack(spacing: 5) {
                    Capsule().fill(encre.accent).frame(width: 3, height: 10).widgetAccentable()
                    Text(m.nombre(x.semaine) + m.t(" cette semaine", " this week")).font(.system(size: 12, weight: .medium)).foregroundStyle(encre.texte)
                }
                .padding(.top, 8)
            }
        }
        .lineLimit(1).minimumScaleFactor(0.8)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetURL(lien(e.createur ? "/?open=cs-tab&tab=accueil" : "/?open=mails"))
    }
}

// ─── Ma semaine ─────────────────────────────────────────────────────────────

extension Etat {
    /// Sept jours à partir d'aujourd'hui, et ce qui tombe chaque jour.
    func sept(_ maintenant: Date) -> [(Date, [String])] {
        let cal = Calendar.current, debut = cal.startOfDay(for: maintenant)
        let par = Dictionary((semaine ?? []).map { ($0.jour, $0.genres) }, uniquingKeysWith: { a, _ in a })
        return (0..<7).compactMap { cal.date(byAdding: .day, value: $0, to: debut) }.map { ($0, par[Mots.iso($0)] ?? []) }
    }

    /// « 3 rendez-vous, 1 publication » : le plus important en noir, la suite en gris.
    func resume(_ genres: [String], _ encre: Encre, sinon: String) -> Text {
        let m = mots
        func n(_ g: String, _ un: String, _ des: String) -> (Int, String) { let k = genres.filter { $0 == g }.count; return (k, m.n(k, un, des)) }
        let p = n("publication", m.t("publication", "post"), m.t("publications", "posts")), t = n("tache", m.t("tâche", "task"), m.t("tâches", "tasks")), c = n("rendu", m.t("contenu à rendre", "to send"), m.t("contenus à rendre", "to send"))
        let k = genres.count - p.0 - t.0 - c.0, r = (k, m.n(k, m.t("rendez-vous", "appointment"), m.t("rendez-vous", "appointments")))
        let mots = (createur ? [c, p, r, t] : [r, p, t]).filter { $0.0 > 0 }.map(\.1).prefix(3)
        guard let premier = mots.first else { return Text(sinon).foregroundStyle(encre.texte) }
        let suite = mots.dropFirst().joined(separator: ", ")
        return Text(premier).foregroundStyle(encre.texte) + Text(suite.isEmpty ? "" : "  \(suite)").foregroundStyle(encre.doux)
    }
}

/// La bande des sept jours : un trait debout par chose prévue, de la couleur de son type dans le
/// Planning, et les places libres en clair. D'un coup d'œil, les jours chargés et les jours légers.
struct Bande: View {
    let e: Etat, maintenant: Date, encre: Encre
    var serree = false

    var body: some View {
        let m = e.mots, jours = e.sept(maintenant), places = serree ? 3 : min(7, max(5, jours.map(\.1.count).max() ?? 0))
        HStack(spacing: 0) {
            ForEach(Array(jours.enumerated()), id: \.offset) { i, j in
                VStack(spacing: 4) {
                    Text(m.lettre(j.0)).detail().foregroundStyle(i == 0 ? encre.accent : encre.doux)
                    Text(m.quantieme(j.0)).font(.system(size: serree ? 14 : 16, weight: .medium)).monospacedDigit()
                        .foregroundStyle(i == 0 && !encre.uni ? encre.surAccent : encre.texte)
                        .frame(width: serree ? 25 : 30, height: serree ? 25 : 30)
                        .background { if i == 0 { Circle().fill(encre.uni ? encre.creux : encre.accent) } }
                    HStack(spacing: places > 5 ? 2 : 2.8) {
                        ForEach(0..<places, id: \.self) { k in
                            Capsule().fill(k < j.1.count ? encre.genre(j.1[k]) : encre.eteint).frame(width: places > 5 ? 3 : 3.6).widgetAccentable(k < j.1.count)
                        }
                    }
                    .frame(minHeight: 16, maxHeight: 44).padding(.top, 3)
                }
                .frame(maxWidth: .infinity)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(m.nomJour(j.0)) \(m.quantieme(j.0)) : \(j.1.count)")
            }
        }
    }
}

struct SemaineVue: View {
    let e: Etat, maintenant: Date, encre: Encre

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            e.resume(e.sept(maintenant).flatMap(\.1), encre, sinon: e.mots.t("Rien de prévu cette semaine", "Nothing planned this week"))
                .font(.system(size: 14, weight: .medium)).kerning(-0.15).lineLimit(1).minimumScaleFactor(0.85)
            Bande(e: e, maintenant: maintenant, encre: encre)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetURL(lien(e.createur ? "/?open=cs-tab&tab=planning" : "/?open=view&view=planning"))
    }
}

// ─── À traiter ──────────────────────────────────────────────────────────────

/// Une chose qui attend, et la page qui la règle.
struct Attente: Identifiable {
    var icone: String
    var nom: String
    var n: Int
    var url: String
    var id: String { nom }
}

extension Etat {
    /// La plus pressée d'abord. Un chiffre inconnu (lecture ratée, réservé aux fondateurs) ne se dit pas.
    func attentes(_ faites: Set<String>, _ maintenant: Date) -> [Attente] {
        let m = mots, n = aFaire(faites, maintenant)
        func a(_ icone: String, _ nom: String, _ n: Int?, _ url: String) -> Attente? { n.map { Attente(icone: icone, nom: nom, n: $0, url: url) } }
        return (createur ? [
            a("paperplane", m.t("À publier", "To post"), compteurs.publier, "/?open=cs-tab&tab=missions"),
            a("arrow.up.circle", m.t("À rendre", "To send"), compteurs.envoyer, "/?open=cs-tab&tab=missions"),
            a("checkmark.circle", m.t("Tâches", "Tasks"), n, "/?open=cs-tab&tab=todo"),
        ] : [
            a("hand.raised", "Accords", compteurs.accords, "/?open=view&view=agent"),
            a("play.rectangle", "À valider", compteurs.valider, "/?open=view&view=briefs"),
            a("envelope", "Mails", compteurs.mails, "/?open=mails"),
            a("checkmark.circle", "Tâches", n, "/?open=view&view=todo"),
        ]).compactMap(\.self)
    }
}

/// Une case : l'icône, le nombre, son nom. Une seule est pleine : par où commencer.
struct CaseAttente: View {
    let a: Attente, premiere: Bool, petite: Bool, encre: Encre

    var body: some View {
        let pleine = premiere && !encre.uni
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 0) {
                Image(systemName: a.n == 0 ? "checkmark" : a.icone).font(.system(size: petite ? 14 : 16, weight: .medium))
                    .foregroundStyle(pleine ? encre.surAccent : a.n == 0 ? encre.doux : encre.accent).frame(height: 18).widgetAccentable()
                if petite {
                    Spacer(minLength: 0)
                    nombre(21, pleine)
                }
            }
            Spacer(minLength: 0)
            if !petite { nombre(28, pleine) }
            Text(a.nom).detail().kerning(-0.2).foregroundStyle(pleine ? encre.surAccent : encre.doux).lineLimit(1).minimumScaleFactor(0.85)
        }
        .padding(.vertical, petite ? 9 : 11).padding(.horizontal, petite ? 8 : 10)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: petite ? 15 : 18, style: .continuous).fill(pleine ? AnyShapeStyle(encre.accent) : AnyShapeStyle(encre.creux)))
        .accessibilityElement(children: .ignore).accessibilityLabel("\(a.nom) : \(a.n)")
    }

    private func nombre(_ t: CGFloat, _ pleine: Bool) -> some View {
        Text("\(a.n)").chiffre(t).monospacedDigit().foregroundStyle(pleine ? encre.surAccent : a.n == 0 ? encre.doux : encre.texte)
            .lineLimit(1).minimumScaleFactor(0.6).contentTransition(.numericText())
    }
}

struct TraiterVue: View {
    let e: Etat, faites: Set<String>, maintenant: Date, encre: Encre, petit: Bool

    var body: some View {
        let tout = e.attentes(faites, maintenant), premiere = tout.first { $0.n > 0 }?.id, total = tout.reduce(0) { $0 + $1.n }, m = e.mots
        // Deux rangs de deux ; à trois, la grande case est pour ce qui attend vraiment, jamais pour un zéro.
        let impair = petit ? tout.count % 2 : 0
        let l = impair == 1 ? tout.filter { $0.id == premiere } + tout.filter { $0.id != premiere } : tout
        if petit {
            VStack(spacing: 6) {
                if impair == 1, let a = l.first { case_(a, premiere) }
                ForEach(Array(stride(from: impair, to: l.count, by: 2)), id: \.self) { i in
                    HStack(spacing: 6) { ForEach(l[i..<min(i + 2, l.count)]) { case_($0, premiere) } }
                }
            }
            .widgetURL(lien(e.createur ? "/?open=cs-tab&tab=accueil" : "/?open=view&view=aujourdhui"))
        } else {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 7) {
                    Text(total == 0 ? m.t("Tout est fait", "All done") : m.t("À traiter", "To handle")).ligne().foregroundStyle(encre.texte)
                    if total > 0 { Rond(n: total, encre: encre) }
                }
                .frame(height: 21)
                HStack(spacing: 7) {
                    ForEach(l) { a in if let u = lien(a.url) { Link(destination: u) { case_(a, premiere) } } }
                }
            }
        }
    }

    private func case_(_ a: Attente, _ premiere: String?) -> some View { CaseAttente(a: a, premiere: a.id == premiere, petite: petit, encre: encre) }
}

// ─── Ma journée ─────────────────────────────────────────────────────────────

/// Une ligne de la journée : un rendez-vous, une publication ou une tâche à cocher.
enum Moment: Identifiable {
    case rdv(Etat.RendezVous), mission(Etat.Mission), tache(Etat.Tache)
    var id: String {
        switch self {
        case .rdv(let r): "r\(r.id)"
        case .mission(let x): "m\(x.id)"
        case .tache(let t): "t\(t.id)"
        }
    }
}

extension Etat {
    /// Ce qui vient d'abord : par jour, puis les rendez-vous, les publications et les tâches. Une tâche
    /// en retard compte pour aujourd'hui, une tâche sans date passe après la semaine.
    func moments(_ maintenant: Date) -> [Moment] {
        func jour(_ iso: String?) -> Int { Mots.date(iso).map { max(0, Mots.jours(de: maintenant, a: $0)) } ?? 7 }
        let tout = aVenir(maintenant).map { (max(0, Mots.jours(de: maintenant, a: $0.date)), Moment.rdv($0)) }
            + missions.map { (jour($0.jour), Moment.mission($0)) } + taches.map { (jour($0.jour), Moment.tache($0)) }
        return tout.enumerated().sorted { ($0.element.0, $0.offset) < ($1.element.0, $1.offset) }.map(\.element.1)
    }
}

extension Etat {
    /// Ce qui attend aujourd'hui : les rendez-vous (à défaut, les collabs d'un créateur), puis les tâches.
    /// `court` : « RDV », pour tenir sur une ligne de l'écran verrouillé.
    func bilan(_ faites: Set<String>, _ maintenant: Date, court: Bool = false) -> [(Int, String)] {
        let m = mots, rdv = aVenir(maintenant).filter { Mots.jours(de: maintenant, a: $0.date) <= 0 }.count, taches = aFaire(faites, maintenant)
        return [
            createur && rdv == 0 ? (nbMissions, m.t(nbMissions > 1 ? "collabs" : "collab", nbMissions == 1 ? "collab" : "collabs")) : (rdv, court ? m.t("RDV", rdv > 1 ? "appts" : "appt") : m.t("rendez-vous", rdv > 1 ? "appointments" : "appointment")),
            (taches, m.t(taches > 1 ? "tâches" : "tâche", taches > 1 ? "tasks" : "task")),
        ].filter { $0.0 > 0 }
    }
}

struct MomentVue: View {
    let x: Moment, e: Etat, faites: Set<String>, maintenant: Date, encre: Encre
    /// Le tout prochain porte le temps qu'il reste.
    var premier = false
    /// Hauteur permise au titre.
    var lignes = 3

    var body: some View {
        let m = e.mots
        switch x {
        case .rdv(let r):
            let n = Mots.jours(de: maintenant, a: r.date), min = Int((r.date.timeIntervalSince(maintenant) / 60).rounded(.up))
            let quand = [n > 0 ? m.jour(Mots.iso(r.date), maintenant) : "", r.journee ? (n > 0 ? "" : m.t("Toute la journée", "All day")) : m.heure(r.date)].filter { !$0.isEmpty }.joined(separator: " ")
            ligne(encre.genre(r.genre), r.titre, [quand, r.detail].filter { !$0.isEmpty }.joined(separator: " · "), r.url,
                  premier && n <= 0 && !r.journee ? (min <= 0 ? m.t("Maintenant", "Now") : min <= 60 ? "\(min)\u{00A0}min" : nil) : nil)
        case .mission(let p):
            ligne(encre.genre(p.etape == 0 ? "rendu" : "publication"), p.titre, [m.jour(p.jour, maintenant), p.etat(m)].filter { !$0.isEmpty }.joined(separator: " · "), p.url, nil)
        case .tache(let t):
            let faite = faites.contains(t.id), tard = Mots.date(t.jour).map { Mots.jours(de: maintenant, a: $0) > 0 } ?? false
            HStack(alignment: .top, spacing: 9) {
                Toggle(isOn: faite, intent: CocherTache(id: t.id)) { EmptyView() }
                    .toggleStyle(Coche(encre: encre)).padding(-6).accessibilityLabel(t.texte)
                textes(t.texte, tard ? Text(m.jour(t.jour, maintenant)).foregroundStyle(encre.doux) : nil, faite: faite).padding(.top, 1.5)
                Spacer(minLength: 0)
            }
        }
    }

    @ViewBuilder private func ligne(_ couleur: Color, _ titre: String, _ detail: String, _ url: String, _ reste: String?) -> some View {
        // Le titre passe avant tout : s'il est long, le temps qui reste descend devant l'heure.
        let vue = ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) {
                textes(titre, Text(detail).foregroundStyle(encre.doux))
                Spacer(minLength: 0)
                if let reste {
                    Text(reste).font(.system(size: 12, weight: .semibold)).monospacedDigit().foregroundStyle(encre.uni ? encre.texte : encre.surAccent)
                        .padding(.horizontal, 8).frame(height: 22).background(Capsule().fill(encre.uni ? encre.creux : encre.accent)).fixedSize()
                }
            }
            textes(titre, Text(reste ?? "").fontWeight(.semibold).foregroundStyle(encre.accent) + Text((reste == nil ? "" : " · ") + detail).foregroundStyle(encre.doux))
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.leading, 29)
        .overlay(alignment: .leading) { Capsule().fill(couleur).frame(width: 4).padding(.leading, 8).padding(.vertical, 1) }
        .contentShape(Rectangle())
        if let u = lien(url) { Link(destination: u) { vue } } else { vue }
    }

    /// Le titre en entier, et le détail dessous.
    private func textes(_ titre: String, _ detail: Text?, faite: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(titre).ligne().strikethrough(faite).foregroundStyle(faite ? encre.doux : encre.texte).lineLimit(lignes)
            if let detail { detail.font(.system(size: 12)).lineLimit(1) }
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}

struct JourneeVue: View {
    let e: Etat, faites: Set<String>, maintenant: Date, grand: Bool, compte: Bool, encre: Encre

    var body: some View {
        let l = e.moments(maintenant)
        Group {
            if grand {
                VStack(alignment: .leading, spacing: 13) {
                    if e.semaine != nil {
                        Bande(e: e, maintenant: maintenant, encre: encre).frame(height: 76)
                        Rectangle().fill(encre.eteint).frame(height: 1)
                    }
                    liste(l, [8, 7, 6, 5, 4, 3], 8)
                }
            } else {
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(e.mots.nomJour(maintenant)).ligne().foregroundStyle(encre.accent).widgetAccentable()
                        Text(e.mots.quantieme(maintenant)).chiffre(48).foregroundStyle(encre.texte)
                        Spacer(minLength: 0)
                        if !l.isEmpty { comptes }
                    }
                    .frame(width: 86, alignment: .leading)
                    liste(l, [4, 3, 2], 6)
                }
            }
        }
        .widgetURL(lien(e.createur ? "/?open=cs-tab&tab=planning" : "/?open=view&view=planning"))
    }

    /// Autant de lignes que la place le permet : mieux vaut une ligne de moins qu'un titre coupé. Le
    /// dernier essai coupe quand même les titres de plus de deux lignes, plutôt que de laisser un trou.
    private func liste(_ l: [Moment], _ combien: [Int], _ air: CGFloat) -> some View {
        ViewThatFits(in: .vertical) {
            ForEach(Array((combien + combien.suffix(1)).enumerated()), id: \.offset) { essai, n in
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(l.prefix(n).enumerated()), id: \.element.id) { i, x in
                        if i > 0 { Spacer(minLength: air).frame(maxHeight: air + 5) }
                        MomentVue(x: x, e: e, faites: faites, maintenant: maintenant, encre: encre, premier: i == 0 && compte, lignes: essai == combien.count ? 2 : 3)
                    }
                    if l.isEmpty {
                        Text(e.mots.t("Rien de prévu", "Nothing planned")).chiffre(20).foregroundStyle(encre.texte)
                        Text(e.mots.t("Profite de ta journée.", "Enjoy your day.")).detail().foregroundStyle(encre.doux)
                        // La semaine, vide elle aussi : on voit qu'il n'y a rien, pas que le widget est en panne.
                        if !grand && e.semaine != nil { Spacer(minLength: 0); Bande(e: e, maintenant: maintenant, encre: encre, serree: true).frame(height: 68) }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    /// Ce qui attend, en deux lignes : le nombre en noir, le nom en gris.
    private var comptes: some View {
        VStack(alignment: .leading, spacing: 1) {
            ForEach(e.bilan(faites, maintenant), id: \.1) { x in
                HStack(spacing: 3) { Text("\(x.0)").foregroundStyle(encre.texte); Text(x.1).foregroundStyle(encre.doux) }.font(.system(size: 12, weight: .medium)).lineLimit(1).minimumScaleFactor(0.85)
            }
        }
    }
}

// ─── Raccourcis ─────────────────────────────────────────────────────────────

struct RaccourcisVue: View {
    let e: Etat, encre: Encre

    private struct Geste: Identifiable { var id: String, icone: String, nom: String, page: String, creer = true }
    private var gestes: [Geste] {
        let m = e.mots
        return e.createur ? [
            Geste(id: "createur/nouvelles:donner", icone: "bubble.left", nom: m.t("Nouvelles", "Update"), page: "/?open=cs-tab&tab=accueil"),
            Geste(id: "createur/event:new", icone: "calendar", nom: m.t("Rendez-vous", "Appointment"), page: "/?open=cs-tab&tab=planning"),
            Geste(id: "gains", icone: "eurosign.circle", nom: m.t("Mes gains", "Earnings"), page: "/?open=cs-tab&tab=gains", creer: false),
            Geste(id: "mediakit", icone: "photo", nom: "Media kit", page: "/?open=cs-tab&tab=mediakit", creer: false),
        ] : [
            Geste(id: "agence/todo:new", icone: "checkmark.circle", nom: "Tâche", page: "/?open=view&view=todo"),
            Geste(id: "agence/event:new", icone: "calendar", nom: "Rendez-vous", page: "/?open=view&view=planning"),
            Geste(id: "agence/mail:new", icone: "envelope", nom: "Mail", page: "/?open=mails"),
            Geste(id: "contacts", icone: "person.crop.circle", nom: "Contacts", page: "/?open=view&view=contacts", creer: false),
        ]
    }

    var body: some View {
        let l = gestes
        VStack(spacing: 7) {
            ForEach([0, 2], id: \.self) { i in
                HStack(spacing: 7) { ForEach(l[i..<i + 2]) { tuile($0, pleine: $0.id == l[0].id && !encre.uni) } }
            }
        }
    }

    /// Une case : son icône, son nom, et ce qui se passe au toucher (« + » crée, la flèche ouvre une page).
    @ViewBuilder private func tuile(_ g: Geste, pleine: Bool) -> some View {
        if let u = lien(g.page, geste: g.creer ? g.id : nil) {
            Link(destination: u) {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .top, spacing: 0) {
                        Image(systemName: g.icone).font(.system(size: 18, weight: .medium)).foregroundStyle(pleine ? encre.surAccent : encre.accent).frame(height: 20).widgetAccentable()
                        Spacer(minLength: 0)
                        Image(systemName: g.creer ? "plus" : "chevron.right").font(.system(size: g.creer ? 13 : 11, weight: .semibold)).foregroundStyle(pleine ? encre.surAccent : encre.doux).frame(height: 14)
                    }
                    Spacer(minLength: 0)
                    Text(g.nom).ligne().foregroundStyle(pleine ? encre.surAccent : encre.texte).lineLimit(1)
                }
                .padding(.vertical, 10).padding(.horizontal, 12)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 17, style: .continuous).fill(pleine ? AnyShapeStyle(encre.accent) : AnyShapeStyle(encre.creux)))
            }
        }
    }
}
