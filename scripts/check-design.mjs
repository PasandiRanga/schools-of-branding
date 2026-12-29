// Finds styles that step outside the design system (DESIGN.md). Run with: npm run check:design
import { readdirSync, readFileSync } from "node:fs";
const SHEETS = ["src/styles/system.css", "src/styles/global.css", "src/styles/pages.css", "src/styles/app.css", "src/event/event.css"];
const CSS = [
  [/#(?!fff\b|000\b)[0-9a-f]{3,8}\b/gi, "a colour that isn't a token"],
  [/font-size: [\d.]+(rem|px)/g, "a text size that isn't a token"],
  [/border-radius: (?![02]px)[\d.]+(px|rem)(?! \d)/g, "a corner that isn't a token"],
];
const LOOK = /\bbtn-(primary|accent|outline|soft|quiet|danger)\b/, SIZE = /\bbtn-(sm|md|lg|xl)\b/, KNOWN = /^btn-(sm|md|lg|xl|primary|accent|outline|soft|quiet|danger|block|call)$/;
const wrong = [];
const at = (file, text, i, why) => wrong.push(`${file}:${text.slice(0, i).split("\n").length}  ${why}`);
const tokens = new Set([...readFileSync("src/styles/tokens.css", "utf8").matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1]));
for (const file of SHEETS) {
  const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
  for (const [rule, why] of CSS) for (const m of text.matchAll(rule)) at(file, text, m.index, `${m[0]} is ${why}`);
  const own = new Set([...text.matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
  for (const m of text.matchAll(/var\((--[\w-]+)\)/g)) if (!tokens.has(m[1]) && !own.has(m[1])) at(file, text, m.index, `${m[1]} doesn't exist`);
}
for (const f of readdirSync("src", { recursive: true }).filter((f) => f.endsWith(".tsx"))) {
  const file = `src/${f.replaceAll("\\", "/")}`, text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/className=("[^"]*"|\{`[^`]*`\})/g)) {
    if (!/(?<![\w-])btn /.test(m[1]) || /\$\{(className|s|v|cls)\}|btn-\$\{/.test(m[1])) continue;
    if (!SIZE.test(m[1])) at(file, text, m.index, "a button without a size");
    if (!LOOK.test(m[1])) at(file, text, m.index, "a button without a look");
  }
  for (const m of text.matchAll(/(?<![\w-])btn-[a-z]+\b/g)) if (!KNOWN.test(m[0])) at(file, text, m.index, `${m[0]} doesn't exist`);
}
console.log(wrong.length ? `${wrong.join("\n")}\n\n${wrong.length} to fix. The rules are in DESIGN.md.` : "Everything follows the design system.");
process.exitCode = wrong.length ? 1 : 0;
