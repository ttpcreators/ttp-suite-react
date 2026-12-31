/**
 * Fabrique les fichiers TTF de Bricolage Grotesque joints aux PDF (brief, bilan) à partir de la police
 * variable du dépôt : jsPDF ne lit qu'une police fixe, une graisse par fichier.
 *
 *   node scripts/police-pdf.mjs
 *
 * Lit `public/fonts/bricolage-grotesque.woff`, applique les axes demandés (opsz : le dessin prévu pour
 * une taille ; wght : la graisse) et écrit `public/fonts/bricolage-*.ttf`. Aucune dépendance.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { inflateSync } from "node:zlib";

const COUPES = [
  { fichier: "bricolage-texte.ttf", opsz: 18, wght: 400 },
  { fichier: "bricolage-titre.ttf", opsz: 60, wght: 400 },
  { fichier: "bricolage-leger.ttf", opsz: 40, wght: 300 },
  { fichier: "bricolage-fin.ttf", opsz: 96, wght: 200 },
];

const woff = readFileSync("public/fonts/bricolage-grotesque.woff");
const T = {};
for (let i = 0; i < woff.readUInt16BE(12); i++) {
  const o = 44 + i * 20;
  const [debut, court, long] = [4, 8, 12].map((k) => woff.readUInt32BE(o + k));
  const brut = woff.subarray(debut, debut + court);
  T[woff.toString("latin1", o, o + 4)] = court < long ? inflateSync(brut) : brut;
}
const nGlyphes = T.maxp.readUInt16BE(4);
const nMetriques = T.hhea.readUInt16BE(34);
const longue = T.head.readInt16BE(50) === 1;
const loca = Array.from({ length: nGlyphes + 1 }, (_, i) => (longue ? T.loca.readUInt32BE(i * 4) : T.loca.readUInt16BE(i * 2) * 2));
const metrique = (g) => {
  const k = Math.min(g, nMetriques - 1);
  return { avance: T.hmtx.readUInt16BE(k * 4), lsb: g < nMetriques ? T.hmtx.readInt16BE(g * 4 + 2) : T.hmtx.readInt16BE(nMetriques * 4 + (g - nMetriques) * 2) };
};
const axes = Array.from({ length: T.fvar.readUInt16BE(8) }, (_, i) => {
  const o = T.fvar.readUInt16BE(4) + i * T.fvar.readUInt16BE(10);
  return { nom: T.fvar.toString("latin1", o, o + 4), min: T.fvar.readInt32BE(o + 4) / 65536, defaut: T.fvar.readInt32BE(o + 8) / 65536, max: T.fvar.readInt32BE(o + 12) / 65536 };
});
if (T.avar) throw new Error("table avar non gérée");

// ── Contours ────────────────────────────────────────────────────────────────
function lireGlyphe(g) {
  const b = T.glyf.subarray(loca[g], loca[g + 1]);
  if (!b.length) return { type: "vide", pts: [] };
  const nc = b.readInt16BE(0);
  let p = 10;
  if (nc < 0) {
    const parts = [];
    for (let suite = true; suite; ) {
      const f = b.readUInt16BE(p), id = b.readUInt16BE(p + 2);
      p += 4;
      if (!(f & 2)) throw new Error("composant posé par points : non géré");
      const [x, y] = f & 1 ? [b.readInt16BE(p), b.readInt16BE(p + 2)] : [b.readInt8(p), b.readInt8(p + 1)];
      p += f & 1 ? 4 : 2;
      const taille = f & 8 ? 2 : f & 0x40 ? 4 : f & 0x80 ? 8 : 0;
      parts.push({ f, id, x, y, echelle: b.subarray(p, p + taille) });
      p += taille;
      suite = !!(f & 0x20);
    }
    return { type: "compose", parts, pts: parts.map((c) => ({ x: c.x, y: c.y })) };
  }
  const fins = Array.from({ length: nc }, (_, i) => b.readUInt16BE(10 + i * 2));
  p = 10 + nc * 2;
  p += 2 + b.readUInt16BE(p);
  const n = nc ? fins[nc - 1] + 1 : 0;
  const drapeaux = [];
  while (drapeaux.length < n) {
    const f = b[p++];
    drapeaux.push(f);
    if (f & 8) for (let r = b[p++]; r > 0; r--) drapeaux.push(f);
  }
  const lire = (court, meme) => {
    let v = 0;
    return drapeaux.map((f) => {
      if (f & court) v += f & meme ? b[p++] : -b[p++];
      else if (!(f & meme)) { v += b.readInt16BE(p); p += 2; }
      return v;
    });
  };
  const xs = lire(2, 16), ys = lire(4, 32);
  return { type: "simple", fins, pts: xs.map((x, i) => ({ x, y: ys[i], sur: drapeaux[i] & 1 })) };
}

// ── Variations (gvar) ───────────────────────────────────────────────────────
const G = T.gvar;
const nAxes = G.readUInt16BE(4), nPartages = G.readUInt16BE(6), oPartages = G.readUInt32BE(8), donnees = G.readUInt32BE(16);
const f2 = (b, o) => b.readInt16BE(o) / 16384;
const partages = Array.from({ length: nPartages }, (_, i) => Array.from({ length: nAxes }, (_, a) => f2(G, oPartages + (i * nAxes + a) * 2)));
const oVar = (g) => donnees + (G.readUInt16BE(14) & 1 ? G.readUInt32BE(20 + g * 4) : G.readUInt16BE(20 + g * 2) * 2);

function lirePoints(b, p) {
  let n = b[p++];
  if (n === 0) return [null, p];
  if (n & 0x80) n = ((n & 0x7f) << 8) | b[p++];
  const pts = [];
  for (let v = 0; pts.length < n; ) {
    const c = b[p++];
    for (let k = (c & 0x7f) + 1; k > 0; k--) {
      if (c & 0x80) { v += b.readUInt16BE(p); p += 2; } else v += b[p++];
      pts.push(v);
    }
  }
  return [pts, p];
}
function lireEcarts(b, p, n) {
  const d = [];
  while (d.length < n) {
    const c = b[p++];
    for (let k = (c & 0x3f) + 1; k > 0; k--) {
      if (c & 0x80) d.push(0);
      else if (c & 0x40) { d.push(b.readInt16BE(p)); p += 2; } else d.push(b.readInt8(p++));
    }
  }
  return [d, p];
}
const poids = (pos, pic, deb, fin) => {
  let s = 1;
  for (let a = 0; a < nAxes; a++) {
    const v = pos[a], k = pic[a];
    if (k === 0) continue;
    const lo = deb ? deb[a] : Math.min(k, 0), hi = fin ? fin[a] : Math.max(k, 0);
    if (v === k) continue;
    if (v <= lo || v >= hi) return 0;
    s *= v < k ? (v - lo) / (k - lo) : (hi - v) / (hi - k);
  }
  return s;
};
/** Points sans écart donné : déduits de leurs voisins sur le même contour (règle « IUP »). */
function completer(pts, fins, ecarts, donnes) {
  let debut = 0;
  for (const fin of fins) {
    const connus = [];
    for (let i = debut; i <= fin; i++) if (donnes[i]) connus.push(i);
    if (connus.length)
      for (let c = 0; c < connus.length; c++) {
        const a = connus[c], z = connus[(c + 1) % connus.length];
        for (let i = a === fin ? debut : a + 1; i !== z; i = i === fin ? debut : i + 1)
          for (const k of ["x", "y"]) {
            const [p1, p2] = [pts[a][k], pts[z][k]], [d1, d2] = [ecarts[a][k], ecarts[z][k]], v = pts[i][k];
            if (p1 === p2) ecarts[i][k] = d1 === d2 ? d1 : 0;
            else if (v <= Math.min(p1, p2)) ecarts[i][k] = p1 < p2 ? d1 : d2;
            else if (v >= Math.max(p1, p2)) ecarts[i][k] = p1 < p2 ? d2 : d1;
            else ecarts[i][k] = d1 + ((v - p1) * (d2 - d1)) / (p2 - p1);
          }
        if (connus.length === 1) break;
      }
    debut = fin + 1;
  }
}
function varier(g, glyphe, pos) {
  const b = G.subarray(oVar(g), oVar(g + 1));
  const n = glyphe.pts.length + 4;
  const total = Array.from({ length: n }, () => ({ x: 0, y: 0 }));
  if (!b.length) return total;
  const compte = b.readUInt16BE(0);
  let p = b.readUInt16BE(2), h = 4, communs = null;
  if (compte & 0x8000) [communs, p] = lirePoints(b, p);
  for (let t = 0; t < (compte & 0xfff); t++) {
    const taille = b.readUInt16BE(h), idx = b.readUInt16BE(h + 2);
    h += 4;
    const tuple = () => { const v = Array.from({ length: nAxes }, (_, a) => f2(b, h + a * 2)); h += nAxes * 2; return v; };
    const pic = idx & 0x8000 ? tuple() : partages[idx & 0xfff];
    const deb = idx & 0x4000 ? tuple() : null, fin = idx & 0x4000 ? tuple() : null;
    const suivant = p + taille;
    const s = poids(pos, pic, deb, fin);
    if (s) {
      let q = p, liste = communs;
      if (idx & 0x2000) [liste, q] = lirePoints(b, q);
      const ids = liste ?? Array.from({ length: n }, (_, i) => i);
      let dx, dy;
      [dx, q] = lireEcarts(b, q, ids.length);
      [dy, q] = lireEcarts(b, q, ids.length);
      const e = Array.from({ length: n }, () => ({ x: 0, y: 0 })), donnes = new Array(n).fill(false);
      ids.forEach((i, k) => { e[i] = { x: dx[k], y: dy[k] }; donnes[i] = true; });
      if (liste && glyphe.type === "simple") completer(glyphe.pts, glyphe.fins, e, donnes);
      e.forEach((d, i) => { total[i].x += d.x * s; total[i].y += d.y * s; });
    }
    p = suivant;
  }
  return total;
}

// ── Écriture ────────────────────────────────────────────────────────────────
const u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff); return b; };
function ecrireSimple(gl, cadre) {
  const drapeaux = [], xs = [], ys = [];
  let px = 0, py = 0;
  for (const pt of gl.pts) {
    let f = pt.sur;
    const un = (d, court, meme, sortie) => {
      if (d === 0) f |= meme;
      else if (Math.abs(d) < 256) { f |= court | (d > 0 ? meme : 0); sortie.push(Buffer.from([Math.abs(d)])); }
      else sortie.push(u16(d));
    };
    un(pt.x - px, 2, 16, xs);
    un(pt.y - py, 4, 32, ys);
    [px, py] = [pt.x, pt.y];
    drapeaux.push(f);
  }
  const f = [];
  for (let i = 0; i < drapeaux.length; ) {
    let k = 1;
    while (k < 256 && drapeaux[i + k] === drapeaux[i]) k++;
    if (k > 1) f.push(drapeaux[i] | 8, k - 1); else f.push(drapeaux[i]);
    i += k;
  }
  return Buffer.concat([u16(gl.fins.length), ...cadre.map(u16), ...gl.fins.map(u16), u16(0), Buffer.from(f), ...xs, ...ys]);
}
const ecrireCompose = (gl, cadre) =>
  Buffer.concat([u16(-1), ...cadre.map(u16), ...gl.parts.flatMap((c, i) => [u16((c.f | 1) & ~0x100), u16(c.id), u16(gl.pts[i].x), u16(gl.pts[i].y), c.echelle])]);

const somme = (b) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + ((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0))) >>> 0; return s; };
const aligner = (b) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b);

for (const c of COUPES) {
  const pos = axes.map((a) => { const v = c[a.nom] ?? a.defaut; return v < a.defaut ? (v - a.defaut) / (a.defaut - a.min) : v > a.defaut ? (v - a.defaut) / (a.max - a.defaut) : 0; });
  const gls = [], mets = [];
  for (let g = 0; g < nGlyphes; g++) {
    const gl = lireGlyphe(g), d = varier(g, gl, pos), n = gl.pts.length, m = metrique(g);
    gl.pts = gl.pts.map((p, i) => ({ ...p, x: Math.round(p.x + d[i].x), y: Math.round(p.y + d[i].y) }));
    gls.push(gl);
    mets.push({ avance: Math.max(0, Math.round(m.avance + d[n + 1].x - d[n].x)), origine: d[n].x });
  }
  const contour = (g, prof = 0) => {
    const gl = gls[g];
    if (gl.type !== "compose" || prof > 5) return gl.pts;
    return gl.parts.flatMap((q, i) => {
      const e = q.echelle, s = (k) => f2(e, k);
      const [a, b2, c2, d2] = e.length === 2 ? [s(0), 0, 0, s(0)] : e.length === 4 ? [s(0), 0, 0, s(2)] : e.length === 8 ? [s(0), s(2), s(4), s(6)] : [1, 0, 0, 1];
      return contour(q.id, prof + 1).map((p) => ({ x: p.x * a + p.y * c2 + gl.pts[i].x, y: p.x * b2 + p.y * d2 + gl.pts[i].y }));
    });
  };
  const morceaux = [], places = [0], hmtx = [];
  gls.forEach((gl, g) => {
    const pts = contour(g);
    const cadre = pts.length ? [Math.floor(Math.min(...pts.map((p) => p.x))), Math.floor(Math.min(...pts.map((p) => p.y))), Math.ceil(Math.max(...pts.map((p) => p.x))), Math.ceil(Math.max(...pts.map((p) => p.y)))] : [0, 0, 0, 0];
    const b = gl.type === "vide" ? Buffer.alloc(0) : aligner(gl.type === "simple" ? ecrireSimple(gl, cadre) : ecrireCompose(gl, cadre));
    morceaux.push(b);
    places.push(places[g] + b.length);
    hmtx.push(u16(mets[g].avance), u16(Math.round(cadre[0] - mets[g].origine)));
  });
  const head = Buffer.from(T.head), hhea = Buffer.from(T.hhea), os2 = Buffer.from(T["OS/2"]);
  head.writeUInt32BE(0, 8);
  head.writeInt16BE(1, 50);
  hhea.writeUInt16BE(nGlyphes, 34);
  os2.writeUInt16BE(c.wght, 4);
  const loc = Buffer.alloc(places.length * 4);
  places.forEach((v, i) => loc.writeUInt32BE(v, i * 4));
  const tables = { "OS/2": os2, cmap: T.cmap, glyf: Buffer.concat(morceaux), head, hhea, hmtx: Buffer.concat(hmtx), loca: loc, maxp: T.maxp, name: T.name, post: T.post };
  const noms = Object.keys(tables).sort(), k = noms.length, puiss = 2 ** Math.floor(Math.log2(k));
  const entete = Buffer.alloc(12 + k * 16);
  entete.writeUInt32BE(0x00010000, 0);
  [k, puiss * 16, Math.log2(puiss), (k - puiss) * 16].forEach((v, i) => entete.writeUInt16BE(v, 4 + i * 2));
  let o = entete.length;
  const corps = noms.map((nom, i) => {
    const b = tables[nom], e = 12 + i * 16;
    entete.write(nom, e, "latin1");
    entete.writeUInt32BE(somme(b), e + 4);
    entete.writeUInt32BE(o, e + 8);
    entete.writeUInt32BE(b.length, e + 12);
    const plein = aligner(b);
    o += plein.length;
    return plein;
  });
  const ttf = Buffer.concat([entete, ...corps]);
  const oHead = entete.readUInt32BE(12 + noms.indexOf("head") * 16 + 8);
  ttf.writeUInt32BE((0xb1b0afba - somme(ttf)) >>> 0, oHead + 8);
  writeFileSync(`public/fonts/${c.fichier}`, ttf);
  console.log(c.fichier, Math.round(ttf.length / 1024), "Ko");
}
