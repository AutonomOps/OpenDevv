/**
 * AIMinds export — every artefact leaves the app in the formats people actually use.
 *
 *   window.AIM_EXPORT.formats(kind)            → [{ id, label, ext, note }] for a menu
 *   window.AIM_EXPORT.run(kind, format, input) → Promise<void> (downloads a file, opens print, or copies)
 *
 * kinds and their formats
 *   msg      one answer          md · txt · html · pdf · docx · json · copy
 *   thread   a conversation      md · html · pdf · docx · json
 *   doc      document studio     docx · pdf · md · html · txt
 *   research deep research       docx · pdf · md · html · csv (sources) · bib
 *   slides   deck                pptx · pdf · png (zip) · html · md (outline) · json
 *   site     website             html · zip · json
 *   image    one image           png · jpg · webp · svg
 *   fusion   compare → fusion    md · pdf · docx · html
 *   video    storyboard          md · json · csv
 *
 * Design notes
 *   - HTML/PDF/DOCX/PPTX read the *rendered* DOM (found by `input.el` or `[data-export="…"]`). Visuals are inline-styled
 *     React output, so a DOM clone is a faithful static copy; DOCX/PPTX rasterise visuals and slides to PNG.
 *   - Heavy libraries load on first use from the local application (JSZip, PptxGenJS, html-to-image) and are cached per page.
 *   - Nothing here throws into the UI: every path resolves or rejects with a readable message for the toast.
 * Production (TurboStarter): the same module runs in apps/web; mobile uses expo-sharing with the md/pdf paths.
 */
(function () {
  "use strict";
  const LIB = {
    zip: ["/vendor/jszip.min.js", () => window.JSZip],
    pptx: ["/vendor/pptxgen.bundle.js", () => window.PptxGenJS],
    img: ["/vendor/html-to-image.js", () => window.htmlToImage],
  };
  // Self-hosting: window.AIM_EXPORT_LIB = { zip, pptx, img } (URLs), set before this file loads, replaces any of the three.
  const LIB_OVERRIDE = window.AIM_EXPORT_LIB || {};
  for (const k of Object.keys(LIB)) if (typeof LIB_OVERRIDE[k] === "string" && LIB_OVERRIDE[k]) LIB[k][0] = LIB_OVERRIDE[k];
  const loading = {};
  /** Load a UMD library once; resolves with its global. */
  function lib(key) {
    const [src, get] = LIB[key];
    if (get()) return Promise.resolve(get());
    if (!loading[key]) loading[key] = new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.async = true; s.onload = () => (get() ? res(get()) : rej(new Error(`${key} did not load`))); s.onerror = () => rej(new Error(`Could not load ${key}. Check your connection.`)); document.head.appendChild(s); });
    return loading[key];
  }

  /* ── small helpers ── */
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const xml = (s) => esc(s).replace(/'/g, "&apos;");
  const slug = (s) => String(s || "aiminds").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60) || "aiminds";
  const stamp = () => new Date().toISOString().slice(0, 10);
  let capture = null; // set while exporting to Google Drive: the file goes to Drive instead of a download
  function save(blob, name) {
    if (capture) { const c = capture; capture = null; c(blob, name); return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.rel = "noopener";
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  const text = (s, name, type = "text/plain") => save(new Blob([s], { type: `${type};charset=utf-8` }), name);
  /** Markdown without visual fences, for plain-text formats. */
  const stripVisuals = (md) => String(md || "").replace(/```visual[\s\S]*?```/g, (m) => { try { const v = JSON.parse(m.replace(/```visual|```/g, "")); return `[${v.title || v.type} — visual]`; } catch (_) { return "[visual]"; } });
  const plain = (md) => stripVisuals(md).replace(/^#{1,6}\s*/gm, "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/\*(.+?)\*/g, "$1").replace(/`([^`]+)`/g, "$1").replace(/^\s*[-*]\s+/gm, "• ").replace(/\[(.+?)\]\((.+?)\)/g, "$1 ($2)");
  const fontsHref = "https://fonts.googleapis.com/css2?family=Geist:wght@300..700&family=Geist+Mono:wght@400..600&family=Instrument+Serif&family=Doto:wght@400..800&display=swap";
  /** A standalone, print-ready HTML document around exported markup. */
  function htmlDoc(title, body, { landscape = false, width = 860 } = {}) {
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<link rel="stylesheet" href="${fontsHref}">
<style>:root{--ga-font-ui:'Geist',system-ui,sans-serif;--ga-font-serif:'Instrument Serif',Georgia,serif;--ga-font-mono:'Geist Mono',ui-monospace,monospace;--ga-font-dots:'Doto','Geist Mono',monospace}
*{box-sizing:border-box}html,body{margin:0}body{font:400 15px/1.6 var(--ga-font-ui);color:#1E2633;background:#F4F7FB;-webkit-font-smoothing:antialiased}
main{max-width:${width}px;margin:0 auto;padding:48px 28px 80px}h1,h2,h3{line-height:1.2;letter-spacing:-.01em}h1{font:400 40px/1.1 var(--ga-font-serif)}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid rgba(15,21,34,.1);padding:8px 10px;text-align:left}pre{white-space:pre-wrap}
figure{break-inside:avoid}.am-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:24px;font:450 12px/1 var(--ga-font-ui);color:#5D6778}
@page{size:${landscape ? "landscape" : "auto"};margin:14mm}@media print{body{background:#fff}main{padding:0}.am-slide{break-after:page}}</style></head>
<body><main><div class="am-head"><span>AIMinds</span><span>${stamp()}</span></div>${body}</main></body></html>`;
  }
  /** Clone a rendered node, dropping interactive chrome (buttons, inputs) that means nothing on paper. */
  function cloneClean(el) {
    const c = el.cloneNode(true);
    // 3D icons are live canvases and a cloned canvas is blank: each becomes a PNG of its current frame
    // (app/aiminds-3d.js). Without the 3D layer, or if a canvas cannot be read, the canvas is dropped.
    const live = el.querySelectorAll("canvas[data-aim3d]"), copies = c.querySelectorAll("canvas[data-aim3d]");
    live.forEach((cv, i) => { if (!copies[i]) return; const img = window.AIM_3D ? window.AIM_3D.toImage(cv) : null; if (img) copies[i].replaceWith(img); else copies[i].remove(); });
    c.querySelectorAll("button, input, textarea, select, [data-no-export]").forEach((n) => n.remove());
    return c.outerHTML;
  }
  const find = (input, key) => (input && input.el) || document.querySelector(`[data-export="${key}"]`);
  /** Print a standalone document through a hidden iframe (the browser's "Save as PDF"). */
  function printHtml(html) {
    return new Promise((res) => {
      const f = document.createElement("iframe");
      f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0";
      document.body.appendChild(f);
      const d = f.contentDocument; d.open(); d.write(html); d.close();
      const go = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } finally { setTimeout(() => { f.remove(); res(); }, 1500); } };
      // Wait for webfonts and for every image to decode, so no page prints blank or half-loaded.
      const imgs = Array.from(d.images || []).map((im) => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()));
      Promise.all([d.fonts && d.fonts.ready ? d.fonts.ready.catch(() => {}) : Promise.resolve(), ...imgs]).then(() => setTimeout(go, 200));
    });
  }
  const png = async (el, opts = {}) => { const { bg, ...rest } = opts; return (await lib("img")).toPng(el, { pixelRatio: 2, backgroundColor: bg || "#ffffff", ...rest }); };
  const dataUrlToBytes = (u) => { const b = atob(u.split(",")[1]); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };

  /* ── DOCX: a small, valid WordprocessingML writer (headings, paragraphs, lists, tables, code, images) ── */
  async function docx(title, md, el) {
    const JSZip = await lib("zip");
    const images = [];
    // Rasterise rendered visuals in order so ```visual fences become pictures.
    if (el) for (const fig of el.querySelectorAll("figure")) { try { images.push({ data: await png(fig), w: fig.offsetWidth, h: fig.offsetHeight }); } catch (_) { images.push(null); } }
    let imgIdx = 0;
    const run = (t, rPr = "") => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(t)}</w:t></w:r>`;
    /** Inline markdown: **bold**, *italic*, `code`. */
    const runs = (s) => String(s).split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).filter(Boolean).map((p) => (/^\*\*/.test(p) ? run(p.slice(2, -2), "<w:b/>") : /^\*/.test(p) ? run(p.slice(1, -1), "<w:i/>") : /^`/.test(p) ? run(p.slice(1, -1), '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:shd w:val="clear" w:fill="EEF1F5"/>') : run(p.replace(/\[(.+?)\]\((.+?)\)/g, "$1 ($2)")))).join("");
    const para = (inner, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}${inner}</w:p>`;
    const rels = [];
    const picture = (img) => {
      const id = `rIdImg${rels.length + 1}`, cx = 5486400, cy = Math.round((cx * (img.h || 1)) / (img.w || 1));
      rels.push({ id, target: `media/image${rels.length + 1}.png`, data: img.data });
      return `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${rels.length}" name="Visual ${rels.length}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${rels.length}" name="visual${rels.length}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
    };
    const body = [para(run(title, "<w:b/>"), "Title")];
    const lines = String(md || "").split("\n");
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (/^```visual/.test(l)) { while (i < lines.length && !/^```\s*$/.test(lines[++i] || "")); const img = images[imgIdx++]; if (img) body.push(picture(img)); continue; }
      if (/^```/.test(l)) { const code = []; while (i + 1 < lines.length && !/^```/.test(lines[++i])) code.push(lines[i]); body.push(...code.map((c) => para(run(c || " ", '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="18"/>'), "Code"))); continue; }
      if (/^\|.*\|\s*$/.test(l)) {
        const rows = []; while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) { if (!/^\|\s*:?-{2,}/.test(lines[i])) rows.push(lines[i].trim().slice(1, -1).split("|").map((c) => c.trim())); i++; } i--;
        body.push(`<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/></w:tblPr>${rows.map((r, k) => `<w:tr>${r.map((c) => `<w:tc><w:p>${k === 0 ? run(c, "<w:b/>") : runs(c)}</w:p></w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`);
        continue;
      }
      const h = l.match(/^(#{1,3})\s+(.*)/);
      if (h) { body.push(para(runs(h[2]), `Heading${h[1].length}`)); continue; }
      const li = l.match(/^\s*(?:[-*]|\d+\.)\s+(.*)/);
      if (li) { body.push(para(run("• ") + runs(li[1]), "ListParagraph")); continue; }
      if (/^>\s?/.test(l)) { body.push(para(runs(l.replace(/^>\s?/, "")), "Quote")); continue; }
      if (l.trim()) body.push(para(runs(l)));
    }
    const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"';
    const style = (id, name, rpr, ppr = "") => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:pPr>${ppr}</w:pPr><w:rPr>${rpr}</w:rPr></w:style>`;
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${style("Title", "Title", '<w:b/><w:sz w:val="48"/><w:color w:val="0F1522"/>', '<w:spacing w:after="240"/>')}${style("Heading1", "heading 1", '<w:b/><w:sz w:val="34"/><w:color w:val="0F1522"/>', '<w:spacing w:before="320" w:after="120"/>')}${style("Heading2", "heading 2", '<w:b/><w:sz w:val="28"/><w:color w:val="2F55D4"/>', '<w:spacing w:before="240" w:after="100"/>')}${style("Heading3", "heading 3", '<w:b/><w:sz w:val="24"/>')}${style("ListParagraph", "List Paragraph", "", '<w:ind w:left="360"/>')}${style("Quote", "Quote", '<w:i/><w:color w:val="5D6778"/>', '<w:ind w:left="360"/>')}${style("Code", "Code", '<w:sz w:val="18"/>', '<w:spacing w:after="0"/><w:shd w:val="clear" w:fill="F4F7FB"/>')}<w:style w:type="table" w:styleId="TableGrid"><w:name w:val="Table Grid"/><w:tblPr><w:tblBorders><w:top w:val="single" w:sz="4" w:color="D5DCE6"/><w:bottom w:val="single" w:sz="4" w:color="D5DCE6"/><w:insideH w:val="single" w:sz="4" w:color="D5DCE6"/></w:tblBorders></w:tblPr></w:style></w:styles>`;
    const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134"/></w:sectPr></w:body></w:document>`;
    const zip = new JSZip();
    zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`);
    zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
    zip.file("word/_rels/document.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${rels.map((r) => `<Relationship Id="${r.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${r.target}"/>`).join("")}</Relationships>`);
    zip.file("word/styles.xml", styles);
    zip.file("word/document.xml", doc);
    rels.forEach((r) => zip.file(`word/${r.target}`, dataUrlToBytes(r.data)));
    save(await zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), `${slug(title)}.docx`);
  }

  /* ── Slides ── */
  // The host renders every slide full size (1280 × 720, animations off) into a hidden stage of [data-slide] boxes.
  // Each box is captured as a whole: its first child is a layout-less mount (display: contents), which has no size.
  const slideNodes = (input) => [...(find(input, "slides") || document).querySelectorAll("[data-slide]")];
  /** Every slide as a PNG data URL, exactly as rendered. Fonts are embedded once and reused for all slides. */
  async function slideImages(input, { ratio = 2 } = {}) {
    const nodes = slideNodes(input);
    if (!nodes.length) throw new Error("Open the deck first, then export.");
    const H = await lib("img");
    let fontEmbedCSS;
    try { fontEmbedCSS = H.getFontEmbedCSS ? await H.getFontEmbedCSS(nodes[0]) : undefined; } catch (e) { fontEmbedCSS = undefined; }
    const out = [];
    for (const n of nodes) {
      const w = n.offsetWidth || 1280, h = n.offsetHeight || 720;
      if (w < 10 || h < 10) throw new Error("A slide did not render in time. Try the export again.");
      const url = await H.toPng(n, { pixelRatio: ratio, width: w, height: h, backgroundColor: "#ffffff", ...(fontEmbedCSS != null ? { fontEmbedCSS } : {}) });
      if (!url || url.length < 2000) throw new Error("A slide could not be captured. Try the export again.");
      out.push(url);
    }
    return out;
  }
  /** PowerPoint that looks exactly like the deck: one full-bleed image per slide, with the slide text as notes. */
  async function slidesPptx(input) {
    const imgs = await slideImages(input);
    const Pptx = await lib("pptx");
    const p = new Pptx(); p.layout = "LAYOUT_WIDE"; p.title = input.title || "AIMinds deck"; p.company = "AIMinds";
    imgs.forEach((img, i) => {
      const s = p.addSlide(), sp = (input.specs || input.slides || [])[i], parts = sp ? slideParts(sp) : null;
      s.addImage({ data: img, x: 0, y: 0, w: 13.333, h: 7.5, altText: (parts && parts.title) || `Slide ${i + 1}` });
      if (parts) { const notes = [parts.title, parts.sub, parts.body, ...parts.bullets, parts.notes].filter(Boolean).join("\n"); if (notes) s.addNotes(notes); }
    });
    await p.writeFile({ fileName: `${slug(input.title)}.pptx` });
  }
  /** PDF with one 16:9 page per slide, each page the slide exactly as rendered. */
  async function slidesPdf(input) {
    const imgs = await slideImages(input);
    const pages = imgs.map((u, i) => `<section class="pg"><img src="${u}" alt="Slide ${i + 1}"></section>`).join("");
    await printHtml(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(input.title || "Deck")}</title><style>@page{size:1280px 720px;margin:0}html,body{margin:0;padding:0;background:#fff}.pg{width:1280px;height:720px;overflow:hidden;break-after:page;page-break-after:always}.pg:last-child{break-after:auto;page-break-after:auto}.pg img{display:block;width:1280px;height:720px}@media screen{body{background:#E9EDF3}.pg{margin:0 auto 16px}}</style></head><body>${pages}</body></html>`);
  }
  async function slidesPngZip(input) {
    const imgs = await slideImages(input), JSZip = await lib("zip"), zip = new JSZip();
    imgs.forEach((u, i) => zip.file(`slide-${String(i + 1).padStart(2, "0")}.png`, dataUrlToBytes(u)));
    save(await zip.generateAsync({ type: "blob" }), `${slug(input.title)}-slides.zip`);
  }
  function slidesHtml(input) {
    const nodes = slideNodes(input);
    const body = nodes.map((n) => `<section class="am-slide" style="width:1280px;height:720px;overflow:hidden;border-radius:18px;margin:0 auto 24px;box-shadow:0 30px 60px -40px rgba(10,20,50,.6)">${(n.querySelector("[data-slide-canvas]") || n).innerHTML}</section>`).join("");
    const nav = `<script>/* ← → to move, F for full screen */let i=0;const S=[...document.querySelectorAll('.am-slide')];const fit=()=>S.forEach(s=>{s.style.zoom=Math.min(innerWidth/1320,1)});addEventListener('resize',fit);fit();addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key===' ')i=Math.min(S.length-1,i+1);if(e.key==='ArrowLeft')i=Math.max(0,i-1);if(e.key==='f')document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen();S[i].scrollIntoView({behavior:'smooth',block:'center'})});<\/script>`;
    text(htmlDoc(input.title || "Deck", body + nav, { width: 1320 }), `${slug(input.title)}.html`, "text/html");
  }
  const outline = (input) => `# ${input.title || "Deck"}\n\n${(input.slides || []).map((s, i) => `## ${i + 1}. ${s.title || s.eyebrow || s.type}\n${s.subtitle ? `${s.subtitle}\n` : ""}${JSON.stringify(s.data || {}, null, 0).replace(/[{}"[\]]/g, " ").slice(0, 280)}\n`).join("\n")}`;

  /* ── Websites ── */
  function siteHtml(input) {
    const host = find(input, "site");
    const blocks = host ? [...host.querySelectorAll("[data-block]")].map((n) => (n.querySelector("[data-block-canvas]") || n).innerHTML).join("") : "";
    const fit = `<script>/* Blocks are designed at 1280px; scale to the window. */const r=document.getElementById('am-site');const f=()=>{r.style.zoom=Math.min(innerWidth/1280,1)};addEventListener('resize',f);f();<\/script>`;
    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(input.title || "Website")}</title><link rel="stylesheet" href="${fontsHref}"><style>:root{--ga-font-ui:'Geist',system-ui,sans-serif;--ga-font-serif:'Instrument Serif',Georgia,serif;--ga-font-mono:'Geist Mono',monospace;--ga-font-dots:'Doto',monospace}html,body{margin:0}body{background:#fff}#am-site{width:1280px;margin:0 auto}</style></head><body><div id="am-site">${blocks}</div>${fit}</body></html>`;
  }
  async function siteZip(input) {
    const JSZip = await lib("zip"), zip = new JSZip();
    zip.file("index.html", siteHtml(input));
    zip.file("site.json", JSON.stringify(input.spec || {}, null, 2));
    zip.file("README.md", `# ${input.title || "Website"}\n\nExported from AIMinds on ${stamp()}.\n\n- \`index.html\` is self-contained: open it or deploy the folder to any static host (Vercel, Netlify, S3).\n- \`site.json\` is the block spec. Import it into AIMinds or render it with \`<Visual spec={section} />\` from @workspace/visuals.\n`);
    save(await zip.generateAsync({ type: "blob" }), `${slug(input.title)}-site.zip`);
  }

  /* ── Images ── */
  async function imageAs(input, type) {
    const src = input.src; if (!src) throw new Error("No image to export.");
    if (type === "svg") { const svg = decodeURIComponent(src.split(",")[1] || ""); return text(svg, `${slug(input.title)}.svg`, "image/svg+xml"); }
    const img = new Image(); img.crossOrigin = "anonymous"; img.src = src; await img.decode();
    const c = document.createElement("canvas"); c.width = img.naturalWidth || 1600; c.height = img.naturalHeight || 1600;
    const g = c.getContext("2d"); if (type === "jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); } g.drawImage(img, 0, 0, c.width, c.height);
    await new Promise((res) => c.toBlob((b) => { save(b, `${slug(input.title)}.${type === "jpeg" ? "jpg" : type}`); res(); }, `image/${type}`, 0.92));
  }

  /* ── Catalogue of formats per kind ── */
  const F = (id, label, ext, note = "") => ({ id, label, ext, note });
  const FORMATS = {
    msg: [F("md", "Markdown", ".md"), F("pdf", "PDF", ".pdf", "with visuals"), F("docx", "Word, editable", ".docx", "visuals as images"), F("gdocs", "Google Docs", "", "opens in your Drive"), F("html", "Web page", ".html"), F("txt", "Plain text", ".txt"), F("json", "JSON", ".json"), F("copy", "Copy as Markdown", "")],
    thread: [F("md", "Markdown", ".md"), F("pdf", "PDF", ".pdf"), F("docx", "Word", ".docx"), F("html", "Web page", ".html"), F("json", "JSON", ".json", "re-importable")],
    doc: [F("docx", "Word, editable", ".docx", "styles, lists, tables"), F("gdocs", "Google Docs", "", "opens in your Drive"), F("pdf", "PDF", ".pdf"), F("md", "Markdown", ".md"), F("html", "Web page", ".html"), F("txt", "Plain text", ".txt")],
    research: [F("docx", "Word, editable", ".docx"), F("gdocs", "Google Docs", "", "opens in your Drive"), F("pdf", "PDF", ".pdf"), F("md", "Markdown", ".md"), F("html", "Web page", ".html"), F("csv", "Sources", ".csv"), F("bib", "Citations", ".bib")],
    fusion: [F("md", "Markdown", ".md"), F("pdf", "PDF", ".pdf"), F("docx", "Word", ".docx"), F("html", "Web page", ".html")],
    slides: [F("pptx", "PowerPoint", ".pptx", "looks exactly like the deck"), F("pptx-edit", "PowerPoint, editable", ".pptx", "native text, shapes and charts"), F("gslides", "Google Slides", "", "opens in your Drive"), F("pdf", "PDF", ".pdf", "one slide per page"), F("png", "Images", ".zip"), F("html", "Presentable web page", ".html"), F("md", "Outline", ".md"), F("json", "Deck spec", ".json")],
    site: [F("html", "Single page", ".html"), F("zip", "Site folder", ".zip", "deploy anywhere"), F("json", "Block spec", ".json")],
    image: [F("png", "PNG", ".png"), F("jpeg", "JPG", ".jpg"), F("webp", "WebP", ".webp"), F("svg", "SVG", ".svg", "vector")],
    video: [F("md", "Shot list", ".md"), F("csv", "Shot list", ".csv"), F("json", "Storyboard", ".json")],
  };

  async function run(kind, fmt, input = {}) {
    const title = input.title || "AIMinds";
    const md = input.markdown || "";
    const name = (ext) => `${slug(title)}.${ext}`;
    switch (`${kind}:${fmt}`) {
      case "msg:copy": await navigator.clipboard.writeText(md); return;
      case "msg:md": case "thread:md": case "doc:md": case "research:md": case "fusion:md": return text(md, name("md"), "text/markdown");
      case "msg:txt": case "doc:txt": return text(plain(md), name("txt"));
      case "msg:json": case "thread:json": return text(JSON.stringify(input.json ?? { title, markdown: md, exportedAt: new Date().toISOString() }, null, 2), name("json"), "application/json");
      case "msg:html": case "thread:html": case "doc:html": case "research:html": case "fusion:html": { const el = find(input, kind); return text(htmlDoc(title, el ? cloneClean(el) : (window.AIM_ENGINE ? window.AIM_ENGINE.md(stripVisuals(md)) : esc(md))), name("html"), "text/html"); }
      case "msg:pdf": case "thread:pdf": case "doc:pdf": case "research:pdf": case "fusion:pdf": { const el = find(input, kind); return printHtml(htmlDoc(title, el ? cloneClean(el) : esc(md))); }
      case "msg:docx": case "thread:docx": case "doc:docx": case "research:docx": case "fusion:docx": return docx(title, md, find(input, kind));
      case "research:csv": return text(["n,title,url", ...(input.sources || []).map((s, i) => `${i + 1},"${String(s.title || "").replace(/"/g, '""')}",${s.url || ""}`)].join("\n"), name("csv"), "text/csv");
      case "research:bib": return text((input.sources || []).map((s, i) => `@misc{src${i + 1},\n  title = {${s.title || ""}},\n  howpublished = {\\url{${s.url || ""}}},\n  note = {Accessed ${stamp()}}\n}`).join("\n\n"), name("bib"), "application/x-bibtex");
      case "slides:pptx": return slidesPptx({ ...input, title });
      case "slides:pptx-edit": return slidesPptxEditable({ ...input, title });
      case "slides:gslides": return toGoogle("slides", title, () => slidesPptxEditable({ ...input, title }));
      case "doc:gdocs": case "research:gdocs": case "msg:gdocs": return toGoogle("docs", title, () => docx(title, md, find(input, kind)));
      case "slides:pdf": return slidesPdf({ ...input, title });
      case "slides:png": return slidesPngZip({ ...input, title });
      case "slides:html": return slidesHtml({ ...input, title });
      case "slides:md": return text(outline({ ...input, title }), name("md"), "text/markdown");
      case "slides:json": return text(JSON.stringify({ title, slides: input.slides || [] }, null, 2), name("json"), "application/json");
      case "site:html": return text(siteHtml({ ...input, title }), name("html"), "text/html");
      case "site:zip": return siteZip({ ...input, title });
      case "site:json": return text(JSON.stringify(input.spec || {}, null, 2), name("json"), "application/json");
      case "image:png": return imageAs({ ...input, title }, "png");
      case "image:jpeg": return imageAs({ ...input, title }, "jpeg");
      case "image:webp": return imageAs({ ...input, title }, "webp");
      case "image:svg": return imageAs({ ...input, title }, "svg");
      case "video:md": return text(`# ${title}\n\n${(input.shots || []).map((s, i) => `## Shot ${i + 1} · ${s.seconds || ""}s\n${s.text || s.description || ""}\nCamera: ${s.camera || s.move || "—"}\n`).join("\n")}`, name("md"), "text/markdown");
      case "video:csv": return text(["shot,seconds,description,camera", ...(input.shots || []).map((s, i) => `${i + 1},${s.seconds || ""},"${String(s.text || s.description || "").replace(/"/g, '""')}","${s.camera || s.move || ""}"`)].join("\n"), name("csv"), "text/csv");
      case "video:json": return text(JSON.stringify(input.json || { title, shots: input.shots || [] }, null, 2), name("json"), "application/json");
      default: throw new Error(`${fmt} export is not available for ${kind}.`);
    }
  }


  /* ── Editable PowerPoint: native text boxes, bullet lists, stat tiles and charts (not screenshots) ── */
  function slideParts(sp) {
    // Slide specs keep title / eyebrow / subtitle on the spec and the content in spec.data; read both.
    const d = { ...((sp && typeof sp === "object") ? sp : {}), ...((sp && sp.data && typeof sp.data === "object") ? sp.data : {}) }, pick = (...k) => { for (const x of k) if (d[x] != null && d[x] !== "" && typeof d[x] !== "object") return d[x]; return ""; };
    const list = [d.bullets, d.points, d.items, d.takeaways, d.steps, d.cards, d.features, d.columns, d.rows].find((v) => Array.isArray(v) && v.length) || [];
    const bullets = list.map((x) => (typeof x === "string" ? x : Array.isArray(x) ? x.join(" · ") : [x.title || x.label || x.name || x.value || x.heading, x.text || x.desc || x.body || x.detail || x.caption].filter(Boolean).join(" — "))).filter(Boolean).slice(0, 8);
    const stats = (d.stats || d.metrics || d.kpis || d.numbers || []).map((x) => ({ v: String(x.value != null ? x.value : x.v || ""), l: String(x.label || x.l || x.caption || "") })).filter((x) => x.v).slice(0, 4);
    const ch = d.chart || (d.labels && d.values ? d : d.data && d.data.labels && d.data.values ? d.data : null);
    return { title: String(pick("title", "heading", "headline", "name")), sub: String(pick("subtitle", "kicker", "eyebrow", "lede", "subhead", "tagline")), body: String(pick("body", "text", "summary", "description")), quote: String(pick("quote")), who: String(pick("author", "attribution", "by")), bullets, stats, chart: ch && Array.isArray(ch.labels) && Array.isArray(ch.values) ? ch : null, notes: String((sp && sp.notes) || d.notes || d.speakerNotes || "") };
  }
  async function slidesPptxEditable(input) {
    const P = await lib("pptx"), pptx = new P();
    pptx.layout = "LAYOUT_WIDE"; pptx.title = input.title || "AIMinds deck"; pptx.company = "AIMinds";
    // Colours and type follow the deck's design system when it has one (specs arrive themed from the host).
    const specs = input.specs || input.slides || [], D = window.AIM_DESIGN, dsId = (specs.find((sp) => sp && sp.ds) || {}).ds, sys = D && dsId ? D.system(dsId) : null;
    const hx = (c, f) => (/^#[0-9a-f]{6}$/i.test(String(c || "")) ? String(c).slice(1).toUpperCase() : f);
    const INK = hx(sys && sys.c.ink, "0F1522"), MUTE = hx(sys && sys.c.mute, "5D6778"), BLUE = hx(sys && sys.c.accent, "2F6FEB"), PAPER = hx(sys && sys.c.bg, "FFFFFF"), NAVY = sys && sys.mode === "dark" ? hx(sys.c.surface, "0B1738") : hx(sys && sys.c.accentDeep, "0B1738");
    const FONT = (sys && sys.font && sys.font.body) || "Helvetica Neue", HEAD = (sys && sys.font && sys.font.display) || FONT;
    specs.forEach((sp, i) => {
      const p = slideParts(sp), s = pptx.addSlide(), cover = i === 0;
      s.background = { color: cover ? NAVY : PAPER };
      if (cover) {
        if (p.sub) s.addText(p.sub.toUpperCase(), { x: 0.8, y: 2.0, w: 11.7, h: 0.4, fontFace: FONT, fontSize: 14, color: "9BE8FF", bold: true, charSpacing: 2 });
        s.addText(p.title || input.title, { x: 0.8, y: 2.5, w: 11.7, h: 1.8, fontFace: HEAD, fontSize: 48, bold: true, color: "FFFFFF", valign: "top", fit: "shrink" });
        if (p.body) s.addText(p.body, { x: 0.8, y: 4.4, w: 10.5, h: 1.2, fontFace: FONT, fontSize: 20, color: "D6E4FF", valign: "top", fit: "shrink" });
      } else {
        s.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.16, h: 7.5, fill: { color: BLUE } });
        if (p.sub) s.addText(p.sub.toUpperCase(), { x: 0.7, y: 0.45, w: 11.9, h: 0.35, fontFace: FONT, fontSize: 12, bold: true, color: BLUE, charSpacing: 2 });
        s.addText(p.title || p.sub || `Slide ${i + 1}`, { x: 0.7, y: 0.8, w: 11.9, h: 1.0, fontFace: HEAD, fontSize: 32, bold: true, color: INK, fit: "shrink" });
        let y = 2.0;
        if (p.stats.length) { const w = 11.9 / p.stats.length; p.stats.forEach((st, j) => { s.addShape(pptx.ShapeType.roundRect, { x: 0.7 + j * w, y, w: w - 0.25, h: 1.7, fill: { color: "EEF3F8" }, line: { color: "EEF3F8" }, rectRadius: 0.12 }); s.addText(st.v, { x: 0.85 + j * w, y: y + 0.15, w: w - 0.55, h: 0.9, fontFace: FONT, fontSize: 34, bold: true, color: BLUE, fit: "shrink" }); s.addText(st.l, { x: 0.85 + j * w, y: y + 1.05, w: w - 0.55, h: 0.5, fontFace: FONT, fontSize: 13, color: MUTE, fit: "shrink" }); }); y += 2.0; }
        if (p.chart) { const type = /line|trend|area/i.test(p.chart.type || "") ? pptx.ChartType.line : pptx.ChartType.bar; s.addChart(type, [{ name: p.chart.unit || p.title || "Series", labels: p.chart.labels.map(String), values: p.chart.values.map(Number) }], { x: 0.7, y, w: p.bullets.length ? 7.2 : 11.9, h: Math.max(2.4, 6.9 - y), chartColors: [BLUE], catAxisLabelFontSize: 11, valAxisLabelFontSize: 11, showLegend: false, lineSize: 3, barGapWidthPct: 60 }); }
        if (p.quote) s.addText(`“${p.quote}”`, { x: 0.9, y, w: 11.5, h: 2.6, fontFace: "Georgia", fontSize: 30, italic: true, color: INK, valign: "top", fit: "shrink" });
        if (p.who) s.addText(`— ${p.who}`, { x: 0.9, y: y + 2.7, w: 11.5, h: 0.5, fontFace: FONT, fontSize: 16, color: MUTE });
        const bx = p.chart ? 8.2 : 0.7, bw = p.chart ? 4.4 : 11.9;
        if (p.bullets.length) s.addText(p.bullets.map((b) => ({ text: b, options: { bullet: { indent: 18 }, paraSpaceAfter: 8 } })), { x: bx, y, w: bw, h: Math.max(1.5, 6.9 - y), fontFace: FONT, fontSize: p.bullets.length > 5 ? 16 : 19, color: INK, valign: "top", fit: "shrink" });
        else if (p.body && !p.quote) s.addText(p.body, { x: bx, y, w: bw, h: Math.max(1.5, 6.9 - y), fontFace: FONT, fontSize: 18, color: INK, valign: "top", fit: "shrink" });
        s.addText(`${i + 1}`, { x: 12.3, y: 6.95, w: 0.6, h: 0.35, fontFace: FONT, fontSize: 10, color: "98A2B3", align: "right" });
      }
      if (p.notes) s.addNotes(p.notes);
    });
    const blob = await pptx.write({ outputType: "blob" });
    save(blob, `${slug(input.title)}.pptx`);
  }

  /* ── Google Slides / Docs: upload the editable file to Drive with conversion (Google Identity Services) ── */
  const GKEY = "aiminds:google:clientId";
  const google = {
    clientId: () => { try { return localStorage.getItem(GKEY) || ""; } catch (_) { return ""; } },
    setClientId: (v) => { try { localStorage.setItem(GKEY, String(v || "").trim()); } catch (_) { /* quota */ } },
    script: null,
    load() { return google.script || (google.script = new Promise((res, rej) => { if (window.google && window.google.accounts) { res(); return; } const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.onload = () => res(); s.onerror = () => { google.script = null; rej(new Error("Couldn't load Google sign-in.")); }; document.head.appendChild(s); })); },
    async token() { await google.load(); return new Promise((res, rej) => { const tc = window.google.accounts.oauth2.initTokenClient({ client_id: google.clientId(), scope: "https://www.googleapis.com/auth/drive.file", callback: (r) => (r && r.access_token ? res(r.access_token) : rej(new Error((r && r.error) || "Google sign-in was cancelled."))) }); tc.requestAccessToken(); }); },
    async upload(blob, name, target) {
      const tok = await google.token(), form = new FormData();
      form.append("metadata", new Blob([JSON.stringify({ name, mimeType: target === "slides" ? "application/vnd.google-apps.presentation" : "application/vnd.google-apps.document" })], { type: "application/json" }));
      form.append("file", blob);
      const r = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", { method: "POST", redirect: "error", headers: { Authorization: `Bearer ${tok}` }, body: form });
      if (!r.ok) throw new Error(`Google Drive refused the upload (${r.status}).`);
      const j = await r.json(); window.open(j.webViewLink, "_blank", "noopener"); return j;
    },
  };
  /** Build the editable file, then send it to Drive. Without a client ID the caller gets NEEDS_GOOGLE_SETUP. */
  async function toGoogle(target, title, build) {
    if (!google.clientId()) { const e = new Error("NEEDS_GOOGLE_SETUP"); e.target = target; throw e; }
    const file = await new Promise((res, rej) => { capture = (blob, name) => res({ blob, name }); Promise.resolve(build()).catch((err) => { capture = null; rej(err); }); });
    return google.upload(file.blob, title || file.name.replace(/\.[a-z]+$/, ""), target);
  }

  window.AIM_EXPORT = { formats: (kind) => FORMATS[kind] || [], run, plain, stripVisuals, google, slidesPptxEditable, slideImages };
})();
