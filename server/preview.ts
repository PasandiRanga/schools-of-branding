import { readFileSync } from "node:fs";
import * as fontkit from "fontkit";
import { Resvg } from "@resvg/resvg-js";
import QRCode from "qrcode";
import type { Row } from "./db.js";
import { numberText, whenText } from "./mail.js";

/**
 * What WhatsApp and other chat apps show under a pass link: a wide picture with the event, the guest and the QR code.
 * They read it from the page itself without running it, so it has to be made here and not in the browser.
 */
const file = (name: string) => new URL(`./preview/${name}`, import.meta.url);
const BLUE = "#0063ba";
const esc = (s: unknown) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const ROOM = 610; // the width beside the QR code
type Weight = 400 | 600 | 700;
const FILES = { 400: ["Poppins_400Regular", "NotoSansSinhala_400Regular"], 600: ["Poppins_600SemiBold", "NotoSansSinhala_600SemiBold"], 700: ["Poppins_700Bold", "NotoSansSinhala_600SemiBold"] };
const opened = new Map<string, fontkit.Font>();
function font(name: string) {
  if (!opened.has(name)) opened.set(name, fontkit.create(readFileSync(file(`${name}.ttf`))) as fontkit.Font);
  return opened.get(name)!;
}
/**
 * One line of text as an outline, 1 unit high per font size, and its width.
 * The picture library places Sinhala vowel signs wrongly, so letters are shaped here and handed to it as plain shapes.
 */
function outline(text: string, weight: Weight) {
  let x = 0, d = "";
  for (const part of text.split(/([\u0d80-\u0dff][\u0d80-\u0dff\u200c\u200d]*)/).filter(Boolean)) {
    const f = font(FILES[weight][/[\u0d80-\u0dff]/.test(part) ? 1 : 0]), k = 1 / f.unitsPerEm, run = f.layout(part);
    run.glyphs.forEach((glyph, i) => {
      const at = run.positions[i];
      // A letter neither font has (an emoji, for example) is left out instead of drawn as an empty box.
      if (glyph.id === 0) return;
      const path = glyph.path.scale(k, -k).translate(x + at.xOffset * k, -at.yOffset * k).toSVG();
      if (path) d += path;
      x += at.xAdvance * k;
    });
  }
  return { d, width: x };
}
const draw = (text: string, weight: Weight, size: number, x: number, y: number, color: string, middle = false) => {
  const o = outline(text, weight);
  return `<path transform="translate(${(middle ? x - (o.width * size) / 2 : x).toFixed(1)} ${y.toFixed(1)}) scale(${size})" d="${o.d}" fill="${color}"/>`;
};
/** Lines of text at the largest size that fits the space beside the QR code. */
function fit(text: string, weight: Weight, size: number, max: number, min: number) {
  const words = text.trim().split(/\s+/).slice(0, 40), wide = (t: string) => outline(t, weight).width;
  for (let s = size; ; s -= 2) {
    const lines: string[] = [];
    for (const w of words) {
      const next = lines.length ? `${lines[lines.length - 1]} ${w}` : w;
      if (lines.length && wide(next) * s <= ROOM) lines[lines.length - 1] = next; else lines.push(w);
    }
    const fits = lines.length <= max && lines.every((l) => wide(l) * s <= ROOM);
    if (!fits && s > min) continue;
    const cut = lines.slice(0, max).map((l, i) => {
      let t = lines.length > max && i === max - 1 ? `${l}…` : l;
      while (t.length > 2 && wide(t) * s > ROOM) t = `${t.replace(/…$/, "").slice(0, -1)}…`;
      return t;
    });
    return { lines: cut, size: s, weight, fits };
  }
}

export async function previewPng(g: Row): Promise<Buffer> {
  const place = g.location || (g.online ? "Online" : "");
  const short = fit(g.title, 600, 60, 1, 46);
  const blocks = [
    { ...(short.fits ? short : fit(g.title, 600, 48, 3, 34)), gap: 0, color: BLUE },
    { ...fit(whenText(g).replace(" · ", ", "), 400, 30, 2, 24), gap: 12, color: BLUE },
    ...(place ? [{ ...fit(place, 400, 30, 2, 24), gap: 2, color: BLUE }] : []),
    { ...fit(g.name, 700, 38, 2, 28), gap: 24, color: "#141b24" },
  ];
  const tall = blocks.reduce((n, b) => n + b.gap + b.lines.length * b.size * 1.25, 0);
  let y = Math.max(138, 345 - tall / 2); // clear of the logo
  const text = blocks.map((b) => {
    y += b.gap;
    return b.lines.map((l) => {
      y += b.size * 1.25;
      return draw(l, b.weight, b.size, 60, y - b.size * 0.3, b.color);
    }).join("");
  }).join("");

  const qr = QRCode.create(g.code, { errorCorrectionLevel: "M" }).modules;
  const dot = Math.floor(350 / qr.size), side = dot * qr.size, left = 935 - Math.floor(side / 2), top = 282 - Math.floor(side / 2);
  let dots = "";
  for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) if (qr.get(r, c)) dots += `M${left + c * dot} ${top + r * dot}h${dot}v${dot}h-${dot}z`;
  const logo = readFileSync(file("logo.png")).toString("base64");
  return new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#f3f0e8"/>
<path d="M0 596C420 640 860 610 1200 470V630H0z" fill="#ffcc00"/><path d="M0 622C440 654 880 636 1200 516V630H0z" fill="${BLUE}"/>
<image x="56" y="40" width="270" height="80" preserveAspectRatio="xMinYMid meet" href="data:image/png;base64,${logo}"/>
${text}
<rect x="720" y="52" width="430" height="500" rx="28" fill="#ddd8cb"/><rect x="720" y="46" width="430" height="500" rx="28" fill="#fff"/>
<path d="${dots}" fill="#000" shape-rendering="crispEdges"/>
${draw(`Register number ${numberText(g.number)}`, 600, 28, 935, 512, BLUE, true)}</svg>`, { font: { loadSystemFonts: false } }).render().asPng();
}

/** The small page chat apps read. `g` is null when the pass doesn't exist or no longer works. */
export function previewPage(origin: string, code: string, g: Row | null) {
  const title = g ? `Entry pass for ${g.name}` : "Schools of Branding";
  const about = g ? `${g.title}. ${whenText(g).replace(" · ", ", ")}. Open to show your QR code at the door.` : "This entry pass isn't valid. Please contact us.";
  const image = g ? `${origin}/api/public/preview/${code}/image` : `${origin}/brand/logo.jpeg`;
  const tag = (k: string, v: string) => `<meta property="${k}" content="${esc(v)}">`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)}</title><meta name="description" content="${esc(about)}">
${tag("og:type", "website")}${tag("og:site_name", "Schools of Branding")}${tag("og:title", title)}${tag("og:description", about)}${tag("og:url", `${origin}/pass/${code}`)}${tag("og:image", image)}
${g ? tag("og:image:type", "image/png") + tag("og:image:width", "1200") + tag("og:image:height", "630") : ""}<meta name="twitter:card" content="summary_large_image">
</head><body><h1>${esc(title)}</h1><p>${esc(about)}</p>${g ? `<img src="${esc(image)}" alt="Entry pass" style="max-width:100%">` : ""}</body></html>`;
}
