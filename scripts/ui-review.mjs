import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { parseArgs } from "node:util";
import { root, revision, families, journeys, select } from "./ui-references.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    candidate: { type: "string" }, before: { type: "string" },
    matrix: { type: "boolean" }, capture: { type: "boolean" }, help: { type: "boolean" },
  }
});
const usage = `pnpm ui:review [family | id | journey] [--matrix | --capture | --candidate image.png] [--before old.png]
Families — ${families.join(", ")}
Offline journeys — ${journeys.map(item => item.id).join(", ")} (use --matrix)
Use one ID for a supplied image pair. --capture builds offline preview fixtures.
--matrix compares current sizes and themes for one family or ID, including single and multiple Send/Swap.
Output stays in _temp/ui-review. No reference files are written.`;
if (values.help) { console.log(usage); process.exit(0); }
const key = positionals[0];
const items = select(key);
if (positionals.length > 1 || (values.capture && values.candidate) ||
    (values.matrix && (!key || values.candidate || values.before || values.capture)) ||
    (values.before && !values.candidate && !values.capture) ||
    ((values.before || values.candidate) && items.length !== 1)) throw Error(usage);

if (items[0]?.driver && !values.matrix) throw Error(usage);

const out = join(root, "_temp/ui-review");
mkdirSync(out, { recursive: true });
const captures = values.capture || values.matrix
  ? await (await import("../apps/extension/scripts/ui-capture.mjs")).capture(items, out, values.matrix)
  : new Map();

const escape = text => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
function figure(file, label) {
  const data = readFileSync(file);
  if (data.length < 33 || data.subarray(0,8).toString("hex") !== "89504e470d0a1a0a")
    throw Error("Expected PNG — " + file);
  const width = data.readUInt32BE(16), height = data.readUInt32BE(20);
  return `<figure><figcaption>${label} · ${width} × ${height}</figcaption>
    <img alt="${escape(basename(file))}" src="data:image/png;base64,${data.toString("base64")}"></figure>`;
}
const sections = items.map(({ id, family, image, source, why, route, scenario, action }) => {
  const shots = captures.get(id) || [];
  const candidate = values.candidate || shots[0]?.file;
  const archive = image ? figure(image, "Archived example") : "";
  console.log(id, why, image ?? "");
  for (const shot of shots) console.log(shot.file);
  const comparison = values.matrix
    ? `<div class="row">${shots.map(({ file, state, theme, frame }) =>
        figure(file, [state, theme, frame].filter(Boolean).join(" · "))).join("")}</div>
      ${archive ? `<details><summary>Archived example</summary>${archive}</details>` : ""}`
    : `<div class="row" ${values.before ? "data-diff" : ""}>${archive}
      ${values.before ? figure(values.before, "Before") : ""}
      ${candidate ? figure(candidate, values.candidate ? "Candidate" : "Current") : ""}</div>`;
  return `<article id="${escape(id)}"><h2>${escape(id)}</h2><p>${escape(why)}</p>
    ${comparison}
    <footer>${escape(family)} · ${escape(route + "/" + scenario + (action ? " → " + action : ""))}<br>
    ${escape(source.slice(root.length))}</footer></article>`;
});

const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>WalletChan · UI review</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:28px clamp(16px,4vw,64px);background:#141417;color:#fafafa;font:15px/1.45 system-ui}
header{border-bottom:1px solid #39393e;padding-bottom:18px}h1,h2,p,figure{margin:0}
h1{font-size:24px}h2{font-size:18px}p,footer,figcaption{color:#bcbcc6;font-size:13px}
main,.row{display:flex;gap:24px;flex-wrap:wrap;align-items:start}main{gap:36px 24px;padding-top:26px}
article,figure{max-width:100%}article:has(.row>figure:only-child){width:min(360px,100%)}
img,canvas{max-width:100%;height:auto;display:block}figcaption{margin:14px 0 6px;color:#ffc463}
details{margin-top:16px;color:#bcbcc6}summary{cursor:pointer}
footer{margin-top:10px;overflow-wrap:anywhere;max-width:60ch}
</style>
<header><h1>WalletChan · UI review</h1><p>Local fixtures · archived examples from ${escape(revision.slice(0,8))}</p></header>
<main>${sections.join("")}</main>
<script type="module">
for (const row of document.querySelectorAll('[data-diff]')) {
  const images = row.querySelectorAll('img')
  if (images.length !== 3) continue
  const [,before,after] = images
  const caption = document.createElement('figcaption')
  const tile = document.createElement('figure')
  tile.append(caption)
  row.append(tile)
  try {
    await Promise.all([before.decode(), after.decode()])
    const w = before.naturalWidth, h = before.naturalHeight
    if (w !== after.naturalWidth || h !== after.naturalHeight) {
      caption.textContent = 'Pixel comparison needs equal dimensions'
      continue
    }
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    const pixels = image => {
      ctx.clearRect(0,0,w,h)
      ctx.drawImage(image,0,0)
      return ctx.getImageData(0,0,w,h).data
    }
    const a = pixels(before), b = pixels(after), diff = ctx.createImageData(w,h)
    let changed = 0
    for (let i=0; i<a.length; i+=4) {
      if (a[i]===b[i] && a[i+1]===b[i+1] && a[i+2]===b[i+2] && a[i+3]===b[i+3]) continue
      changed++
      diff.data.set([255,178,58,255],i)
    }
    ctx.putImageData(diff,0,0)
    tile.append(canvas)
    caption.textContent = 'Before → candidate · ' + changed.toLocaleString() + ' changed pixels'
  } catch { caption.textContent = 'Could not decode screenshots' }
}
</script></html>`;
const file = join(out, (key || "index") + (values.matrix ? "-matrix" : "") + ".html");
writeFileSync(file, html);
console.log(file);
