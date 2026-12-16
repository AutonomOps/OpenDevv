type Companion = {
  connected: boolean
  resume(): Promise<boolean>
  connect(code: string): Promise<boolean>
  disconnect(): Promise<void>
}
declare global {
  interface Window {
    OpenDevvCompanion?: Companion
    OpenDevvReady?: Promise<unknown>
    openLocalSettings?: () => void
  }
}
const bridge = window.OpenDevvCompanion
const preference = 'opendevv.local-mode'
function browser() {
  // A blocked preference read must never opt this tab into local access.
  try { return localStorage.getItem(preference) === 'browser' }
  catch { return true }
}
window.OpenDevvReady = !browser() && bridge ? bridge.resume() : Promise.resolve(false)

// Wait for pairing before constructing the store. Otherwise the native reference
// captured by the workspace could disagree with the active network transport.
if (bridge) window.openLocalSettings = () => {
  const dialog = document.createElement('dialog')
  dialog.setAttribute('aria-labelledby', 'local-title')
  dialog.style.cssText = 'border:0;max-width:min(370px,84vw);padding:24px;border-radius:18px;font:14px/1.5 Geist,system-ui;background:Canvas;color:CanvasText;box-shadow:0 12px 80px #0b142540;color-scheme:light dark'
  dialog.innerHTML = '<form><h2 id="local-title" style="margin:0;font-size:18px">Local access</h2>' +
    '<p>Use the browser for files and folders. Pair with this computer to run approved commands and use local coding tools.</p>' +
    '<label for="local-code">One-time code from the terminal</label>' +
    '<input id="local-code" autocomplete="off" spellcheck="false" maxlength="12" style="display:block;padding:9px;width:100%;box-sizing:border-box;border:1px solid #8896a7;border-radius:8px;margin-top:6px;font:15px Geist Mono,monospace">' +
    '<p role="alert"></p><div style="display:flex;flex-wrap:wrap;gap:8px"><button type="submit">Pair</button>' +
    '<button type="button" name="browser">Browser only</button><button type="button" name="cancel">Cancel</button></div></form>'
  const form = dialog.querySelector('form')!
  const message = dialog.querySelector('p[role]')!
  const input = dialog.querySelector('input')!
  const buttons = form.querySelectorAll('button')
  buttons.forEach((b, i) => {
    b.style.cssText = 'padding:9px 15px;border:0;border-radius:20px;cursor:pointer;font:inherit;background:' +
      (i ? '#8798ac25' : '#1756c9;color:white')
  })
  if (bridge.connected) {
    message.textContent = 'Paired with this computer.'
    buttons[0].hidden = input.hidden = form.querySelector('label')!.hidden = true
  }
  const run = async (local: boolean) => {
    buttons.forEach(b => b.disabled = true)
    try {
      if (local) await bridge.connect(input.value)
      else await bridge.disconnect()
      try {
        localStorage.setItem(preference, local ? 'companion' : 'browser')
      } catch {
        // The grant lives in session storage. If the old preference would
        // suppress resume, release the new grant instead of stranding it.
        if (local && browser()) {
          await bridge.disconnect()
          throw new Error('Allow site storage before pairing with this computer.')
        }
      }
      location.reload()
    } catch (e) {
      message.textContent = e.message
      buttons.forEach(b => b.disabled = false)
      input.focus()
    }
  }
  form.onsubmit = event => { event.preventDefault(); void run(true) }
  buttons[1].onclick = () => void run(false)
  buttons[2].onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  document.body.appendChild(dialog)
  dialog.showModal()
}
export {}
