// L'oreille du copilote d'appel d'Alfred (16 décembre 2026). Deux pistes : « moi » (le micro) et
// « eux » (le son du Mac : Meet, Zoom, WhatsApp). Chaque phrase devient un petit .wav (16 kHz, mono)
// que appel.mjs transcrit puis efface aussitôt. Rien ne sort du Mac d'ici.
// Elle s'arrête toute seule : fichier « stop » posé, ou « battement » vieux de 30 s (appel.mjs tombé).
//   alfred-appel --dossier <dossier> [--fichier <audio>]   (--fichier : un faux appel, sans micro)
import AVFoundation
import CoreAudio
import Foundation

func option(_ nom: String) -> String? {
  let a = CommandLine.arguments
  guard let i = a.firstIndex(of: nom), i + 1 < a.count else { return nil }
  return a[i + 1]
}
guard let chemin = option("--dossier") else {
  FileHandle.standardError.write("Usage : alfred-appel --dossier <dossier>\n".data(using: .utf8)!)
  exit(2)
}
let dossier = URL(fileURLWithPath: chemin, isDirectory: true)
let cible = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 16000, channels: 1, interleaved: false)!

var etats: [String: String] = [:]
let verrouEtat = NSLock()
func noter(_ cle: String, _ valeur: String) {
  verrouEtat.lock()
  defer { verrouEtat.unlock() }
  etats[cle] = valeur
  if let d = try? JSONSerialization.data(withJSONObject: etats) { try? d.write(to: dossier.appendingPathComponent("etat.json"), options: .atomic) }
}

/// Découpe le son en phrases : le seuil suit le bruit de fond, la coupe se fait dans un silence.
final class Piste {
  let nom: String
  private let file: DispatchQueue
  private var reste: [Float] = []
  private var phrase: [Float] = []
  private var avant: [Float] = []
  private var fond: Float = 0.002
  private var silence = 0
  private var parole = 0
  private let pas = 320 // 20 ms

  init(_ nom: String) {
    self.nom = nom
    file = DispatchQueue(label: "piste.\(nom)")
  }

  func ajouter(_ x: [Float]) { file.async { self.traiter(x) } }
  func finir() { file.sync { self.couper() } }

  private func traiter(_ x: [Float]) {
    reste += x
    var i = 0
    while reste.count - i >= pas {
      trame(Array(reste[i..<(i + pas)]))
      i += pas
    }
    reste.removeFirst(i)
  }

  private func trame(_ t: [Float]) {
    let rms = (t.reduce(0) { $0 + $1 * $1 } / Float(t.count)).squareRoot()
    fond = rms < fond ? max(rms, 0.0004) : fond * 1.0003
    let parle = rms > max(0.0025, fond * 3)
    if phrase.isEmpty && !parle {
      avant += t
      if avant.count > 4800 { avant.removeFirst(avant.count - 4800) }
      return
    }
    if phrase.isEmpty {
      phrase = avant
      avant = []
    }
    phrase += t
    silence = parle ? 0 : silence + 1
    if parle { parole += 1 }
    let duree = phrase.count / 16000
    if silence >= 75 || (silence >= 35 && duree >= 3) || duree >= 14 { couper() }
  }

  private func couper() {
    defer {
      phrase = []
      silence = 0
      parole = 0
    }
    guard parole >= 15 else { return } // moins de 0,3 s de voix : un bruit
    let debut = Int(Date().timeIntervalSince1970 * 1000) - phrase.count / 16
    let base = "\(nom)-\(debut)"
    let tmp = dossier.appendingPathComponent(".\(base).tmp")
    do {
      try wav(phrase).write(to: tmp)
      try FileManager.default.moveItem(at: tmp, to: dossier.appendingPathComponent("\(base).wav"))
    } catch { noter("erreur", "\(error.localizedDescription)") }
  }

  private func wav(_ x: [Float]) -> Data {
    var d = Data()
    func u32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
    func u16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
    let octets = UInt32(x.count * 2)
    d.append("RIFF".data(using: .ascii)!); u32(36 + octets); d.append("WAVEfmt ".data(using: .ascii)!)
    u32(16); u16(1); u16(1); u32(16000); u32(32000); u16(2); u16(16)
    d.append("data".data(using: .ascii)!); u32(octets)
    for v in x { withUnsafeBytes(of: Int16(max(-1, min(1, v)) * 32767).littleEndian) { d.append(contentsOf: $0) } }
    return d
  }
}

/// Ramène n'importe quel format au 16 kHz mono de Whisper.
final class Conversion {
  private let conv: AVAudioConverter
  private let source: AVAudioFormat
  init?(_ source: AVAudioFormat) {
    guard let c = AVAudioConverter(from: source, to: cible) else { return nil }
    self.source = source
    conv = c
  }
  func convertir(_ b: AVAudioPCMBuffer) -> [Float] {
    let place = AVAudioFrameCount(Double(b.frameLength) * 16000 / source.sampleRate) + 64
    guard let sortie = AVAudioPCMBuffer(pcmFormat: cible, frameCapacity: place) else { return [] }
    var donne = false
    var err: NSError?
    conv.convert(to: sortie, error: &err) { _, statut in
      if donne {
        statut.pointee = .noDataNow
        return nil
      }
      donne = true
      statut.pointee = .haveData
      return b
    }
    guard err == nil, let p = sortie.floatChannelData?[0] else { return [] }
    return Array(UnsafeBufferPointer(start: p, count: Int(sortie.frameLength)))
  }
}

func lire<T>(_ objet: AudioObjectID, _ selecteur: AudioObjectPropertySelector, _ defaut: T) -> T? {
  var adresse = AudioObjectPropertyAddress(mSelector: selecteur, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var taille = UInt32(MemoryLayout<T>.size)
  var valeur = defaut
  let code = withUnsafeMutablePointer(to: &valeur) { AudioObjectGetPropertyData(objet, &adresse, 0, nil, &taille, $0) }
  return code == noErr ? valeur : nil
}
func sortieActuelle() -> AudioObjectID { lire(AudioObjectID(kAudioObjectSystemObject), kAudioHardwarePropertyDefaultOutputDevice, AudioObjectID(0)) ?? 0 }

/// Le son du Mac (Core Audio, macOS 14.4 et plus) : sans capture d'écran, sans robot dans l'appel.
final class SonDuMac {
  private var tap = AudioObjectID(kAudioObjectUnknown)
  private var agrege = AudioObjectID(kAudioObjectUnknown)
  private var proc: AudioDeviceIOProcID?
  private(set) var sortie = AudioObjectID(0)
  private let piste: Piste
  init(_ piste: Piste) { self.piste = piste }

  func demarrer() -> OSStatus {
    sortie = sortieActuelle()
    let d = CATapDescription(stereoGlobalTapButExcludeProcesses: [])
    d.uuid = UUID()
    d.isPrivate = true
    d.muteBehavior = .unmuted
    var code = AudioHardwareCreateProcessTap(d, &tap)
    guard code == noErr else { return code }
    guard let uid = lire(sortie, kAudioDevicePropertyDeviceUID, "" as CFString) else { return -1 }
    let reglage: [String: Any] = [
      kAudioAggregateDeviceNameKey: "Alfred appel",
      kAudioAggregateDeviceUIDKey: UUID().uuidString,
      kAudioAggregateDeviceMainSubDeviceKey: uid,
      kAudioAggregateDeviceIsPrivateKey: true,
      kAudioAggregateDeviceIsStackedKey: false,
      kAudioAggregateDeviceTapAutoStartKey: true,
      kAudioAggregateDeviceSubDeviceListKey: [[kAudioSubDeviceUIDKey: uid]],
      kAudioAggregateDeviceTapListKey: [[kAudioSubTapDriftCompensationKey: true, kAudioSubTapUIDKey: d.uuid.uuidString]],
    ]
    code = AudioHardwareCreateAggregateDevice(reglage as CFDictionary, &agrege)
    guard code == noErr else { return code }
    guard var asbd = lire(tap, kAudioTapPropertyFormat, AudioStreamBasicDescription()),
      let format = AVAudioFormat(streamDescription: &asbd), let conv = Conversion(format)
    else { return -2 }
    let piste = self.piste
    code = AudioDeviceCreateIOProcIDWithBlock(&proc, agrege, DispatchQueue(label: "son.mac")) { _, entree, _, _, _ in
      guard let b = AVAudioPCMBuffer(pcmFormat: format, bufferListNoCopy: entree, deallocator: nil) else { return }
      piste.ajouter(conv.convertir(b))
    }
    guard code == noErr else { return code }
    return AudioDeviceStart(agrege, proc)
  }

  func arreter() {
    if let p = proc {
      AudioDeviceStop(agrege, p)
      AudioDeviceDestroyIOProcID(agrege, p)
      proc = nil
    }
    if agrege != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(agrege) }
    if tap != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tap) }
    agrege = AudioObjectID(kAudioObjectUnknown)
    tap = AudioObjectID(kAudioObjectUnknown)
  }
}

final class Micro {
  private var moteur = AVAudioEngine()
  private let piste: Piste
  init(_ piste: Piste) { self.piste = piste }
  func demarrer() {
    moteur = AVAudioEngine()
    let entree = moteur.inputNode
    let format = entree.outputFormat(forBus: 0)
    guard format.sampleRate > 0, format.channelCount > 0, let conv = Conversion(format) else { return noter("micro", "absent") }
    entree.installTap(onBus: 0, bufferSize: 4096, format: format) { [piste] b, _ in piste.ajouter(conv.convertir(b)) }
    do {
      try moteur.start()
      noter("micro", "ok")
    } catch { noter("micro", "erreur") }
  }
  func arreter() {
    moteur.inputNode.removeTap(onBus: 0)
    moteur.stop()
  }
}

let moi = Piste("moi")
let eux = Piste("eux")
let micro = Micro(moi)
let mac = SonDuMac(eux)
let essai = option("--fichier")

func finir() -> Never {
  if essai == nil {
    micro.arreter()
    mac.arreter()
  }
  moi.finir()
  eux.finir()
  noter("fini", "oui")
  exit(0)
}

if let f = essai {
  // Un faux appel : le fichier est joué à vitesse réelle dans la piste « eux ».
  DispatchQueue.global().async {
    guard let a = try? AVAudioFile(forReading: URL(fileURLWithPath: f)), let conv = Conversion(a.processingFormat) else {
      noter("erreur", "fichier illisible")
      exit(1)
    }
    noter("mac", "ok")
    let bloc = AVAudioFrameCount(a.processingFormat.sampleRate / 10)
    while let b = AVAudioPCMBuffer(pcmFormat: a.processingFormat, frameCapacity: bloc), (try? a.read(into: b, frameCount: bloc)) != nil, b.frameLength > 0 {
      eux.ajouter(conv.convertir(b))
      usleep(100_000)
    }
    eux.finir()
    noter("lecture", "finie")
  }
} else {
  AVCaptureDevice.requestAccess(for: .audio) { oui in
    DispatchQueue.main.async {
      if oui { micro.demarrer() } else { noter("micro", "refuse") }
      let code = mac.demarrer()
      noter("mac", code == noErr ? "ok" : "erreur \(code)")
    }
  }
  // Le casque change en cours d'appel : on se rebranche.
  NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: .main) { _ in
    micro.arreter()
    micro.demarrer()
  }
}

Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
  if FileManager.default.fileExists(atPath: dossier.appendingPathComponent("stop").path) { finir() }
  let b = try? FileManager.default.attributesOfItem(atPath: dossier.appendingPathComponent("battement").path)[.modificationDate] as? Date
  if b == nil || Date().timeIntervalSince(b!) > 30 { finir() }
  if essai == nil, mac.sortie != 0, sortieActuelle() != mac.sortie {
    mac.arreter()
    let code = mac.demarrer()
    noter("mac", code == noErr ? "ok" : "erreur \(code)")
  }
}
RunLoop.main.run()
