/**
 * OpenDevv-v0/workspace/preview.ts
 *
 * Live preview. buildPreview() inlines a workspace's HTML, CSS and JS into one document and injects BRIDGE, which
 * forwards console output, errors and dialogs to the host and gives agents click/type/read/snapshot helpers.
 * PreviewHost owns the sandboxed iframe and the message protocol.
 */
import { dirOf, normPath } from './paths';

/* ================================================================ preview */
/**
 * Bridge injected into every preview: console and error capture, dialog stand-ins and helpers the evaluator drives.
 * The frame is sandboxed without allow-modals (a real modal would stop the page and every check driving it), so the
 * browser answers alert, confirm, prompt and print by itself and tells nobody: confirm false, prompt null. A Delete
 * button behind confirm() then looks broken to an agent while its code is right.
 *
 * While a script the host sent (run_in_preview) runs, the stand-ins answer for the agent the same way every time:
 * confirm true, prompt its default value, or what __opendevv.answer queued in that script. Timers that fire while a
 * script runs count as the script's, the page's own included: the bridge cannot tell them apart. The page keeps each
 * running script by its id, and drops it when it settles, when the host gives up on it after its time limit (an abort
 * message), or a second after that limit if the message never comes; with none left, dialogs are the page's own again.
 *
 * A person's click or key press never gets those answers, nor does a page that asks on its own (load, timers): the
 * person and the agent share this frame, and a person who clicks Delete must not have it confirmed for them. The
 * bridge counts trusted pointer, mouse, key and touch presses in the capture phase, before the page's own handlers;
 * the agent's helpers dispatch untrusted events. From the first trusted press after a script started, that script's
 * dialogs are a person's. Outside a script, a dialog within 5 seconds of one is labelled a person's, a later one the
 * page's own. The browser's user activation cannot tell: it lasts about 5 seconds, so a script that starts just after
 * a person's click would pass for theirs. Those dialogs get the answer the sandboxed browser gives (confirm false,
 * prompt null), returned without calling it, which would only print an error in its console, and a note in the page
 * says what was asked and that the answer was Cancel.
 *
 * Every dialog goes to the host as a record, apart from the console, so a page's console.warn cannot pass for one. A
 * script's queued answers that no dialog used are reported when it ends.
 *
 * The agent's type() focuses its field only when the frame can take focus: the browser refuses focus to a frame a person
 * has not clicked into, and printed each refusal ("Permissions policy violation: focus-without-user-activation") in
 * OpenDevv's console, 51 times in one replayed run. The field gets its value and input events either way. A key() that
 * names no element goes to the focused one while the frame has focus, else to the field the last type() filled: without
 * focus, an agent's Enter after typing went to the page's body, past the field's own handlers.
 *
 * A stylesheet link whose file the workspace lacks has no address (buildPreview), so it never fails on its own: once the
 * page is parsed the bridge fires its error event, as the browser would for a missing file, and the page's onerror
 * fallback runs.
 *
 * An error line names the workspace file the error came from when buildPreview inlined that file (inlineScript), with
 * the file's own line number. The frame writes the page into itself with document.write, so the browser puts "Failed
 * to execute 'write' on 'Document'" before a script's syntax error; the line leaves that out, as the page never called
 * document.write.
 */
export const BRIDGE = `(function(){
try{window.localStorage.getItem('__opendevv')}catch(e){var mk=function(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}};try{Object.defineProperty(window,'localStorage',{value:mk(),configurable:true});Object.defineProperty(window,'sessionStorage',{value:mk(),configurable:true})}catch(_){}}
var ticket=location.hash.slice(1);
var P=function(m){try{m.__opendevv=1;m.ticket=ticket;parent.postMessage(m,'*')}catch(e){}};
var fmt=function(a){try{return typeof a==='string'?a:(a instanceof Error?a.message:JSON.stringify(a))}catch(e){return String(a)}};
['log','info','warn','error'].forEach(function(l){var o=console[l];console[l]=function(){P({kind:'console',level:l,text:[].map.call(arguments,fmt).join(' ').slice(0,500)});o.apply(console,arguments)}});
addEventListener('error',function(e){var f=String(e.filename||'');if(/^[a-z][a-z0-9+.-]*:/i.test(f))f='';else try{f=decodeURI(f)}catch(x){}P({kind:'console',level:'error',text:String(e.message||'Error').replace("Failed to execute 'write' on 'Document': ",'')+(e.lineno?' ('+(f?f+' ':'')+'line '+e.lineno+')':'')})});
addEventListener('unhandledrejection',function(e){P({kind:'console',level:'error',text:'Unhandled rejection: '+fmt(e.reason&&e.reason.message||e.reason)})});
var scripts={},args=function(a){return [].slice.call(a,0,2).map(function(v){return String(v).slice(0,200)})};
var said=function(name,a,answer,how){P({kind:'dialog',dialog:name,args:args(a),answer:answer,how:how})};
var inputs=0,lastInput=0;
['pointerdown','mousedown','click','keydown','touchstart'].forEach(function(t){addEventListener(t,function(e){if(e.isTrusted){inputs++;lastInput=Date.now()}},true)});
var end=function(id){var s=scripts[id];if(!s)return;delete scripts[id];var left=s.queue.confirm.map(function(a){return 'confirm '+a}).concat(s.queue.prompt.map(function(a){return 'prompt '+(a===null?'null':JSON.stringify(a))}));if(left.length)P({kind:'dialog',dialog:'unused',args:left,answer:null,how:'queued'})};
var current=function(){var s=null,now=Date.now();for(var id in scripts){if(scripts[id].until<now)end(id);else s=scripts[id]}return s};
var how=function(s){return s?(inputs>s.inputs?'person':'auto'):Date.now()-lastInput<5000?'person':'browser'};
var noteT,note=function(text){try{var n=document.getElementById('__opendevv-note');if(!n){n=document.createElement('div');n.id='__opendevv-note';n.setAttribute('role','status');n.style.cssText='position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;padding:10px 14px;border-radius:10px;background:#111827;color:#f9fafb;font:13px/1.45 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.28);pointer-events:none'}n.textContent=text;document.documentElement.appendChild(n);clearTimeout(noteT);noteT=setTimeout(function(){n.remove()},8000)}catch(e){}};
var own=function(name,a){var q='"'+String(a.length?a[0]:'').slice(0,120)+'"';note(name==='alert'?'This page said '+q+'. Dialogs cannot open in the preview.':name==='print'?'This page asked to print. Printing is not available in the preview.':'This page asked '+q+'. Dialogs cannot open in the preview, so the answer was Cancel.');return name==='confirm'?false:name==='prompt'?null:undefined};
var answerOf=function(v){var t=typeof v==='string'?v.trim().toLowerCase():'';if(v===true||v===false)return['confirm',v];if(t==='true'||t==='false')return['confirm',t==='true'];if(v===null||typeof v==='string'||typeof v==='number')return['prompt',v===null?null:String(v)];
 if(v&&typeof v==='object'&&!Array.isArray(v)){if('confirm' in v){var c=answerOf(v.confirm);if(c[0]==='confirm')return c}else if('prompt' in v&&(v.prompt===null||typeof v.prompt==='string'||typeof v.prompt==='number'))return['prompt',v.prompt===null?null:String(v.prompt)]}
 throw new Error('answer() takes true or false for confirm, text or null for prompt, or {confirm: false} or {prompt: "text"}; it got '+fmt(v))};
window.alert=function(){var h=how(current());if(h!=='auto')own('alert',arguments);said('alert',arguments,null,h)};
window.print=function(){var h=how(current());if(h!=='auto')own('print',arguments);said('print',arguments,null,h)};
window.confirm=function(){var s=current(),h=how(s),a;if(h!=='auto')a=own('confirm',arguments);else if(s.queue.confirm.length){a=s.queue.confirm.shift();h='queued'}else a=true;said('confirm',arguments,a,h);return a};
window.prompt=function(m,d){var s=current(),h=how(s),a;if(h!=='auto')a=own('prompt',arguments);else if(s.queue.prompt.length){a=s.queue.prompt.shift();h='queued'}else a=String(d===undefined?'':d);said('prompt',arguments,a,h);return a};
var el=function(s){var n=typeof s==='string'?document.querySelector(s):s;if(!n)throw new Error('No element matches '+s);return n};
var focusable=function(){try{return document.hasFocus()||!!(navigator.userActivation&&navigator.userActivation.isActive)}catch(e){return true}};
var typed=null;
window.__opendevv={
 flash:function(n){try{var r=n.getBoundingClientRect(),d=document.createElement('div');d.style.cssText='position:fixed;left:'+(r.left-4)+'px;top:'+(r.top-4)+'px;width:'+(r.width+8)+'px;height:'+(r.height+8)+'px;border:2px solid #0FA6A8;border-radius:10px;box-shadow:0 0 0 6px rgba(15,166,168,.18);pointer-events:none;z-index:2147483647;transition:opacity .5s';document.documentElement.appendChild(d);setTimeout(function(){d.style.opacity='0';setTimeout(function(){d.remove()},500)},650)}catch(e){}},
 click:function(s){var n=el(s);this.flash(n);n.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));n.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));n.click();return true},
 type:function(s,t){var n=el(s);typed=n;this.flash(n);if(focusable())n.focus();var d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(n),'value');if(d&&d.set)d.set.call(n,t);else n.value=t;n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));return true},
 key:function(k,s){var a=document.activeElement,n=s?el(s):focusable()&&a&&a!==document.body?a:typed&&typed.isConnected?typed:a||document.body;['keydown','keypress','keyup'].forEach(function(t){n.dispatchEvent(new KeyboardEvent(t,{key:k,code:k,bubbles:true}))});return true},
 text:function(s){var n=s?el(s):document.body;return (n.innerText||n.value||'').trim().slice(0,3000)},
 all:function(s){return [].map.call(document.querySelectorAll(s),function(n){return (n.innerText||n.value||n.getAttribute('aria-label')||'').trim().slice(0,80)})},
 exists:function(s){return !!document.querySelector(s)},
 wait:function(ms){return new Promise(function(r){setTimeout(r,ms||300)})},
 answer:function(){var add=[].map.call(arguments,answerOf),s=current();if(!s)return 0;add.forEach(function(e){s.queue[e[0]].push(e[1])});return s.queue.confirm.length+s.queue.prompt.length},
 snapshot:function(){var q=function(s){return [].slice.call(document.querySelectorAll(s))};var lab=function(n){return (n.innerText||n.value||n.placeholder||n.getAttribute('aria-label')||n.id||n.className||'').toString().trim().slice(0,40)};
  return {title:document.title,headings:q('h1,h2,h3').slice(0,12).map(lab),buttons:q('button,[role=button],input[type=button],input[type=submit]').slice(0,30).map(lab),inputs:q('input:not([type=button]):not([type=submit]),textarea,select').slice(0,20).map(function(n){return (n.type||n.tagName.toLowerCase())+':'+lab(n)}),links:q('a[href]').length,canvas:q('canvas').length,images:q('img,svg').length,elements:q('*').length,text:(document.body&&document.body.innerText||'').trim().slice(0,1500),viewport:innerWidth+'x'+innerHeight,scrollHeight:document.documentElement.scrollHeight}}
};
addEventListener('message',function(e){var d=e.data;if(e.source!==parent||!d||d.ticket!==ticket)return;if(d.__opendevvAbort){end(d.id);return}if(!d.__opendevvEval)return;var AF=Object.getPrototypeOf(async function(){}).constructor;scripts[d.id]={inputs:inputs,until:Date.now()+(Number(d.timeout)||15000)+1000,queue:{confirm:[],prompt:[]}};var done=function(ok,r){end(d.id);P({kind:'eval',id:d.id,ok:ok,result:r})};Promise.resolve().then(function(){return new AF(d.script)()}).then(function(r){done(true,fmt(r===undefined?null:r))},function(err){done(false,String(err&&err.message||err))})});
addEventListener('DOMContentLoaded',function(){try{[].forEach.call(document.querySelectorAll('link[data-missing]'),function(l){l.dispatchEvent(new Event('error'))})}catch(e){}});
addEventListener('load',function(){P({kind:'ready',title:document.title})});
})();`;

/** A dialog the page opened (alert, confirm, prompt or print) and how the bridge answered it. */
export interface PreviewDialog {
  /** unused: the answers a script queued that no dialog used, listed in `args`. */
  dialog: 'alert' | 'confirm' | 'prompt' | 'print' | 'unused';
  /** The call's arguments as text: the message, and a prompt's default value. */
  args: string[];
  /** confirm's true or false, prompt's text or null; null for alert and print. */
  answer: boolean | string | null;
  /**
   * auto: answered for an agent's script with the stand-in's own answer; queued: with an answer the script queued;
   * browser: no agent's script was running, so the browser answered; person: a person's click or key press, so the
   * browser answered.
   */
  how: 'auto' | 'queued' | 'browser' | 'person';
  at: number;
  seq: number;
}

const DIALOGS = ['alert', 'confirm', 'prompt', 'print', 'unused'];
const ANSWERS = ['auto', 'queued', 'browser', 'person'];
const WHY: Record<string, string> = { browser: "not during an agent's script", person: "a person's click or key press" };

/** A dialog record from the page, checked field by field: the page's own scripts share the bridge's window. */
export function dialogEntry(d: any): PreviewDialog | null {
  if (!DIALOGS.includes(d?.dialog) || !ANSWERS.includes(d.how)) return null;
  const args = Array.isArray(d.args) ? d.args.slice(0, d.dialog === 'unused' ? 10 : 2).map((a: unknown) => String(a).slice(0, 200)) : [];
  const answer = d.dialog === 'confirm' ? d.answer === true : d.dialog === 'prompt' && d.answer != null ? String(d.answer).slice(0, 200) : null;
  return { dialog: d.dialog, args, answer, how: d.how, at: Date.now(), seq: 0 };
}

/** One line for a dialog: `confirm("Delete Ann?") answered true`, `alert("Saved")`. */
export function dialogText(d: PreviewDialog) {
  if (d.dialog === 'unused') return `queued answers not used: ${d.args.join(', ')}`;
  const call = `${d.dialog}(${d.args.map((a) => JSON.stringify(a)).join(', ')})`;
  const why = WHY[d.how];
  if (d.dialog !== 'confirm' && d.dialog !== 'prompt') return why ? `${call} (${why})` : call;
  return `${call} answered ${d.answer === null ? 'null' : JSON.stringify(d.answer)}${d.how === 'queued' ? ' (queued)' : why ? ` (${why}: the browser's answer)` : ''}`;
}

/** The size of the page an agent's check sees, in CSS pixels. */
export interface PreviewViewport {
  width: number;
  height: number;
}

/**
 * The viewport of an agent's check that names no width: a common laptop window. The agents' checks used to see the
 * page at the size of the person's preview card, 264 by 100 pixels or 1 by 1 when minimised, so only the phone layout.
 */
export const DESKTOP_VIEWPORT: PreviewViewport = { width: 1280, height: 800 };

/**
 * The viewport for check_preview's `width`: the desktop one when it names none, a phone's height (844) under 600 pixels
 * wide, the desktop height from there on. Widths are whole pixels from 320 to 1920.
 */
export function previewViewport(width?: unknown): PreviewViewport {
  const n = Math.round(Number(width));
  if (width == null || width === '' || !Number.isFinite(n)) return { ...DESKTOP_VIEWPORT };
  const w = Math.max(320, Math.min(1920, n));
  return { width: w, height: w < 600 ? 844 : DESKTOP_VIEWPORT.height };
}

/** Script types the browser runs as JavaScript; a sourceURL comment would corrupt any other kind, such as JSON data. */
const JS_TYPE = /^(|module|(text|application)\/(x-)?(java|ecma)script)$/i;

/**
 * A workspace script's text for its inline tag in the preview: `</script` inside it cannot close the tag early, and a
 * JavaScript one ends with a sourceURL comment naming its file, so the browser reports its errors as that file with the
 * file's own line numbers. Without it, a syntax error in app.js reached the agent as a line number with no file.
 */
export function inlineScript(text: string, path: string, type: string | null = null) {
  const safe = text.replace(/<\/script/gi, '<\\/script');
  return JS_TYPE.test((type || '').trim()) ? safe + '\n//# sourceURL=' + encodeURI(path) : safe;
}

/** A file the page links (stylesheet, script or image) that the workspace does not have, so the page loads without it. */
export interface PreviewMissing {
  /** The workspace path the reference resolves to. */
  path: string;
  /** The reference as the page writes it. */
  ref: string;
  kind: 'stylesheet' | 'script' | 'image';
}

/** A missing script's text: it fails on itself as the missing file would, so the page's onerror fallback runs. */
const MISSING_SCRIPT = 'document.currentScript&&document.currentScript.dispatchEvent(new Event("error"))';

/** Template syntax a server or a build fills in (Jinja, Django, Liquid, EJS, PHP, Thymeleaf…): not a path yet. */
const TEMPLATE_SYNTAX = /\{\{|\{%|\{#|<%|<\?|\$\{|#\{|@\{|\[\[|\{!!/;
/** A page a server renders: in a templates or views folder, or using a server's template tags. */
const SERVER_FOLDER = /(^|\/)(templates?|views?|layouts?|partials?|_?includes|_layouts)\//i;
const SERVER_SYNTAX = /\{%|<%|<\?php|\{\{\s*(?:url_for|static|asset|route|url)\b/i;

/** An event handler attribute's name as a page writes it (onclick, onerror), after a space, a slash or a closing quote. */
const HANDLER_ATTR = /([\s"'\/])(on[a-z]+)(?=[\s=\/>])/gi;

/**
 * A page's HTML with its event handler attributes renamed for the parse in OpenDevv's own page, and `restore`, which names
 * them again. Text that only looks like one ("click once to") is renamed too, and restored the same way.
 */
function holdHandlers(html: string) {
  let mark = '';
  do mark = 'data-opendevv-held-' + Math.random().toString(36).slice(2, 10) + '-';
  while (html.includes(mark));
  return { text: html.replace(HANDLER_ATTR, (_m, before: string, name: string) => before + mark + name), restore: (out: string) => out.split(mark).join('') };
}

/**
 * Build a self-contained srcdoc from the workspace: relative CSS/JS/SVG are inlined, the bridge is injected first.
 * A link starting with "/" names a file from the workspace root, or from a folder above the page that a server can
 * serve as its root (public/), the first that has it.
 *
 * `missing` lists the stylesheets, scripts and images the page links that the workspace does not have: the page loaded
 * without them and nothing said so, since the browser's refusal reaches only its own console. Only a file the workspace
 * can answer for counts (Workspace.exists), since a wrong report sends the agent to delete a person's images or rewrite
 * a working link: an image a folder source cannot look up, a file in a folder scans skip (dist, vendor), a link with
 * template syntax, a "/" link (a server can route it: /socket.io/socket.io.js) and every link of a page a server
 * renders (templates/index.html) are left as they are.
 *
 * The page does not request a missing file: each request went to the preview's own address, which its policy refuses,
 * and every refusal printed an error in OpenDevv's console (27 to 210 a run, as the live preview reloaded between an
 * agent's writes). Their elements stay, marked data-missing, and each still fails with an error event as the missing
 * file would, so a page's onerror fallback runs: an image's empty data URL fails to load, a script without its address
 * fires the event on itself (as a classic script: a module has no currentScript), and the bridge fires it on each
 * stylesheet link once the page is parsed.
 *
 * The page is parsed here, in OpenDevv's own page, with its event handler attributes renamed (holdHandlers), and the
 * HTML it returns names them again: the frame runs them under the preview's policy. The desktop app's policy refuses
 * inline handlers, and the browser printed an error in OpenDevv's console for each one it parsed, though none ran here.
 */
export async function buildPreview(ws?: any, entry?: any) {
  // A rescan can drop a selected file while its baseline is still cached for diffs.
  if (entry && !ws.has(entry)) throw new Error(`File not found: ${normPath(entry)}`);
  const files = ws.list().map((f: any) => f.path);
  entry = entry || (files.includes('index.html') ? 'index.html' : files.find((p: any) => /\.html?$/i.test(p)));
  if (!entry) return { entry: null, html: null, missing: [] as PreviewMissing[] };
  const html = await ws.read(entry);
  const held = holdHandlers(html);
  const doc = new DOMParser().parseFromString(held.text, 'text/html');
  /** An attribute's value as the page writes it: holdHandlers also renames text inside a value ("js/onboarding/"). */
  const attr = (el: Element, name: string) => held.restore(el.getAttribute(name) || '');
  const base = dirOf(entry);
  const rel = (u?: any) => u && !/^([a-z]+:|\/\/|#|data:)/i.test(u);
  const clean = (u: string) => u.split(/[?#]/)[0];
  /** The workspace paths a reference can name: a "/" one from the root, then from each folder above the page. */
  const candidates = (u: string) => {
    if (!u.startsWith('/')) return [normPath((base ? base + '/' : '') + clean(u))];
    const roots = [''];
    for (let d = base; d; d = dirOf(d)) roots.splice(1, 0, d);
    return roots.map((root) => normPath(root + '/' + clean(u)));
  };
  const resolve = (u: string) => candidates(u)[0];
  /** A reference as written and percent-decoded ("my%20styles.css"). */
  const spellings = (u: string) => {
    try {
      const decoded = decodeURI(u);
      return decoded === u ? [u] : [u, decoded];
    } catch {
      return [u]; // not a valid percent-encoding: only the reference as written can name a file
    }
  };
  /** The workspace text file a relative reference names, or ''. */
  const local = (u: string) => {
    for (const ref of spellings(u)) for (const path of candidates(ref)) if (ws.has(path)) return path;
    return '';
  };
  const server = SERVER_FOLDER.test(entry) || SERVER_SYNTAX.test(html);
  /** Whether a reference that names no text file names one the workspace is sure it does not have. */
  const absent = async (u: string) => {
    if (server || TEMPLATE_SYNTAX.test(u) || u.startsWith('/')) return false;
    for (const ref of spellings(u)) {
      const found = typeof ws.exists === 'function' ? await ws.exists(resolve(ref)) : ws.has(resolve(ref));
      if (found !== false) return false;
    }
    return true;
  };
  const missing: PreviewMissing[] = [];
  const lacks = (ref: string, kind: PreviewMissing['kind']) => {
    if (!missing.some((m) => m.path === resolve(ref) && m.kind === kind)) missing.push({ path: resolve(ref), ref, kind });
  };
  for (const link of [...doc.querySelectorAll('link[rel~="stylesheet"][href]')]) {
    const href = attr(link, 'href');
    if (!rel(href)) continue;
    const path = local(href);
    if (!path) {
      if (!(await absent(href))) continue;
      lacks(href, 'stylesheet');
      link.removeAttribute('href');
      link.setAttribute('data-missing', resolve(href));
      continue;
    }
    const st = doc.createElement('style');
    st.setAttribute('data-src', path);
    st.textContent = await ws.read(path);
    link.replaceWith(st);
  }
  for (const s of [...doc.querySelectorAll('script[src]')]) {
    const src = attr(s, 'src');
    if (!rel(src)) continue;
    const path = local(src);
    if (!path) {
      // The browser requests only a script it runs: JavaScript without nomodule.
      if (s.getAttribute('nomodule') !== null || !JS_TYPE.test(attr(s, 'type').trim()) || !(await absent(src))) continue;
      lacks(src, 'script');
      s.removeAttribute('src');
      s.removeAttribute('type');
      s.textContent = MISSING_SCRIPT; // a script with a src runs none of its own text; without one it would
      s.setAttribute('data-missing', resolve(src));
      continue;
    }
    const ns = doc.createElement('script');
    for (const a of s.attributes) if (a.name !== 'src') ns.setAttribute(a.name, a.value);
    ns.setAttribute('data-src', path);
    ns.textContent = inlineScript(await ws.read(path), path, attr(s, 'type'));
    s.replaceWith(ns);
  }
  for (const img of [...doc.querySelectorAll('img[src]')]) {
    const src = attr(img, 'src');
    if (!rel(src) || local(src) || !(await absent(src))) continue;
    lacks(src, 'image');
    img.setAttribute('src', 'data:,');
    img.setAttribute('data-missing', resolve(src));
  }
  for (const img of [...doc.querySelectorAll('img[src$=".svg"]')]) {
    const src = attr(img, 'src');
    const path = rel(src) ? local(src) : '';
    if (path) img.setAttribute('src', 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(await ws.read(path)));
  }
  const bridge = doc.createElement('script');
  bridge.textContent = BRIDGE;
  (doc.head || doc.documentElement).prepend(bridge);
  return { entry, html: held.restore('<!doctype html>\n' + doc.documentElement.outerHTML), missing };
}

/**
 * Talks to the sandboxed preview iframe (sandbox without allow-same-origin, so generated code can't reach the app).
 * load(html) resolves when the page fires load; evaluate(script) runs an async function body inside it.
 */
export class PreviewHost {
  declare getFrame: any;
  declare onLog: any;
  declare pending: Map<any, any>;
  declare logs: any[];
  /** The sequence number of the last console entry or dialog: it keeps counting when the log drops old entries or is
   * reset, so a reader can take the entries after a point it noted (check_preview, run_in_preview). */
  declare seq: number;
  /** The dialogs the current page opened, at most 300, numbered in the same sequence as the console entries. */
  declare dialogs: PreviewDialog[];
  /** The sequence number up to which the agent's preview tools have reported entries (harness tools/previewReport.ts
   * takeUnread). What came after it, such as a dialog a timer opened after a script returned, goes into the next
   * report. */
  declare reported: number;
  declare readyWaiters: any[];
  declare _onMsg: (e: any) => void;
  declare title: any;
  /**
   * The size the page in the frame was loaded at for an agent's check (check_preview), or null when the page has the
   * frame's own size, as the person's live preview does. Set only on a page that draws the frame at this size.
   */
  declare viewport: PreviewViewport | null;
  /**
   * Set by a page that draws the frame at `viewport` and scales it to fit its box (app/view.ts), so the person keeps
   * the card or panel they chose; called when `viewport` changes. Without it a requested size is ignored.
   */
  declare onViewport?: () => void;
  private transfer?: () => void;
  /** The sandbox document the next page goes to; `claimed` once a load took it, before the page's HTML is sent. */
  private bootstrap?: { frame: HTMLIFrameElement; ticket: string; announced: boolean; claimed?: boolean };
  private navigationTimer?: ReturnType<typeof setTimeout>;
  private recentStarts: number[] = [];
  private activeTicket?: string;
  private loadedRevision?: string;
  private ready = false;
  private disposed = false;
  /** The last script sent to the page, which the next one waits for, and the scripts sent or waiting (evaluate). */
  private turn: Promise<unknown> = Promise.resolve();
  private inLine = 0;

  constructor(getFrame?: any, onLog?: any) {
    this.getFrame = getFrame;
    this.onLog = onLog || (() => {});
    this.pending = new Map();
    this.logs = [];
    this.seq = 0;
    this.reported = 0;
    this.dialogs = [];
    this.viewport = null;
    this.readyWaiters = [];
    this._onMsg = (e?) => {
      const f = this.getFrame();
      const d = e.data;
      if (!d || !d.__opendevv || !f || e.source !== f.contentWindow) return;
      // The WindowProxy survives navigation. Only the current document may
      // resolve a check, send output or acknowledge the new load.
      if (e.origin !== 'null' || !this.activeTicket || d.ticket !== this.activeTicket) return;
      if (d.kind === 'preview-host') {
        if (this.bootstrap && this.bootstrap.frame === f) {
          this.bootstrap.announced = true;
          this.sendWhenReady();
        }
        return;
      }
      if (this.bootstrap) return;
      if (d.kind === 'console') {
        const entry = { level: d.level, text: d.text, at: Date.now(), seq: ++this.seq };
        this.logs.push(entry);
        if (this.logs.length > 300) this.logs.shift();
        this.onLog(entry);
      } else if (d.kind === 'dialog') {
        const dialog = dialogEntry(d);
        if (!dialog) return;
        dialog.seq = ++this.seq;
        this.dialogs.push(dialog);
        if (this.dialogs.length > 300) this.dialogs.shift();
        // The preview's own console shows dialogs too. The agent's tools read them from `dialogs`, apart from the page's lines.
        this.onLog({ level: 'info', text: 'Dialog: ' + dialogText(dialog), at: dialog.at, seq: dialog.seq });
      } else if (d.kind === 'ready') {
        this.ready = true;
        this.title = d.title;
        this.readyWaiters.splice(0).forEach((r) => r(true));
      } else if (d.kind === 'eval' && this.pending.has(d.id)) {
        this.pending.get(d.id)(d);
        this.pending.delete(d.id);
      }
    };
    window.addEventListener('message', this._onMsg);
  }
  dispose() {
    this.disposed = true;
    this.reset();
    window.removeEventListener('message', this._onMsg);
  }
  private sendWhenReady() {
    // Either the workspace read or the isolated document can finish first.
    // Consume both halves together, exactly once, before accepting page events.
    if (!this.bootstrap?.announced || !this.transfer) return;
    const send = this.transfer;
    this.bootstrap = this.transfer = undefined;
    send();
  }
  private startSandbox(frame: HTMLIFrameElement) {
    const ticket = this.activeTicket = crypto.randomUUID();
    this.bootstrap = { frame, ticket, announced: false };
    const navigate = () => {
      if (this.activeTicket !== ticket || this.getFrame() !== frame) return;
      this.recentStarts.push(performance.now());
      // allow-forms lets a form's submit event reach the page's own handlers; the preview policy (form-action 'none')
      // still blocks every submission that would leave the page.
      frame.setAttribute('sandbox', 'allow-scripts allow-forms');
      // A fragment-only change reuses the previous document, whose one-shot
      // receiver has already gone away. Keep the ticket out of the HTTP request.
      frame.src = 'preview.html?load=' + crypto.randomUUID() + '#' + ticket;
    };
    // Chromium can silently drop navigation requests during sustained bursts.
    // Keep ordinary edits immediate. Coalesce faster changes to the last ticket.
    const now = performance.now();
    this.recentStarts = this.recentStarts.filter(at => now - at < 1000);
    const wait = this.recentStarts.length >= 12 ? this.recentStarts.at(-1)! + 65 - now : 0;
    if (wait > 0) this.navigationTimer = setTimeout(navigate, Math.ceil(wait));
    else navigate();
    return ticket;
  }
  reset(clearFrame: boolean | 'workspace' = true) {
    clearTimeout(this.navigationTimer);
    const unclaimed = this.transfer ? undefined : this.bootstrap;
    this.bootstrap = undefined;
    this.activeTicket = undefined;
    this.loadedRevision = undefined;
    this.transfer = undefined;
    this.ready = false;
    this.logs = [];
    this.dialogs = [];
    this.title = '';
    this.readyWaiters.splice(0).forEach(resolve => resolve(false));
    for (const finish of this.pending.values()) finish({ ok: false, result: 'Preview was replaced' });
    this.pending.clear();
    const frame = this.getFrame();
    const empty = !!unclaimed && unclaimed.frame === frame && String(frame?.src).endsWith('#' + unclaimed.ticket);
    // Start the next empty sandbox while the workspace HTML is being read.
    // Navigating to an intermediate page here doubles the traffic and races
    // the real navigation. No project data crosses until load claims it.
    if (clearFrame === 'workspace' && frame && !this.disposed) this.startSandbox(frame);
    // An empty sandbox that no load has claimed holds no project data, so it is
    // blank already. Replacing it with about:blank would navigate twice and
    // move the frame back into this process: keep it.
    else if (clearFrame && frame && !empty) frame.src = 'about:blank';
  }
  /** @param viewport the size an agent's check sees the page at (check_preview); none for the person's live preview */
  async load(html?: any, timeout?: number, revision?: string, viewport?: PreviewViewport) {
    const f = this.getFrame();
    if (this.disposed || !f) throw new Error('Preview is not mounted');
    // An agent's check sees the page at the size it asked for, whatever size the person gave the preview: the page draws
    // the frame at that size (onViewport), and the HTML waits for it below, so the page's first layout already has it.
    const size = viewport && this.onViewport ? { width: viewport.width, height: viewport.height } : null;
    if (size?.width !== this.viewport?.width || size?.height !== this.viewport?.height) {
      this.viewport = size;
      this.onViewport?.();
    }
    // Only an unused workspace bootstrap can be claimed. A second load
    // supersedes the first even if its document has yet to announce itself.
    // The claim holds from here: while a check waits for its viewport below,
    // a load that comes (a person's Reload, another worker's check) starts a
    // sandbox of its own, which ends the waiting one, instead of taking this
    // sandbox and handing its page to both.
    let ticket: string;
    if (this.bootstrap && this.bootstrap.frame === f && !this.transfer && !this.bootstrap.claimed) ticket = this.bootstrap.ticket;
    else {
      this.reset(false);
      ticket = this.startSandbox(f);
    }
    this.bootstrap!.claimed = true;
    this.loadedRevision = revision;
    if (size) {
      await this.fitted(f, size, ticket);
      if (ticket !== this.activeTicket) return { ok: false, title: '', logs: [] };
    }
    let timeoutError: string | undefined;
    const ready = new Promise<boolean>((res) => {
      const expire = () => {
        if (this.activeTicket !== ticket) return;
        timeoutError = this.transfer
          ? 'Preview timed out while starting the sandbox.'
          : 'Preview timed out while loading the page.';
        this.reset();
      };
      // Cold iframe navigation can use up the entire page budget before the
      // sandbox even receives the HTML. Start the page timer at handoff.
      // An explicit caller deadline still caps both phases together.
      let timer = setTimeout(expire, timeout ?? 15_000);
      this.transfer = () => {
        f.contentWindow.postMessage({ ticket, html }, '*');
        if (timeout === undefined) {
          clearTimeout(timer);
          timer = setTimeout(expire, 10_000);
        }
      };
      this.readyWaiters.push((value: boolean) => {
        clearTimeout(timer);
        res(value);
      });
    });
    this.sendWhenReady();
    const ok = await ready;
    if (timeoutError) return { ok: false, title: '', logs: [], error: timeoutError };
    if (ok) await new Promise((r) => setTimeout(r, 450)); // let first-frame scripts run and report errors
    if (ticket !== this.activeTicket) return { ok: false, title: '', logs: [] };
    return { ok, title: this.title, logs: this.logs.slice() };
  }
  /**
   * Waits until the frame has the size `size` (the page draws it after onViewport, on its next render), for at most
   * two seconds, or until another load replaces this one. Polled with timers: animation frames stop in a hidden tab.
   */
  private async fitted(f: any, size: PreviewViewport, ticket: string) {
    const until = Date.now() + 2000;
    while (ticket === this.activeTicket && (f.clientWidth !== size.width || f.clientHeight !== size.height) && Date.now() < until)
      await new Promise((r) => setTimeout(r, 16));
  }
  /**
   * Runs `script` in the page after the scripts sent before it have settled: one at a time, so the dialogs that come
   * while a script runs and the answers it queued are its own. Swarm workers share one preview, and two scripts in the
   * page at once took each other's answers.
   */
  evaluate(script?: any, timeout = 10000, revision?: string) {
    const f = this.getFrame();
    if (!f) return Promise.reject(new Error('Preview is not mounted'));
    if (!this.ready || !this.activeTicket) return Promise.reject(new Error('Load the preview before running a script'));
    // A workspace edit can precede the script while its live reload is still queued.
    if (revision !== undefined && revision !== this.loadedRevision)
      return Promise.reject(new Error('Workspace changed since the preview loaded. Run check_preview again.'));
    const ticket = this.activeTicket;
    const run = () => this.send(f, ticket, String(script), timeout);
    // With none in line, the script goes to the page at once; otherwise after the last one settles.
    const result = this.inLine ? this.turn.then(run, run) : run();
    this.inLine++;
    const settled = () => {
      this.inLine--;
    };
    this.turn = result.then(settled, settled);
    return result;
  }
  /**
   * Sends one script to the page; settles with its reply, or fails after `timeout`, or within a second of the frame
   * going away (removed from the page, another frame in its place, its page replaced). The timer used to post an abort
   * to the frame before failing the script, and a removed frame has no window: the post threw, the script never failed
   * and the agent's run_in_preview waited for as long as the run lasted.
   */
  private send(f: any, ticket: string, script: string, timeout: number) {
    // A script that waited for its turn runs only in the page it was sent to.
    if (ticket !== this.activeTicket || this.getFrame() !== f) return Promise.reject(new Error('Preview was replaced'));
    const id = Math.random().toString(36).slice(2);
    return new Promise((res, rej) => {
      let watch: ReturnType<typeof setTimeout> | undefined;
      const finish = (settle: () => void) => {
        clearTimeout(t);
        clearTimeout(watch);
        this.pending.delete(id);
        settle();
      };
      const gone = () => new Error('The preview frame went away while the script ran. Run check_preview again.');
      const t = setTimeout(() => finish(() => {
        // The page stops answering dialogs for a script that never settled (BRIDGE).
        try {
          if (ticket === this.activeTicket) f.contentWindow?.postMessage({ __opendevvAbort: 1, id, ticket }, '*');
        } catch {
          /* the frame is gone: nothing to tell */
        }
        rej(new Error('Preview script timed out after ' + timeout / 1000 + 's'));
      }), timeout);
      // A frame that goes away without a reset (reset() fails every pending script) never answers: fail within a second.
      const check = () => {
        if (this.getFrame() !== f || !f.contentWindow) finish(() => rej(gone()));
        else watch = setTimeout(check, 1000);
      };
      this.pending.set(id, (d: any) => finish(() => (d.ok ? res(d.result) : rej(new Error(d.result)))));
      try {
        f.contentWindow.postMessage({ __opendevvEval: 1, id, ticket, script, timeout }, '*');
      } catch {
        finish(() => rej(gone()));
        return;
      }
      watch = setTimeout(check, 1000);
    });
  }
}
