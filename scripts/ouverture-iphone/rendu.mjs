// Rend les deux films de l'animation d'ouverture de l'app iPhone (clair et sombre).
// PLAYWRIGHT=<dossier de playwright-core> node scripts/ouverture-iphone/rendu.mjs   (demande ffmpeg)
import { spawn } from "node:child_process";
import { once } from "node:events";
import { build } from "rolldown"; // livré avec Vite

const { chromium } = await import(process.env.PLAYWRIGHT ? `${process.env.PLAYWRIGHT}/index.mjs` : "playwright-core");
const VITESSE = 1.4; // le dessin dure 3,4 s, le film 2,4 s
const [W, H, IMAGES] = [402, 874, 204];
const { output } = await build({ input: "scripts/ouverture-iphone/dessin.ts", write: false, output: { format: "iife", name: "DESSIN" } });

async function rendre(nuit) {
  const fond = nuit ? "#0e0e10" : "#f4f5f7"; // la couleur « Lancement » des Assets
  const nav = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  const page = await (await nav.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3 })).newPage();
  await page.setContent(`<body style="margin:0"><div id="h" style="position:fixed;inset:0;background:${fond}"></div>`);
  await page.addScriptTag({ content: output[0].code });
  await page.evaluate(([W, H, nuit]) => { window.image = window.DESSIN.preparerOuverture(document.getElementById("h"), W, H, nuit); }, [W, H, nuit]);
  // Couleurs marquées sRGB : la première image a exactement la couleur de l'écran de lancement.
  const film = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", "60", "-c:v", "png", "-i", "-",
    "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "12",
    "-refs", "2", "-bf", "0", "-g", "30", "-level", "5.1", // ce que la puce vidéo de tous les iPhone lit sans attendre
    "-bsf:v", "h264_metadata=transfer_characteristics=13:colour_primaries=1:matrix_coefficients=1", "-tag:v", "avc1", "-movflags", "+faststart",
    `ios/App/App/ouverture-${nuit ? "nuit" : "jour"}.mp4`], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = 0; i <= Math.ceil(IMAGES / VITESSE); i++) {
    await page.evaluate((f) => window.image(f), Math.min(IMAGES, i * VITESSE));
    if (!film.stdin.write(await page.screenshot({ type: "png" }))) await once(film.stdin, "drain");
  }
  film.stdin.end();
  await once(film, "close");
  await nav.close();
}

await Promise.all([rendre(false), rendre(true)]);
