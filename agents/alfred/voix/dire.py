"""Lit un texte avec une voix clonée, sur le Mac (OmniVoice, sans internet). Appelé par telegram.mjs.

  python dire.py <dossier de la voix> <nom> <texte.txt> <sortie.wav> [modèle whisper]

La voix : <nom>.wav (l'extrait, quelques secondes) et <nom>.txt (les mots exacts de l'extrait), dans le
dossier de la voix, sur l'iMac seulement. Le moteur saute parfois un mot : chaque passage est relu par
whisper et refait si besoin. Sortie en erreur : telegram.mjs reprend la voix du Mac.
"""
import difflib
import fcntl
import os
import re
import subprocess
import sys
import unicodedata

GRAINES = (42, 7, 21)  # 42 : la prise choisie par Marc (28 décembre 2026)
VITESSE = 1.08
PAUSE = 0.3  # secondes : au delà, un silence est raccourci
MAX = 280  # caractères par passage : dit d'une traite, le ton est plus naturel

NOMBRES = set(
    "zero un une deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize vingt vingts trente "
    "quarante cinquante soixante septante nonante cent cents mille million millions premier et euro euros heure heures h "
    "pour pourcent virgule monsieur madame m mr mme".split()
)


def passages(texte, maximum=MAX):
    """Le texte en passages de quelques phrases, sans jamais couper une phrase (sauf si elle est trop longue)."""
    phrases = []
    for ligne in texte.split("\n"):
        for p in re.split(r"(?<=[.!?…])\s+", ligne.strip()):
            while len(p) > maximum:
                coupe = p.rfind(", ", 0, maximum)
                coupe = coupe if coupe > 0 else p.rfind(" ", 0, maximum)
                coupe = coupe if coupe > 0 else maximum - 1
                phrases.append(p[: coupe + 1].strip())
                p = p[coupe + 1 :].strip()
            if p:
                phrases.append(p)
    out = []
    for p in phrases:
        if out and len(out[-1]) + len(p) + 1 <= maximum:
            out[-1] += " " + p
        else:
            out.append(p)
    return out


def mots(texte):
    """Les mots à comparer, sans accents. Les nombres sont ignorés : whisper les écrit en chiffres."""
    t = unicodedata.normalize("NFD", texte.lower())
    t = "".join(c for c in t if not unicodedata.combining(c)).replace("œ", "oe")
    return [m for m in re.findall(r"[a-z]+", t) if m not in NOMBRES]


def fautes(voulu, entendu):
    """Combien de mots manquent, sont coupés ou en trop. Un nom écrit autrement par whisper ne compte pas."""
    a, b = mots(voulu), mots(entendu)
    n = 0
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        va, vb = "".join(a[i1:i2]), "".join(b[j1:j2])
        if op == "replace" and difflib.SequenceMatcher(None, va, vb).ratio() >= 0.6:
            # « urgent » entendu « urge » : la fin du mot a sauté.
            n += 1 if len(vb) < len(va) and va.startswith(vb) and len(va) - len(vb) > 1 else 0
        else:
            n += max(i2 - i1, j2 - j1)
    return n


def nettoyer(son, hz):
    """Enlève le petit bruit du début (la fin de l'extrait qui déborde, un dixième de seconde puis un blanc) et les blancs des bords."""
    import numpy as np

    pas = hz // 100
    n = len(son) // pas
    if not n:
        return son
    parle = np.sqrt((son[: n * pas].reshape(n, pas) ** 2).mean(axis=1)) > 0.01
    pris = np.flatnonzero(parle)
    if not len(pris):
        return son
    debut = pris[0]
    for i, j in zip(pris, pris[1:]):
        if i - pris[0] > 20:
            break
        if j - i > 30:
            debut = j
            break
    return son[max(0, debut - 8) * pas : (pris[-1] + 16) * pas]


def resserrer(son, hz, maximum=PAUSE):
    """Raccourcit les silences trop longs (Marc : « il parle lentement », 28 décembre 2026). Les mots ne changent pas."""
    import numpy as np

    pas = hz // 100
    n = len(son) // pas
    parle = np.sqrt((son[: n * pas].reshape(n, pas) ** 2).mean(axis=1)) > 0.01
    pris = np.flatnonzero(parle)
    out, debut = [], 0
    for i, j in zip(pris, pris[1:]):
        # Une longue pause reste un peu plus longue qu'une courte : le rythme reste naturel.
        garde = int((maximum + 0.15 * max(0, (j - i) / 100 - maximum)) * 100)
        if j - i > garde:
            out.append(son[debut : (i + garde // 2) * pas])
            debut = (j - (garde - garde // 2)) * pas
    out.append(son[debut:])
    # Un fondu de 5 ms de chaque côté : aucune coupe ne s'entend.
    f = hz // 200
    for k, a in enumerate(out):
        a = a.copy()
        if len(a) > 2 * f:
            if k:
                a[:f] *= np.linspace(0, 1, f, dtype=a.dtype)
            if k < len(out) - 1:
                a[-f:] *= np.linspace(1, 0, f, dtype=a.dtype)
        out[k] = a
    return np.concatenate(out)


def main():
    dossier, nom, source, sortie = sys.argv[1:5]
    whisper = sys.argv[5] if len(sys.argv) > 5 else ""
    # Une seule voix à la fois : le moteur prend plusieurs Go de mémoire.
    verrou = open(os.path.join(dossier, ".verrou"), "w")
    fcntl.flock(verrou, fcntl.LOCK_EX)

    import numpy as np
    import soundfile as sf
    import torch
    from omnivoice.models.omnivoice import OmniVoice

    extrait = os.path.join(dossier, f"{nom}.wav")
    with open(os.path.join(dossier, f"{nom}.txt"), encoding="utf-8") as f:
        dit = f.read().strip()
    with open(source, encoding="utf-8") as f:
        a_dire = passages(f.read())
    if not a_dire:
        raise SystemExit("rien à lire")
    modele = os.path.join(dossier, "modele")
    m = OmniVoice.from_pretrained(modele, device_map="mps", dtype=torch.float32)
    voix = m.create_voice_clone_prompt(ref_audio=extrait, ref_text=dit)

    def entendre(son):
        tmp = f"{sortie}.relecture.wav"
        try:
            t = torch.from_numpy(son)[None]
            import torchaudio

            sf.write(tmp, torchaudio.functional.resample(t, m.sampling_rate, 16000)[0].numpy(), 16000)
            r = subprocess.run(["whisper-cli", "-m", whisper, "-f", tmp, "-l", "fr", "-nt", "-np"], capture_output=True, text=True, timeout=300)
            if r.returncode:
                raise SystemExit("relecture impossible")
            return r.stdout
        finally:
            if os.path.exists(tmp):
                os.remove(tmp)

    morceaux = []
    for i, texte in enumerate(a_dire, 1):
        meilleur = None
        for graine in GRAINES:
            torch.mps.empty_cache()
            torch.manual_seed(graine)
            son = m.generate(text=texte, language="fr", num_step=32, speed=VITESSE, voice_clone_prompt=voix)[0]
            son = np.asarray(son.cpu() if hasattr(son, "cpu") else son, dtype="float32").reshape(-1)
            son = resserrer(nettoyer(son, m.sampling_rate), m.sampling_rate)
            torch.mps.empty_cache()
            f = fautes(texte, entendre(son)) if whisper else 0
            print(f"passage {i}/{len(a_dire)}, essai {graine} : {f} faute(s), {len(son) / m.sampling_rate:.0f} s", flush=True)
            if meilleur is None or f < meilleur[0]:
                meilleur = (f, son)
            if f == 0:
                break
        # Un seul mot douteux (un nom rare que whisper entend mal) passe ; plus, non.
        if meilleur[0] > 1:
            raise SystemExit(f"passage {i} : des mots manquent après {len(GRAINES)} essais")
        if morceaux:
            morceaux.append(np.zeros(int(m.sampling_rate * 0.2), dtype="float32"))
        morceaux.append(meilleur[1])
    sf.write(sortie, np.concatenate(morceaux), m.sampling_rate)


if __name__ == "__main__":
    main()
