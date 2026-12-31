// Le moteur PDF d'Alfred (demande de Marc, 31 décembre 2026) : lire, modifier et assembler un PDF avec
// PDFKit, déjà dans macOS. Reçoit un JSON sur l'entrée standard, répond un JSON. Appelé par pdf.mjs, qui
// vérifie les chemins ; l'original n'est jamais réécrit (la sortie est toujours un autre fichier).
//
// Un texte remplacé, effacé ou masqué disparaît VRAIMENT : la page est redessinée en image nette (300 points
// par pouce) sans lui. Un rectangle posé par dessus laisserait l'ancien prix lisible par copier coller. Le reste
// du texte de la page est remis en calque invisible, pour qu'elle se lise et se cherche comme avant.
import AppKit
import CoreText
import PDFKit

struct Refus: Error { let texte: String }
typealias J = [String: Any]

func nombre(_ v: Any?) -> CGFloat? { (v as? NSNumber).map { CGFloat($0.doubleValue) } }
func entier(_ v: Any?) -> Int? { (v as? NSNumber)?.intValue }
func texte(_ v: Any?) -> String { (v as? String) ?? (v as? NSNumber)?.stringValue ?? "" }

func ouvrir(_ chemin: String) throws -> PDFDocument {
  guard let d = PDFDocument(url: URL(fileURLWithPath: chemin)) else { throw Refus(texte: "PDF illisible ou abîmé") }
  if d.isLocked { throw Refus(texte: "PDF fermé par un mot de passe : demande une version sans mot de passe") }
  if d.pageCount == 0 { throw Refus(texte: "PDF vide") }
  return d
}

/// « 1-3,5 » → [0, 1, 2, 4] ; l'ordre demandé est gardé.
func pages(_ v: Any?, _ total: Int) throws -> [Int] {
  var out: [Int] = []
  for part in texte(v).split(separator: ",") {
    let b = part.split(separator: "-").map { Int($0.trimmingCharacters(in: .whitespaces)) }
    guard (1...2).contains(b.count), let a = b[0], let z = b.last!, a >= 1, z >= a, z <= total else {
      throw Refus(texte: "pages « \(texte(v)) » : le document a \(total) page(s), écris « 1-3,5 »")
    }
    out += (a - 1)...(z - 1)
  }
  if out.isEmpty { throw Refus(texte: "pages manquantes, écris « 1-3,5 »") }
  return out
}

// ── Les mots d'une page ─────────────────────────────────────────────────────

let boite = PDFDisplayBox.cropBox
func taille(_ p: PDFPage) -> CGSize {
  let b = p.bounds(for: boite)
  return p.rotation % 180 == 0 ? b.size : CGSize(width: b.height, height: b.width)
}
/// D'une zone de la page à la page telle qu'on la voit (rotation et marges comprises), depuis le bas à gauche.
func vue(_ p: PDFPage, _ r: CGRect) -> CGRect { r.applying(p.transform(for: boite)) }
func place(_ p: PDFPage, _ r: NSRange) -> CGRect? {
  guard r.length > 0, let b = p.selection(for: r)?.bounds(for: p), b.width > 0, b.height > 0 else { return nil }
  return vue(p, b)
}
func memeLigne(_ a: CGRect, _ b: CGRect) -> Bool { abs(a.midY - b.midY) < min(a.height, b.height) * 0.4 }

struct Mot { var plage: NSRange; var zone: CGRect }
/// La page en mots placés, et son texte comme on le lit. PDFKit coupe parfois un mot en deux (« janvi », « er ») :
/// deux morceaux qui se touchent sont recollés. `origine` : de chaque lettre du texte à celle de PDFKit.
final class Lecture {
  let page: PDFPage
  let brut: NSString
  var mots: [Mot] = []
  var texte = ""
  var origine: [Int] = []
  init(_ p: PDFPage) {
    page = p
    brut = (p.string ?? "") as NSString
    let blancs = CharacterSet.whitespacesAndNewlines
    func blanc(_ i: Int) -> Bool { Unicode.Scalar(brut.character(at: i)).map { blancs.contains($0) } ?? false }
    var i = 0
    while i < brut.length {
      if blanc(i) { i += 1; continue }
      var j = i
      while j < brut.length, !blanc(j) { j += 1 }
      let r = NSRange(location: i, length: j - i)
      if let z = place(p, r) {
        let avant = mots.last
        let colle = avant.map { NSMaxRange($0.plage) + 1 == i && [10, 13].contains(brut.character(at: i - 1)) && memeLigne($0.zone, z) && abs(z.minX - $0.zone.maxX) < z.height * 0.1 } ?? false
        if !colle, let a = avant { ajouter(memeLigne(a.zone, z) && z.minX > a.zone.minX ? (z.minX - a.zone.maxX > z.height * 1.5 ? "   " : " ") : "\n", NSMaxRange(a.plage)) }
        for k in i..<j { ajouter(brut.substring(with: NSRange(location: k, length: 1)), k) }
        if colle { mots[mots.count - 1].plage.length = j - mots[mots.count - 1].plage.location; mots[mots.count - 1].zone = mots[mots.count - 1].zone.union(z) } else { mots.append(Mot(plage: r, zone: z)) }
      }
      i = j
    }
    texte = tampon as String
  }
  private let tampon = NSMutableString()
  private func ajouter(_ s: String, _ i: Int) { tampon.append(s); for _ in 0..<(s as NSString).length { origine.append(i) } }
  func vraie(_ r: NSRange) -> NSRange { let a = origine[r.location]; return NSRange(location: a, length: origine[NSMaxRange(r) - 1] - a + 1) }
}

// ── Chercher ────────────────────────────────────────────────────────────────

/// Le texte demandé, tolérant sur ce qui ne se voit pas : espaces insécables, apostrophes, tirets, accents en
/// deux morceaux. Jamais au milieu d'un mot ou d'un nombre (« 450 € » n'est pas dans « 1 450 € »).
func motif(_ s: String) throws -> NSRegularExpression {
  let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
  guard !t.isEmpty else { throw Refus(texte: "texte à chercher vide") }
  var r = "", blanc = false
  for c in t {
    if c.isWhitespace { if !blanc { r += "\\s+" }; blanc = true; continue }
    blanc = false
    if "'’‘".contains(c) { r += "['’‘]" } else if "-‐‑–—".contains(c) { r += "[-‐‑–—]" } else {
      let nfc = String(c).precomposedStringWithCanonicalMapping, nfd = String(c).decomposedStringWithCanonicalMapping
      r += nfc.unicodeScalars.count == nfd.unicodeScalars.count ? NSRegularExpression.escapedPattern(for: String(c)) : "(?:\(nfc)|\(nfd))"
    }
  }
  if t.first!.isNumber { r = "(?<![\\p{L}\\p{N}])(?<!\\p{N}[\\s.,])" + r } else if t.first!.isLetter { r = "(?<![\\p{L}\\p{N}])" + r }
  if t.last!.isNumber { r += "(?![\\p{L}\\p{N}])(?![\\s.,]\\p{N})" } else if t.last!.isLetter { r += "(?![\\p{L}\\p{N}])" }
  return try NSRegularExpression(pattern: r)
}

struct Trouve { let page: Int; let plage: NSRange; let autour: String }
final class Livre {
  let d: PDFDocument
  private var lues: [Int: Lecture] = [:]
  init(_ d: PDFDocument) { self.d = d }
  func lire(_ i: Int) -> Lecture { if let l = lues[i] { return l }; let l = Lecture(d.page(at: i)!); lues[i] = l; return l }

  func chercher(_ s: String, _ page: Int?) throws -> [Trouve] {
    let m = try motif(s)
    return (0..<d.pageCount).filter { page == nil || page == $0 }.flatMap { i -> [Trouve] in
      let l = lire(i), n = l.texte as NSString
      return m.matches(in: l.texte, range: NSRange(location: 0, length: n.length)).map {
        let a = max(0, $0.range.location - 35), z = min(n.length, NSMaxRange($0.range) + 35)
        return Trouve(page: i, plage: l.vraie($0.range), autour: n.substring(with: NSRange(location: a, length: z - a)).replacingOccurrences(of: "\n", with: " "))
      }
    }
  }
  /// Les occurrences visées par une étape : une seule, ou toutes si c'est dit.
  func viser(_ s: String, _ e: J) throws -> [Trouve] {
    if let p = entier(e["page"]), p < 1 || p > d.pageCount { throw Refus(texte: "page \(p) : le document a \(d.pageCount) page(s)") }
    let v = try chercher(s, entier(e["page"]).map { $0 - 1 })
    if v.isEmpty {
      let scan = (0..<d.pageCount).allSatisfy { lire($0).texte.count < 10 }
      throw Refus(texte: "« \(s) » introuvable" + (scan ? " : c'est un scan, sans texte. Efface la zone (page, x, y, largeur, hauteur) puis écris dessus" : (0..<d.pageCount).contains { d.page(at: $0)!.rotation % 360 != 0 } ? " : une page est tournée, fais d'abord un PDF redressé (tourner)" : " : reprends les mots exacts donnés par voir"))
    }
    if let n = entier(e["numero"]) {
      guard n >= 1, n <= v.count else { throw Refus(texte: "« \(s) » : \(v.count) fois seulement") }
      return [v[n - 1]]
    }
    if v.count > 1, (e["tous"] as? Bool) != true {
      let l = v.prefix(12).enumerated().map { "\($0 + 1). p. \($1.page + 1) : … \($1.autour) …" }.joined(separator: "\n")
      throw Refus(texte: "« \(s) » est écrit \(v.count) fois : ajoute \"numero\" (lequel), \"page\", ou \"tous\": true\n\(l)")
    }
    return v
  }
}

// ── Redessiner une page ─────────────────────────────────────────────────────

struct Trait { let texte: String; let police: NSFont; let couleur: NSColor; var base: CGPoint; var large: CGFloat; var zone = CGRect.zero }
/// Un passage à remplacer : le nouveau texte prend sa place, et la suite de la ligne se décale.
struct Echange { let zone: CGRect; let plage: NSRange; let texte: String; let police: NSFont; let couleur: NSColor; let base: CGFloat; let droite: Bool?; let vieux: String }
/// Tout ce qui change sur une page, appliqué en une fois à la page d'origine.
struct Travail { var retraits: [(zone: CGRect, noir: Bool)] = []; var retires: [NSRange] = []; var echanges: [Echange] = []; var traits: [Trait] = []; var images: [(NSImage, CGRect)] = [] }

/// Une zone donnée en pour cent depuis le haut à gauche, comme on la lit à l'écran.
func zone(_ e: J, _ p: PDFPage) throws -> CGRect {
  guard let x = nombre(e["x"]), let y = nombre(e["y"]), let l = nombre(e["largeur"]), let h = nombre(e["hauteur"]), x >= 0, y >= 0, l > 0, h > 0, x + l <= 100.5, y + h <= 100.5 else {
    throw Refus(texte: "zone : page, x, y, largeur et hauteur en pour cent, depuis le haut à gauche")
  }
  let t = taille(p)
  return CGRect(x: x * t.width / 100, y: t.height * (1 - (y + h) / 100), width: l * t.width / 100, height: h * t.height / 100)
}

let ECHELLE: CGFloat = 300.0 / 72.0
func image(_ p: PDFPage) -> CGContext {
  let t = taille(p)
  // Une très grande page (affiche) reste sous 40 millions de points.
  let e = min(ECHELLE, sqrt(40_000_000 / max(1, t.width * t.height)))
  let c = CGContext(data: nil, width: Int(ceil(t.width * e)), height: Int(ceil(t.height * e)), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  // Sans le lissage de l'écran, qui engraisse les lettres : le nouveau texte a le même trait que l'ancien.
  c.setAllowsFontSmoothing(false)
  c.setShouldSmoothFonts(false)
  c.setFillColor(.white)
  c.fill(CGRect(x: 0, y: 0, width: c.width, height: c.height))
  c.scaleBy(x: CGFloat(c.width) / t.width, y: CGFloat(c.height) / t.height)
  p.draw(with: boite, to: c)
  return c
}

/// La couleur la plus fréquente juste autour d'une zone (le fond), et si ce fond est uni.
func fond(_ c: CGContext, _ r: CGRect, _ t: CGSize) -> (CGColor, Bool) {
  let e = CGFloat(c.width) / t.width, o = c.data!.assumingMemoryBound(to: UInt8.self)
  let x0 = max(0, Int(r.minX * e) - 3), x1 = min(c.width - 1, Int(r.maxX * e) + 3)
  let y0 = max(0, c.height - Int(r.maxY * e) - 3), y1 = min(c.height - 1, c.height - Int(r.minY * e) + 3)
  var vus: [UInt32: Int] = [:], n = 0
  func voir(_ x: Int, _ y: Int) {
    let i = y * c.bytesPerRow + x * 4
    vus[UInt32(o[i]) << 16 | UInt32(o[i + 1]) << 8 | UInt32(o[i + 2]), default: 0] += 1
    n += 1
  }
  guard x0 < x1, y0 < y1 else { return (.white, true) }
  for x in x0...x1 { voir(x, y0); voir(x, y1) }
  for y in y0...y1 { voir(x0, y); voir(x1, y) }
  let (k, q) = vus.max { $0.value < $1.value }!
  return (CGColor(srgbRed: CGFloat(k >> 16 & 255) / 255, green: CGFloat(k >> 8 & 255) / 255, blue: CGFloat(k & 255) / 255, alpha: 1), Double(q) / Double(n) > 0.55)
}

func ligne(_ s: String, _ f: NSFont, _ c: NSColor) -> CTLine {
  CTLineCreateWithAttributedString(NSAttributedString(string: s, attributes: [.font: f, .foregroundColor: c]))
}
func large(_ s: String, _ f: NSFont) -> CGFloat { CGFloat(CTLineGetTypographicBounds(ligne(s, f, .black), nil, nil, nil)) }
func ecrire(_ t: Trait, _ c: CGContext) {
  c.saveGState()
  c.textMatrix = .identity
  c.textPosition = t.base
  let l = ligne(t.texte, t.police, t.couleur)
  let w = CGFloat(CTLineGetTypographicBounds(l, nil, nil, nil))
  if t.large > 0, w > t.large { // serré à peine : jamais plus de 12 % (vérifié avant)
    c.translateBy(x: t.base.x, y: t.base.y)
    c.scaleBy(x: t.large / w, y: 1)
    c.textPosition = .zero
  }
  CTLineDraw(l, c)
  c.restoreGState()
}

func ecrireCache(_ t: String, _ z: CGRect, _ c: CGContext) {
  let f = NSFont(name: "Helvetica", size: 10)!
  c.saveGState()
  c.setTextDrawingMode(.invisible)
  c.textMatrix = .identity
  c.translateBy(x: z.minX, y: z.minY + z.height * 0.23)
  c.scaleBy(x: z.width / max(1, large(t, f)), y: z.height / 10)
  c.textPosition = .zero
  CTLineDraw(ligne(t, f, .black), c)
  c.restoreGState()
}

/// Repeint une zone de l'image de la couleur donnée.
func peindre(_ c: CGContext, _ z: CGRect, _ f: CGColor) { c.setFillColor(f); c.fill(z) }
/// La zone d'une ligne de texte, accents et jambages compris, sans mordre sur ses voisines.
func pleine(_ b: CGRect) -> CGRect { CGRect(x: b.minX - 0.3, y: b.minY - b.height * 0.05, width: b.width + 0.6, height: b.height * 1.08) }

/// Décale un morceau de ligne sur l'image, et repeint ce qu'il laisse.
func decaler(_ c: CGContext, _ z: CGRect, _ dx: CGFloat, _ t: CGSize, _ f: CGColor) {
  guard z.width > 0.5, abs(dx) > 0.05, let tout = c.makeImage() else { return }
  let e = CGFloat(c.width) / t.width
  // Au pixel près : le morceau garde sa netteté.
  let px = CGRect(x: floor(z.minX * e), y: floor((t.height - z.maxY) * e), width: ceil(z.width * e), height: ceil(z.height * e))
  guard let bout = tout.cropping(to: px) else { return }
  peindre(c, z, f)
  c.saveGState()
  c.interpolationQuality = .none
  c.draw(bout, in: CGRect(x: (px.minX + (dx * e).rounded()) / e, y: t.height - (px.minY + CGFloat(bout.height)) / e, width: CGFloat(bout.width) / e, height: CGFloat(bout.height) / e))
  c.restoreGState()
}

/// La page redessinée. Sans passage retiré, elle garde son vrai texte ; sinon elle passe en image nette.
/// Rend aussi vrai si le fond était uni partout où l'on a repeint.
func refaire(_ l: Lecture, _ w: Travail) throws -> (PDFPage, Bool) {
  let p = l.page, t = taille(p), data = NSMutableData()
  var cadre = CGRect(origin: .zero, size: t), uni = true
  guard let sortie = CGDataConsumer(data: data), let c = CGContext(consumer: sortie, mediaBox: &cadre, nil) else { throw Refus(texte: "page impossible à redessiner") }
  var traits: [Trait] = [], liens = p.annotations.filter { $0.type == "Link" && $0.url != nil }.map { (url: $0.url!, zone: vue(p, $0.bounds)) }
  c.beginPDFPage(nil)
  if w.retraits.isEmpty, w.echanges.isEmpty {
    c.saveGState(); p.draw(with: boite, to: c); c.restoreGState()
    for m in motsDessines(l) { ecrireCache(l.brut.substring(with: m.plage).replacingOccurrences(of: "\n", with: ""), m.zone, c) }
  } else {
    let img = image(p)
    // Le calque : chaque mot qui reste, à sa place (un mot entamé garde ses bouts).
    let enleves = w.retires + w.echanges.map(\.plage)
    var cache: [(texte: String, zone: CGRect)] = []
    for m in l.mots {
      let touche = enleves.contains { NSIntersectionRange($0, m.plage).length > 0 }
      if !touche {
        if !w.retraits.contains(where: { $0.zone.intersects(m.zone.insetBy(dx: 0.5, dy: m.zone.height * 0.3)) }) { cache.append((l.brut.substring(with: m.plage).replacingOccurrences(of: "\n", with: ""), m.zone)) }
        continue
      }
      var a = -1
      for i in m.plage.location...NSMaxRange(m.plage) {
        let garde = i < NSMaxRange(m.plage) && !enleves.contains { NSLocationInRange(i, $0) }
        if garde, a < 0 { a = i }
        if !garde, a >= 0 { let r = NSRange(location: a, length: i - a); if let z = place(p, r) { cache.append((l.brut.substring(with: r).replacingOccurrences(of: "\n", with: ""), z)) }; a = -1 }
      }
    }
    let fonds = w.retraits.map { $0.noir ? (CGColor.black, true) : fond(img, $0.zone, t) }
    for (r, f) in zip(w.retraits, fonds) { uni = uni && f.1; peindre(img, r.zone, f.0) }
    liens.removeAll { k in w.retraits.contains { $0.zone.intersects(k.zone.insetBy(dx: 1, dy: k.zone.height * 0.3)) } }

    // La marge de droite : le bord du texte le plus à droite de la page.
    let marge = max(l.mots.map(\.zone.maxX).max() ?? 0, t.width * 0.9)
    // Aligné à droite : d'autres mots finissent exactement là, et aucun ne commence au même endroit que ce morceau.
    func adroite(_ g: CGFloat, _ d: CGFloat, _ z: CGRect) -> Bool {
      let autres = l.mots.filter { !memeLigne($0.zone, z) }
      return autres.contains { abs($0.zone.maxX - d) < 0.8 } && !autres.contains { abs($0.zone.minX - g) < 0.8 }
    }
    var bords: [Int: (g: CGFloat, d: CGFloat, droite: Bool)] = [:]
    for (k, x) in w.echanges.enumerated() {
      // Le morceau de ligne : les mots qui se suivent sans grand blanc, avant et après.
      let voisins = l.mots.map(\.zone).filter { memeLigne($0, x.zone) }.sorted { $0.minX < $1.minX }
      var g = x.zone.minX, d = x.zone.maxX, bouge = true
      while bouge {
        bouge = false
        for v in voisins {
          if v.minX < g - 0.1, v.maxX > g - x.zone.height * 0.8 { g = v.minX; bouge = true }
          if v.maxX > d + 0.1, v.minX < d + x.zone.height * 0.8 { d = v.maxX; bouge = true }
        }
      }
      bords[k] = (g, d, x.droite ?? adroite(g, d, x.zone))
    }
    // De droite à gauche quand la suite se décale, de gauche à droite quand c'est le début : ce qui a déjà bougé suit.
    let ordre = w.echanges.indices.sorted { a, b in
      let A = bords[a]!, B = bords[b]!
      return A.droite == B.droite ? (A.droite ? w.echanges[a].zone.minX < w.echanges[b].zone.minX : w.echanges[a].zone.minX > w.echanges[b].zone.minX) : A.droite
    }
    for k in ordre {
      let x = w.echanges[k], z = pleine(x.zone), (g, d, droite) = bords[k]!
      var neuf = large(x.texte, x.police), serre: CGFloat = 0
      // Jusqu'où la ligne peut aller : le morceau suivant (ou d'avant), sinon la marge.
      let lignes = l.mots.map(\.zone).filter { memeLigne($0, x.zone) }
      let butee = droite ? (lignes.filter { $0.maxX < g }.map { $0.maxX + 4 }.max() ?? 20) : min((lignes.filter { $0.minX > d }.map { $0.minX - 4 }.min() ?? .infinity), marge)
      let libre = droite ? g - butee : butee - d
      let trop = neuf - x.zone.width - max(0, libre)
      if trop > 0.5 {
        guard neuf - trop > neuf * 0.88 else { throw Refus(texte: "« \(x.texte) » est trop long à la place de « \(x.vieux) » : raccourcis, baisse \"taille\", ou remplace un plus grand passage de la ligne") }
        neuf -= trop; serre = neuf
      }
      let dx = neuf - x.zone.width
      let f = fond(img, z, t)
      uni = uni && f.1
      peindre(img, z, f.0)
      let suite = droite ? CGRect(x: g - 0.5, y: z.minY, width: z.minX - g + 0.5, height: z.height) : CGRect(x: z.maxX, y: z.minY, width: d - z.maxX + 0.5, height: z.height)
      let pas = droite ? -dx : dx
      // Le bord du morceau bouge avec lui, pour les autres remplacements de la même ligne.
      for j in w.echanges.indices where j != k && memeLigne(w.echanges[j].zone, x.zone) && abs(bords[j]!.g - g) < 0.1 && abs(bords[j]!.d - d) < 0.1 { if droite { bords[j]!.g += pas } else { bords[j]!.d += pas } }
      decaler(img, suite, pas, t, f.0)
      func suit(_ b: CGRect) -> Bool { memeLigne(b, x.zone) && b.midX > suite.minX && b.midX < suite.maxX }
      for j in cache.indices where suit(cache[j].zone) { cache[j].zone.origin.x += pas }
      for j in liens.indices where suit(liens[j].zone) { liens[j].zone.origin.x += pas }
      for j in traits.indices where suit(traits[j].zone) { traits[j].base.x += pas; traits[j].zone.origin.x += pas }
      let debut = droite ? x.zone.maxX - neuf : x.zone.minX
      traits.append(Trait(texte: x.texte, police: x.police, couleur: x.couleur, base: CGPoint(x: debut, y: x.base), large: serre, zone: CGRect(x: debut, y: x.zone.minY, width: neuf, height: x.zone.height)))
    }
    // Le nouveau texte dans la même image que le reste : même netteté, on ne voit pas où il a changé.
    for x in traits {
      ecrire(x, img)
      // Dans le calque, à sa place dans la phrase : le texte se relit et se copie dans l'ordre.
      let i = cache.firstIndex { memeLigne($0.zone, x.zone) && $0.zone.minX >= x.zone.midX } ?? cache.lastIndex { memeLigne($0.zone, x.zone) }.map { $0 + 1 } ?? cache.firstIndex { $0.zone.maxY < x.zone.midY } ?? cache.count
      cache.insert((x.texte, x.zone), at: i)
    }
    var pixels = img.makeImage()!
    // Une page de photos serait énorme sans compression : JPEG de bonne qualité au delà de 2 Mo.
    let rep = NSBitmapImageRep(cgImage: pixels)
    if (rep.representation(using: .png, properties: [:])?.count ?? 0) > 2_000_000, let j = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.88]),
       let s = CGDataProvider(data: j as CFData), let k = CGImage(jpegDataProviderSource: s, decode: nil, shouldInterpolate: true, intent: .defaultIntent) { pixels = k }
    c.draw(pixels, in: cadre)
    for m in cache { ecrireCache(m.texte, m.zone, c) }
  }
  for (i, r) in w.images { if let g = i.cgImage(forProposedRect: nil, context: nil, hints: nil) { c.draw(g, in: r) } }
  for x in w.traits { ecrire(x, c) }
  c.endPDFPage()
  c.closePDF()
  guard let neuf = PDFDocument(data: data as Data)?.page(at: 0) else { throw Refus(texte: "page impossible à redessiner") }
  for k in liens {
    let a = PDFAnnotation(bounds: k.zone, forType: .link, withProperties: nil)
    a.url = k.url
    neuf.addAnnotation(a)
  }
  return (neuf, uni)
}

/// Les mots écrits dans une police « dessinée » (Type 3 : la police de la charte, sortie de Chrome). En enregistrant,
/// macOS n'en garde que le dessin : la page est belle, mais son texte ne se cherche plus. On le remet en calque.
func motsDessines(_ l: Lecture) -> [Mot] {
  let noms = nomsPolices(l.page)
  guard noms.contains(where: \.dessinee) else { return [] }
  let vraies = noms.filter { !$0.dessinee }.map { $0.nom.lowercased() }
  return l.mots.filter { m in
    let f = l.page.selection(for: NSRange(location: m.plage.location, length: 1))?.attributedString?.attribute(.font, at: 0, effectiveRange: nil) as? NSFont
    let n = (f?.fontName ?? "").lowercased().replacingOccurrences(of: "^[a-z]{6}\\+", with: "", options: .regularExpression)
    return !vraies.contains { $0.hasPrefix(n.prefix(9)) }
  }
}
/// La page telle quelle, ou redessinée avec son calque si macOS allait perdre son texte (jamais une page à cases).
func garderTexte(_ p: PDFPage) throws -> PDFPage? {
  guard nomsPolices(p).contains(where: \.dessinee), !p.annotations.contains(where: { $0.type == "Widget" }) else { return nil }
  return try refaire(Lecture(p), Travail()).0
}

func mettre(_ d: PDFDocument, _ i: Int, _ p: PDFPage) { d.removePage(at: i); d.insert(p, at: i) }

// ── Les polices ─────────────────────────────────────────────────────────────

/// Les noms des polices d'une page, lus dans le PDF : PDFKit dit « Helvetica » pour celles qu'il ne sait pas nommer.
func nomsPolices(_ p: PDFPage) -> [(nom: String, dessinee: Bool)] {
  guard let d = p.pageRef?.dictionary else { return [] }
  var res: CGPDFDictionaryRef?, polices: CGPDFDictionaryRef?, noms: [(nom: String, dessinee: Bool)] = []
  guard CGPDFDictionaryGetDictionary(d, "Resources", &res), let r = res, CGPDFDictionaryGetDictionary(r, "Font", &polices), let f = polices else { return [] }
  CGPDFDictionaryApplyBlock(f, { _, o, _ in
    var x: CGPDFDictionaryRef?, desc: CGPDFDictionaryRef?, n: UnsafePointer<CChar>?
    guard CGPDFObjectGetValue(o, .dictionary, &x), let q = x else { return true }
    // Type 3 : des lettres dessinées une à une (Chrome fait ça avec la police de la charte), que PDFKit ne nomme jamais.
    var genre: UnsafePointer<CChar>?
    let dessinee = CGPDFDictionaryGetName(q, "Subtype", &genre) && genre.map { String(cString: $0) } == "Type3"
    if CGPDFDictionaryGetDictionary(q, "FontDescriptor", &desc), let e = desc, CGPDFDictionaryGetName(e, "FontName", &n), let n { noms.append((String(cString: n), dessinee)) }
    else if CGPDFDictionaryGetName(q, "BaseFont", &n), let n { noms.append((String(cString: n), dessinee)) }
    return true
  }, nil)
  return noms.map { ($0.nom.replacingOccurrences(of: "^[A-Z]{6}\\+", with: "", options: .regularExpression), $0.dessinee) }
}

/// Une police du Mac proche de celle du document (celle du PDF n'a souvent que les lettres déjà écrites), et le
/// nom de la vraie quand elle manque au Mac.
func police(_ f: NSFont?, _ corps: CGFloat, _ noms: [(nom: String, dessinee: Bool)] = []) -> (NSFont, String?) {
  var nom = (f?.fontName ?? "Helvetica").replacingOccurrences(of: "^[A-Z]{6}\\+", with: "", options: .regularExpression)
  let gras = nom.lowercased().contains("bold") || (f?.fontDescriptor.symbolicTraits.contains(.bold) ?? false)
  // PDFKit a répondu une police que la page n'utilise pas : la vraie est parmi les autres.
  if !noms.isEmpty, !noms.contains(where: { $0.nom.lowercased().hasPrefix(nom.lowercased().prefix(9)) }) {
    let dessinees = noms.filter(\.dessinee).map(\.nom), autres = dessinees.isEmpty ? noms.map(\.nom).filter { NSFont(name: $0, size: 10) == nil } : dessinees
    nom = autres.first { $0.lowercased().contains("bold") == gras } ?? autres.first ?? nom
  }
  if nom.lowercased().hasPrefix("bricolage"), let d = NSFont(name: "BricolageGrotesque-96ptExtraBold", size: corps) ?? NSFont(name: "BricolageGrotesque-Regular", size: corps) {
    // La police de la charte est variable : sa graisse et sa taille optique se règlent.
    let axes: [NSNumber: NSNumber] = [0x77676874: gras ? 700 : 400, 0x6F70737A: NSNumber(value: Double(min(96, max(12, corps))))]
    return (NSFont(descriptor: d.fontDescriptor.addingAttributes([.variation: axes]), size: corps) ?? d, nil)
  }
  if let g = NSFont(name: nom, size: corps) { return (g, nil) }
  let bas = nom.lowercased()
  let pente = bas.contains("italic") || bas.contains("oblique") || (f?.fontDescriptor.symbolicTraits.contains(.italic) ?? false)
  let base = ["times", "serif", "georgia", "garamond", "playfair", "roman"].contains { bas.contains($0) && !bas.contains("sans") } ? "Times New Roman" : bas.contains("courier") || bas.contains("mono") ? "Courier New" : "Helvetica"
  var g = NSFont(name: base, size: corps) ?? NSFont.systemFont(ofSize: corps)
  if gras || bas.contains("bold") || bas.contains("black") { g = NSFontManager.shared.convert(g, toHaveTrait: .boldFontMask) }
  if pente { g = NSFontManager.shared.convert(g, toHaveTrait: .italicFontMask) }
  return (g, nom)
}

func couleur(_ v: Any?) throws -> NSColor {
  let s = texte(v).trimmingCharacters(in: CharacterSet(charactersIn: "# "))
  if s.isEmpty || s == "noir" { return .black }
  if s == "blanc" { return .white }
  guard s.count == 6, let n = UInt32(s, radix: 16) else { throw Refus(texte: "couleur « \(s) » : noir, blanc ou #7A0019") }
  return NSColor(srgbRed: CGFloat(n >> 16 & 255) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1)
}

// ── Les étapes ──────────────────────────────────────────────────────────────

/// Les morceaux d'un passage, un par ligne (un passage peut passer à la ligne).
func morceaux(_ l: Lecture, _ r: NSRange) -> [CGRect] {
  var out: [CGRect] = []
  for m in l.mots {
    let i = NSIntersectionRange(m.plage, r)
    guard i.length > 0, let z = i.length == m.plage.length ? m.zone : place(l.page, i) else { continue }
    if let d = out.last, memeLigne(d, z), z.minX > d.minX { out[out.count - 1] = d.union(z) } else { out.append(z) }
  }
  return out
}

/// Prépare ce que fait une étape sur le contenu. Rien n'est dessiné ici : tout se fait en une fois par page.
func preparer(_ v: Livre, _ e: J, _ pages: inout [Int: Travail], _ notes: inout [String]) throws {
  let d = v.d
  func libre(_ i: Int, _ r: NSRange) throws {
    if let w = pages[i], (w.retires + w.echanges.map(\.plage)).contains(where: { NSIntersectionRange($0, r).length > 0 }) { throw Refus(texte: "ce passage est déjà changé par une autre étape") }
  }
  if e["remplacer"] != nil {
    let vieux = texte(e["remplacer"]), neuf = texte(e["par"]).trimmingCharacters(in: .whitespacesAndNewlines)
    if neuf.isEmpty { throw Refus(texte: "remplacer « \(vieux) » : \"par\" est vide. Pour l'enlever : effacer") }
    if neuf.contains("\n") { throw Refus(texte: "remplacer : une seule ligne à la fois") }
    var vus: [Int: Int] = [:], absente: String?, nomPolice = ""
    for x in try v.viser(vieux, e) {
      let l = v.lire(x.page), p = l.page, m = morceaux(l, x.plage)
      guard let b = m.first else { throw Refus(texte: "« \(vieux) » : place illisible p. \(x.page + 1)") }
      if m.count > 1 { throw Refus(texte: "« \(vieux) » passe à la ligne p. \(x.page + 1) : remplace chaque ligne à part") }
      if p.rotation % 360 != 0 { throw Refus(texte: "p. \(x.page + 1) tournée : fais d'abord un PDF redressé (tourner), puis remplace dedans") }
      try libre(x.page, x.plage)
      let a = p.selection(for: NSRange(location: x.plage.location, length: 1))?.attributedString
      let f0 = a?.attribute(.font, at: 0, effectiveRange: nil) as? NSFont
      let hampe = f0.map { $0.ascender - $0.descender } ?? 1
      let corps = nombre(e["taille"]) ?? (f0?.pointSize).flatMap { $0 > 2 ? $0 : nil } ?? b.height * 0.83
      let (f, manque) = police(f0, corps, nomsPolices(p))
      let c = try e["couleur"] == nil ? (a?.attribute(.foregroundColor, at: 0, effectiveRange: nil) as? NSColor ?? .black) : couleur(e["couleur"])
      let base = b.minY + b.height * (f0.map { -$0.descender / max(1, hampe) } ?? 0.23)
      let cote = e["aligner"] as? String
      pages[x.page, default: Travail()].echanges.append(Echange(zone: b, plage: x.plage, texte: neuf, police: f, couleur: c, base: base, droite: cote == nil ? nil : cote == "droite", vieux: vieux))
      vus[x.page, default: 0] += 1
      absente = manque ?? absente
      nomPolice = f.familyName ?? f.fontName
    }
    for (i, n) in vus.sorted(by: { $0.key < $1.key }) { notes.append("p. \(i + 1) : « \(vieux) » devient « \(neuf) »\(n > 1 ? " (\(n) fois)" : "")") }
    if let q = absente { notes.append("police \(q) absente du Mac, \(nomPolice) à la place : regarde si ça se voit") }
    return
  }
  for (cle, noir) in [("effacer", false), ("masquer", true)] where e[cle] != nil {
    if e["x"] != nil {
      guard let n = entier(e["page"]), n >= 1, let p = d.page(at: n - 1) else { throw Refus(texte: "\(cle) une zone : donne la page") }
      pages[n - 1, default: Travail()].retraits.append((try zone(e, p), noir))
      return notes.append("p. \(n) : zone \(noir ? "masquée" : "effacée")")
    }
    let t = try v.viser(texte(e[cle]), e)
    for x in t {
      try libre(x.page, x.plage)
      pages[x.page, default: Travail()].retraits += morceaux(v.lire(x.page), x.plage).map { (pleine($0), noir) }
      pages[x.page]!.retires.append(x.plage)
    }
    return notes.append("« \(texte(e[cle])) » \(noir ? "masqué" : "effacé"), \(t.count) fois, p. \(Set(t.map { $0.page + 1 }).sorted().map(String.init).joined(separator: ", "))")
  }
  // Écrire, ou poser une image.
  guard let n = entier(e["page"]), n >= 1, n <= d.pageCount, let p = d.page(at: n - 1), let x = nombre(e["x"]), let y = nombre(e["y"]), (0...100).contains(x), (0...100).contains(y) else {
    throw Refus(texte: "écrire ou poser une image : page, x et y en pour cent, depuis le haut à gauche")
  }
  let t = taille(p), px = x * t.width / 100, haut = t.height * (1 - y / 100)
  if let f = e["image"] as? String {
    guard let i = NSImage(contentsOfFile: f), i.size.width > 0 else { throw Refus(texte: "image illisible") }
    let w = (nombre(e["largeur"]) ?? 20) * t.width / 100, h = w * i.size.height / i.size.width
    if px + w > t.width + 1 || haut - h < -1 { throw Refus(texte: "l'image sort de la page : baisse largeur, x ou y") }
    pages[n - 1, default: Travail()].images.append((i, CGRect(x: px, y: haut - h, width: w, height: h)))
    return notes.append("p. \(n) : image posée")
  }
  let corps = nombre(e["taille"]) ?? 11, nom = texte(e["police"]).isEmpty ? "Helvetica" : texte(e["police"])
  let f = police(NSFont(name: nom, size: corps), corps, [(nom, false)]).0, c = try couleur(e["couleur"])
  let l = texte(e["ecrire"]).components(separatedBy: "\n")
  for s in l where px + large(s, f) > t.width - 6 { throw Refus(texte: "« \(s) » sort de la page : coupe la ligne avec \\n, ou baisse la taille") }
  let traits = l.enumerated().map { Trait(texte: $1, police: f, couleur: c, base: CGPoint(x: px, y: haut - corps - CGFloat($0) * corps * 1.35), large: 0) }
  if traits.last!.base.y < 4 { throw Refus(texte: "le texte sort par le bas de la page") }
  pages[n - 1, default: Travail()].traits += traits
  notes.append("p. \(n) : texte ajouté")
}

func champs(_ d: PDFDocument) -> [(Int, PDFAnnotation)] {
  (0..<d.pageCount).flatMap { i in d.page(at: i)!.annotations.filter { $0.type == "Widget" && $0.fieldName != nil }.map { (i, $0) } }
}
func remplir(_ d: PDFDocument, _ v: J, notes: inout [String]) throws {
  let tous = champs(d)
  if tous.isEmpty { throw Refus(texte: "ce PDF n'a pas de cases à remplir : utilise ecrire (page, x, y)") }
  for (nom, val) in v {
    let c = tous.filter { $0.1.fieldName == nom }.map(\.1)
    if c.isEmpty { throw Refus(texte: "case « \(nom) » inconnue. Les cases : \(Set(tous.map { $0.1.fieldName! }).sorted().joined(separator: ", "))") }
    for a in c {
      if a.widgetFieldType == .signature { throw Refus(texte: "« \(nom) » est une case de signature : signer_document") }
      if a.widgetFieldType == .button {
        let coche = (val as? Bool) ?? (texte(val) == a.buttonWidgetStateString)
        a.buttonWidgetState = coche ? .onState : .offState
      } else {
        a.widgetStringValue = texte(val)
      }
    }
    notes.append("case « \(nom) » remplie")
  }
}

/// Le contenu d'abord (les numéros de page sont ceux du document reçu), puis l'ordre des pages.
func modifier(_ d: PDFDocument, _ etapes: [J]) throws -> [String] {
  var notes: [String] = [], pagesAFaire: [Int: Travail] = [:]
  let v = Livre(d)
  func chacune(_ quoi: (J) throws -> Void) throws {
    for (i, e) in etapes.enumerated() { do { try quoi(e) } catch let r as Refus { throw Refus(texte: "étape \(i + 1) : \(r.texte)") } }
  }
  let contenu = ["remplacer", "effacer", "masquer", "ecrire", "image"], structure = ["tourner", "supprimer", "garder"]
  if etapes.isEmpty { throw Refus(texte: "aucune étape") }
  if etapes.filter({ e in ["supprimer", "garder"].contains { e[$0] != nil } }).count > 1 { throw Refus(texte: "une seule étape garder ou supprimer") }
  try chacune { e in
    guard (contenu + structure + ["champs"]).filter({ e[$0] != nil }).count == 1 else { throw Refus(texte: "une action par étape parmi \((contenu + structure + ["champs"]).joined(separator: ", ")) (reçu : \(e.keys.sorted().joined(separator: ", ")))") }
    if let c = e["champs"] as? J { try remplir(d, c, notes: &notes) }
  }
  try chacune { e in if contenu.contains(where: { e[$0] != nil }) { try preparer(v, e, &pagesAFaire, &notes) } }
  for (i, w) in pagesAFaire.sorted(by: { $0.key < $1.key }) {
    let (q, uni) = try refaire(v.lire(i), w)
    mettre(d, i, q)
    if !uni { notes.append("p. \(i + 1) : le fond n'est pas uni, regarde bien le résultat") }
  }
  for i in 0..<d.pageCount where pagesAFaire[i] == nil { if let q = try garderTexte(d.page(at: i)!) { mettre(d, i, q) } }
  try chacune { e in
    if let a = entier(e["tourner"]) {
      guard a % 90 == 0 else { throw Refus(texte: "tourner : 90, 180 ou 270") }
      for k in try e["pages"] == nil ? Array(0..<d.pageCount) : pages(e["pages"], d.pageCount) { let p = d.page(at: k)!; p.rotation = ((p.rotation + a) % 360 + 360) % 360 }
      notes.append("page(s) tournée(s)")
    }
  }
  try chacune { e in
    if e["supprimer"] != nil {
      let s = Set(try pages(e["supprimer"], d.pageCount))
      if s.count == d.pageCount { throw Refus(texte: "il ne resterait aucune page") }
      for k in s.sorted(by: >) { d.removePage(at: k) }
      notes.append("\(s.count) page(s) retirée(s)")
    } else if e["garder"] != nil {
      let l = try pages(e["garder"], d.pageCount).map { d.page(at: $0)!.copy() as! PDFPage }
      while d.pageCount > 0 { d.removePage(at: 0) }
      for (k, p) in l.enumerated() { d.insert(p, at: k) }
      notes.append("\(l.count) page(s) gardée(s), dans cet ordre")
    }
  }
  return notes
}

func ecrireFichier(_ d: PDFDocument, _ chemin: String) throws {
  guard d.write(to: URL(fileURLWithPath: chemin)) else { throw Refus(texte: "écriture impossible") }
}

func faire(_ q: J) throws -> J {
  let sortie = texte(q["sortie"])
  switch texte(q["action"]) {
  case "voir":
    let d = try ouvrir(texte(q["fichier"]))
    return ["pages": (0..<d.pageCount).map { i -> J in
      let p = d.page(at: i)!, t = taille(p)
      return ["texte": Lecture(p).texte, "largeur": Int(t.width), "hauteur": Int(t.height), "tournee": p.rotation]
    }, "champs": champs(d).map { ["nom": $1.fieldName!, "page": $0 + 1, "genre": $1.widgetFieldType == .button ? "case à cocher" : $1.widgetFieldType == .choice ? "liste" : $1.widgetFieldType == .signature ? "signature" : "texte", "valeur": $1.widgetFieldType == .button ? ($1.buttonWidgetState == .onState ? "cochée" : "") : $1.widgetStringValue ?? ""] as J },
      "modifiable": d.allowsDocumentChanges || d.permissionsStatus == .owner]
  case "modifier":
    let d = try ouvrir(texte(q["fichier"]))
    if !d.allowsDocumentChanges, d.permissionsStatus != .owner { throw Refus(texte: "son auteur a interdit de modifier ce PDF : demande lui la version modifiable") }
    let notes = try modifier(d, q["etapes"] as? [J] ?? [])
    try ecrireFichier(d, sortie)
    return ["notes": notes, "pages": d.pageCount]
  case "assembler":
    let d = PDFDocument()
    for m in q["morceaux"] as? [J] ?? [] {
      let f = texte(m["fichier"])
      if f.lowercased().hasSuffix(".pdf") {
        let s = try ouvrir(f)
        for k in try m["pages"] == nil ? Array(0..<s.pageCount) : pages(m["pages"], s.pageCount) { let p = s.page(at: k)!; d.insert(try garderTexte(p) ?? p.copy() as! PDFPage, at: d.pageCount) }
      } else {
        // Une photo ou une capture : sa page A4, entière, avec une marge.
        guard let i = NSImage(contentsOfFile: f), let g = i.cgImage(forProposedRect: nil, context: nil, hints: nil) else { throw Refus(texte: "image illisible : \((f as NSString).lastPathComponent)") }
        let couche = g.width > g.height, data = NSMutableData()
        var a4 = couche ? CGRect(x: 0, y: 0, width: 842, height: 595) : CGRect(x: 0, y: 0, width: 595, height: 842)
        let z = a4.insetBy(dx: 28, dy: 28), e = min(z.width / CGFloat(g.width), z.height / CGFloat(g.height))
        let w = CGFloat(g.width) * e, h = CGFloat(g.height) * e
        guard let c = CGContext(consumer: CGDataConsumer(data: data)!, mediaBox: &a4, nil) else { throw Refus(texte: "page impossible à fabriquer") }
        c.beginPDFPage(nil); c.draw(g, in: CGRect(x: a4.midX - w / 2, y: a4.midY - h / 2, width: w, height: h)); c.endPDFPage(); c.closePDF()
        d.insert(PDFDocument(data: data as Data)!.page(at: 0)!, at: d.pageCount)
      }
    }
    if d.pageCount == 0 { throw Refus(texte: "aucune page à assembler") }
    try ecrireFichier(d, sortie)
    return ["pages": d.pageCount]
  default: throw Refus(texte: "action inconnue")
  }
}

var reponse: J
do {
  let q = try JSONSerialization.jsonObject(with: FileHandle.standardInput.readDataToEndOfFile()) as? J ?? [:]
  for f in q["polices"] as? [String] ?? [] { CTFontManagerRegisterFontsForURL(URL(fileURLWithPath: f) as CFURL, .process, nil) }
  reponse = try faire(q)
} catch let r as Refus { reponse = ["erreur": r.texte] } catch { reponse = ["erreur": error.localizedDescription] }
FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: reponse))
