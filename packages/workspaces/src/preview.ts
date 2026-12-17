/**
 * OpenDevv-v0/workspace/preview.ts
 *
 * Live preview. buildPreview() inlines a workspace's HTML, CSS and JS into one document and injects BRIDGE, which
 * forwards console output and errors to the host and gives agents click/type/read/snapshot helpers. PreviewHost owns
 * the sandboxed iframe and the message protocol.
 */
import { dirOf, normPath } from './paths';

/* ================================================================ preview */
/** Bridge injected into every preview: console capture, error capture, and helpers the evaluator drives. */
const BRIDGE = `(function(){
try{window.localStorage.getItem('__opendevv')}catch(e){var mk=function(){var d={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[k]=String(v)},removeItem:function(k){delete d[k]},clear:function(){d={}},key:function(i){return Object.keys(d)[i]||null},get length(){return Object.keys(d).length}}};try{Object.defineProperty(window,'localStorage',{value:mk(),configurable:true});Object.defineProperty(window,'sessionStorage',{value:mk(),configurable:true})}catch(_){}}
var ticket=location.hash.slice(1);
var P=function(m){try{m.__opendevv=1;m.ticket=ticket;parent.postMessage(m,'*')}catch(e){}};
var fmt=function(a){try{return typeof a==='string'?a:(a instanceof Error?a.message:JSON.stringify(a))}catch(e){return String(a)}};
['log','info','warn','error'].forEach(function(l){var o=console[l];console[l]=function(){P({kind:'console',level:l,text:[].map.call(arguments,fmt).join(' ').slice(0,500)});o.apply(console,arguments)}});
addEventListener('error',function(e){P({kind:'console',level:'error',text:(e.message||'Error')+(e.lineno?' (line '+e.lineno+')':'')})});
addEventListener('unhandledrejection',function(e){P({kind:'console',level:'error',text:'Unhandled rejection: '+fmt(e.reason&&e.reason.message||e.reason)})});
var el=function(s){var n=typeof s==='string'?document.querySelector(s):s;if(!n)throw new Error('No element matches '+s);return n};
window.__opendevv={
 flash:function(n){try{var r=n.getBoundingClientRect(),d=document.createElement('div');d.style.cssText='position:fixed;left:'+(r.left-4)+'px;top:'+(r.top-4)+'px;width:'+(r.width+8)+'px;height:'+(r.height+8)+'px;border:2px solid #0FA6A8;border-radius:10px;box-shadow:0 0 0 6px rgba(15,166,168,.18);pointer-events:none;z-index:2147483647;transition:opacity .5s';document.documentElement.appendChild(d);setTimeout(function(){d.style.opacity='0';setTimeout(function(){d.remove()},500)},650)}catch(e){}},
 click:function(s){var n=el(s);this.flash(n);n.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));n.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));n.click();return true},
 type:function(s,t){var n=el(s);this.flash(n);n.focus();var d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(n),'value');if(d&&d.set)d.set.call(n,t);else n.value=t;n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}));return true},
 key:function(k,s){var n=s?el(s):document.activeElement||document.body;['keydown','keypress','keyup'].forEach(function(t){n.dispatchEvent(new KeyboardEvent(t,{key:k,code:k,bubbles:true}))});return true},
 text:function(s){var n=s?el(s):document.body;return (n.innerText||n.value||'').trim().slice(0,3000)},
 all:function(s){return [].map.call(document.querySelectorAll(s),function(n){return (n.innerText||n.value||n.getAttribute('aria-label')||'').trim().slice(0,80)})},
 exists:function(s){return !!document.querySelector(s)},
 wait:function(ms){return new Promise(function(r){setTimeout(r,ms||300)})},
 snapshot:function(){var q=function(s){return [].slice.call(document.querySelectorAll(s))};var lab=function(n){return (n.innerText||n.value||n.placeholder||n.getAttribute('aria-label')||n.id||n.className||'').toString().trim().slice(0,40)};
  return {title:document.title,headings:q('h1,h2,h3').slice(0,12).map(lab),buttons:q('button,[role=button],input[type=button],input[type=submit]').slice(0,30).map(lab),inputs:q('input:not([type=button]):not([type=submit]),textarea,select').slice(0,20).map(function(n){return (n.type||n.tagName.toLowerCase())+':'+lab(n)}),links:q('a[href]').length,canvas:q('canvas').length,images:q('img,svg').length,elements:q('*').length,text:(document.body&&document.body.innerText||'').trim().slice(0,1500),viewport:innerWidth+'x'+innerHeight,scrollHeight:document.documentElement.scrollHeight}}
};
addEventListener('message',function(e){var d=e.data;if(e.source!==parent||!d||!d.__opendevvEval||d.ticket!==ticket)return;var AF=Object.getPrototypeOf(async function(){}).constructor;Promise.resolve().then(function(){return new AF(d.script)()}).then(function(r){P({kind:'eval',id:d.id,ok:true,result:fmt(r===undefined?null:r)})},function(err){P({kind:'eval',id:d.id,ok:false,result:String(err&&err.message||err)})})});
addEventListener('load',function(){P({kind:'ready',title:document.title})});
})();`;

/** Build a self-contained srcdoc from the workspace: relative CSS/JS/SVG are inlined, the bridge is injected first. */
export async function buildPreview(ws?: any, entry?: any) {
  // A rescan can drop a selected file while its baseline is still cached for diffs.
  if (entry && !ws.has(entry)) throw new Error(`File not found: ${normPath(entry)}`);
  const files = ws.list().map((f: any) => f.path);
  entry = entry || (files.includes('index.html') ? 'index.html' : files.find((p: any) => /\.html?$/i.test(p)));
  if (!entry) return { entry: null, html: null };
  const html = await ws.read(entry);
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const base = dirOf(entry);
  const rel = (u?: any) => u && !/^([a-z]+:|\/\/|#|data:)/i.test(u);
  const resolve = (u?: any) => normPath((base ? base + '/' : '') + u.split(/[?#]/)[0]);
  for (const link of [...doc.querySelectorAll('link[rel~="stylesheet"][href]')]) {
    const href = link.getAttribute('href');
    if (!rel(href) || !ws.has(resolve(href))) continue;
    const st = doc.createElement('style');
    st.setAttribute('data-src', resolve(href));
    st.textContent = await ws.read(resolve(href));
    link.replaceWith(st);
  }
  for (const s of [...doc.querySelectorAll('script[src]')]) {
    const src = s.getAttribute('src');
    if (!rel(src) || !ws.has(resolve(src))) continue;
    const ns = doc.createElement('script');
    for (const a of s.attributes) if (a.name !== 'src') ns.setAttribute(a.name, a.value);
    ns.setAttribute('data-src', resolve(src));
    ns.textContent = (await ws.read(resolve(src))).replace(/<\/script/gi, '<\\/script');
    s.replaceWith(ns);
  }
  for (const img of [...doc.querySelectorAll('img[src$=".svg"]')]) {
    const src = img.getAttribute('src');
    if (rel(src) && ws.has(resolve(src)))
      img.setAttribute('src', 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(await ws.read(resolve(src))));
  }
  const bridge = doc.createElement('script');
  bridge.textContent = BRIDGE;
  (doc.head || doc.documentElement).prepend(bridge);
  return { entry, html: '<!doctype html>\n' + doc.documentElement.outerHTML };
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
  declare readyWaiters: any[];
  declare _onMsg: (e: any) => void;
  declare title: any;
  private transfer?: () => void;
  private bootstrap?: { frame: HTMLIFrameElement; ticket: string; announced: boolean };
  private navigationTimer?: ReturnType<typeof setTimeout>;
  private recentStarts: number[] = [];
  private activeTicket?: string;
  private loadedRevision?: string;
  private ready = false;
  private disposed = false;

  constructor(getFrame?: any, onLog?: any) {
    this.getFrame = getFrame;
    this.onLog = onLog || (() => {});
    this.pending = new Map();
    this.logs = [];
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
        const entry = { level: d.level, text: d.text, at: Date.now() };
        this.logs.push(entry);
        if (this.logs.length > 300) this.logs.shift();
        this.onLog(entry);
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
    this.bootstrap = undefined;
    this.activeTicket = undefined;
    this.loadedRevision = undefined;
    this.transfer = undefined;
    this.ready = false;
    this.logs = [];
    this.title = '';
    this.readyWaiters.splice(0).forEach(resolve => resolve(false));
    for (const finish of this.pending.values()) finish({ ok: false, result: 'Preview was replaced' });
    this.pending.clear();
    const frame = this.getFrame();
    // Start the next empty sandbox while the workspace HTML is being read.
    // Navigating to an intermediate page here doubles the traffic and races
    // the real navigation. No project data crosses until load claims it.
    if (clearFrame === 'workspace' && frame && !this.disposed) this.startSandbox(frame);
    else if (clearFrame && frame) frame.src = 'about:blank';
  }
  async load(html?: any, timeout?: number, revision?: string) {
    const f = this.getFrame();
    if (this.disposed || !f) throw new Error('Preview is not mounted');
    // Only an unused workspace bootstrap can be claimed. A second load
    // supersedes the first even if its document has yet to announce itself.
    let ticket: string;
    if (this.bootstrap && this.bootstrap.frame === f && !this.transfer) ticket = this.bootstrap.ticket;
    else {
      this.reset(false);
      ticket = this.startSandbox(f);
    }
    this.loadedRevision = revision;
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
  evaluate(script?: any, timeout = 10000, revision?: string) {
    const f = this.getFrame();
    if (!f) return Promise.reject(new Error('Preview is not mounted'));
    if (!this.ready || !this.activeTicket) return Promise.reject(new Error('Load the preview before running a script'));
    // A workspace edit can precede the script while its live reload is still queued.
    if (revision !== undefined && revision !== this.loadedRevision)
      return Promise.reject(new Error('Workspace changed since the preview loaded. Run check_preview again.'));
    const id = Math.random().toString(36).slice(2);
    return new Promise((res, rej) => {
      const t = setTimeout(() => {
        this.pending.delete(id);
        rej(new Error('Preview script timed out after ' + timeout / 1000 + 's'));
      }, timeout);
      this.pending.set(id, (d: any) => {
        clearTimeout(t);
        d.ok ? res(d.result) : rej(new Error(d.result));
      });
      f.contentWindow.postMessage({ __opendevvEval: 1, id, ticket: this.activeTicket, script: String(script) }, '*');
    });
  }
}
