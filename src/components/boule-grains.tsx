import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePageActive } from "@/lib/useLive";
import { cn } from "@/lib/utils";

/*
 * La boule de grains de la carte « À valider » (Marc, 30/12/2026, dans l'esprit d'une vidéo qu'il a
 * montrée) : des milliers de points posés sur une boule qui tourne, des plis qui la traversent et où
 * les grains s'amassent. Dessinée par la puce graphique, sans vidéo à charger. Elle s'arrête dès
 * qu'on ne la voit plus, et reste immobile si le téléphone demande moins d'animations.
 */

const GRAINS = 26000;
/** Soixante images par seconde : à vingt-quatre, elle saccadait sur l'iPhone (Marc, 31 déc. 2026). Un écran à 120 en saute une sur deux. */
const PAS = 12;

const SOMMET = `
attribute vec4 a;
uniform float t, taille, force;
varying float v;
vec4 p4(vec4 x){return mod(((x*34.)+1.)*x,289.);}
vec4 inv(vec4 r){return 1.79284291400159-.85373472095314*r;}
float bruit(vec3 p){
  const vec2 C=vec2(1./6.,1./3.);
  vec3 i=floor(p+dot(p,C.yyy)),x0=p-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz),l=1.-g,i1=min(g.xyz,l.zxy),i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx,x2=x0-i2+C.yyy,x3=x0-.5;
  i=mod(i,289.);
  vec4 q=p4(p4(p4(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  vec4 j=q-49.*floor(q/49.),x_=floor(j/7.),y_=floor(j-7.*x_);
  vec4 x=x_*(2./7.)+.5/7.-1.,y=y_*(2./7.)+.5/7.-1.,h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy),b1=vec4(x.zw,y.zw),s0=floor(b0)*2.+1.,s1=floor(b1)*2.+1.,sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy,a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 g0=vec3(a0.xy,h.x),g1=vec3(a0.zw,h.y),g2=vec3(a1.xy,h.z),g3=vec3(a1.zw,h.w);
  vec4 n=inv(vec4(dot(g0,g0),dot(g1,g1),dot(g2,g2),dot(g3,g3)));
  g0*=n.x;g1*=n.y;g2*=n.z;g3*=n.w;
  vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;
  return 42.*dot(m*m,vec4(dot(g0,x0),dot(g1,x1),dot(g2,x2),dot(g3,x3)));
}
// Un pli : la ligne où ce bruit passe par zéro. Les grains proches tombent dessus, les autres s'en approchent.
float pli(vec3 p){return bruit(p*.95+vec3(0.,t*.09,t*.05))+.3*bruit(p*2.1-vec3(t*.06,0.,t*.08));}
vec3 tirer(vec3 p,float c){
  float e=.02,f=pli(p);
  vec3 g=vec3(pli(p+vec3(e,0.,0.)),pli(p+vec3(0.,e,0.)),pli(p+vec3(0.,0.,e)))-f;
  g/=e;g-=p*dot(g,p);
  float n=max(length(g),.25),d=abs(f)/n;
  return normalize(p-sign(f)*g/n*c*(1.-exp(-d/c)));
}
void main(){
  vec3 p=tirer(a.xyz,.17*force);
  // De grandes zones presque vides, d'autres très denses.
  float zone=smoothstep(-.5,.45,bruit(a.xyz*.85+vec3(t*.05,3.,-t*.04)));
  // Quelques grains se détachent du bord, comme de la poussière.
  float poudre=step(.95,a.w);
  p*=1.+poudre*(.02+.15*fract(a.w*917.))*(.6+.4*bruit(p*2.+t*.2));
  float c=cos(t*.11),s=sin(t*.11);
  p.xz=mat2(c,-s,s,c)*p.xz;
  p.yz=mat2(.94,-.34,.34,.94)*p.yz;
  v=mix(.22,.8,smoothstep(-.8,.9,p.z))*mix(.26,1.,zone)*(1.-.4*poudre);
  gl_Position=vec4(p.xy*.83,0.,1.);
  gl_PointSize=taille*(.85+.45*fract(a.w*53.));
}`;

const COULEUR = `
precision mediump float;
uniform vec3 teinte;
varying float v;
void main(){
  vec2 d=gl_PointCoord-.5;
  float o=v*smoothstep(.5,.2,length(d));
  gl_FragColor=vec4(teinte*o,o);
}`;

/** Des points répartis régulièrement sur la boule, un peu bougés pour ne montrer aucune spirale. */
function grains(): Float32Array {
  const x = new Float32Array(GRAINS * 4);
  let graine = 7;
  const hasard = () => ((graine = (graine * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < GRAINS; i++) {
    const y = 1 - (2 * (i + hasard())) / GRAINS;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * 2.399963 + hasard() * 0.5;
    x.set([Math.cos(a) * r, y, Math.sin(a) * r, hasard()], i * 4);
  }
  return x;
}

/** Les grains prennent la couleur du texte autour d'eux : noirs sur un verre clair, blancs sur un verre sombre. */
function couleurDe(el: Element): [number, number, number] {
  const n = getComputedStyle(el).color.match(/^rgba?\((\d+), (\d+), (\d+)/);
  return n ? [+n[1] / 255, +n[2] / 255, +n[3] / 255] : [1, 1, 1];
}

function monter(toile: HTMLCanvasElement) {
  const gl = toile.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return null;
  const programme = gl.createProgram();
  for (const [genre, source] of [[gl.VERTEX_SHADER, SOMMET], [gl.FRAGMENT_SHADER, COULEUR]] as const) {
    const s = gl.createShader(genre);
    if (!s) return null;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
    gl.attachShader(programme, s);
  }
  gl.linkProgram(programme);
  if (!gl.getProgramParameter(programme, gl.LINK_STATUS)) return null;
  gl.useProgram(programme);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, grains(), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(programme, "a");
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const u = (n: string) => gl.getUniformLocation(programme, n);
  const temps = u("t");
  const force = u("force");
  const teinte = u("teinte");
  gl.uniform1f(u("taille"), Math.max(1.2, toile.width / 220));
  gl.viewport(0, 0, toile.width, toile.height);
  return {
    teindre: () => gl.uniform3fv(teinte, couleurDe(toile)),
    dessiner(t: number, f: number) {
      gl.uniform1f(temps, t);
      gl.uniform1f(force, f);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.POINTS, 0, GRAINS);
    },
  };
}

/** `vive` : quelque chose attend, les plis se creusent. `repli` : l'image si la puce graphique refuse. */
export function BouleGrains({ taille, vive, repli, className }: { taille: number; vive?: boolean; repli?: ReactNode; className?: string }) {
  const toile = useRef<HTMLCanvasElement>(null);
  const actif = usePageActive();
  const [sans, setSans] = useState(false);
  const etat = useRef({ vive });
  etat.current = { vive };
  /** Montée une seule fois : quitter la page puis revenir garde la même. */
  const montee = useRef<ReturnType<typeof monter>>(null);
  /** Le temps de l'animation survit à une pause : elle reprend où elle en était. */
  const temps = useRef(18);

  useEffect(() => {
    const el = toile.current;
    if (!el || !actif) return;
    const scene = (montee.current ??= monter(el));
    if (!scene) return setSans(true);
    const calme = window.matchMedia("(prefers-reduced-motion: reduce)");
    let force = etat.current.vive ? 1 : 0.55;
    let image = 0;
    let avant = 0;
    let visible = true;
    const boucle = (maintenant: number) => {
      image = requestAnimationFrame(boucle);
      if (maintenant - avant < PAS) return;
      const ecart = avant ? Math.min(0.1, (maintenant - avant) / 1000) : 0;
      avant = maintenant;
      temps.current += ecart * (etat.current.vive ? 1.7 : 0.8);
      force += ((etat.current.vive ? 1 : 0.55) - force) * 0.05;
      scene.dessiner(temps.current, force);
    };
    const regler = () => {
      cancelAnimationFrame(image);
      avant = 0;
      if (visible && !document.hidden && !calme.matches) image = requestAnimationFrame(boucle);
    };
    const teindre = () => {
      scene.teindre();
      scene.dessiner(temps.current, force);
    };
    teindre();
    regler();
    const theme = new MutationObserver(teindre);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const vue = new IntersectionObserver(([x]) => {
      visible = x.isIntersecting;
      regler();
    });
    vue.observe(el);
    document.addEventListener("visibilitychange", regler);
    calme.addEventListener("change", regler);
    const perdue = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(image);
      setSans(true);
    };
    el.addEventListener("webglcontextlost", perdue);
    return () => {
      cancelAnimationFrame(image);
      vue.disconnect();
      theme.disconnect();
      document.removeEventListener("visibilitychange", regler);
      calme.removeEventListener("change", regler);
      el.removeEventListener("webglcontextlost", perdue);
    };
  }, [actif]);

  if (sans) return <>{repli}</>;
  const points = Math.round(taille * Math.min(3, typeof window === "undefined" ? 2 : window.devicePixelRatio || 2));
  return <canvas ref={toile} aria-hidden width={points} height={points} style={{ width: taille, height: taille }} className={cn("pointer-events-none block", className)} />;
}
