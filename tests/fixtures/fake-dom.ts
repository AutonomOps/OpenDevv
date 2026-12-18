/**
 * Just enough DOMParser for buildPreview (workspaces/src/preview.ts) in node, which has none: a page's link, img, script
 * and style elements with their attributes, found by the attribute selectors buildPreview uses ([a], [a="v"], [a~="v"],
 * [a$="v"]), changed the ways it changes them, and written back out with the text around them. The browser tests
 * (apps/desktop/preview-smoke.mjs) run buildPreview with the real parser.
 */
import type { TestContext } from 'node:test'

const VOID = new Set(['link', 'img'])

class FakeElement {
  attrs: [string, string][]
  textContent: string
  constructor(readonly doc: FakeDocument, readonly tag: string, attrs: [string, string][] = [], text = '') {
    this.attrs = attrs
    this.textContent = text
  }
  get attributes() {
    return this.attrs.map(([name, value]) => ({ name, value }))
  }
  getAttribute(name: string) {
    return this.attrs.find(([k]) => k === name)?.[1] ?? null
  }
  hasAttribute(name: string) {
    return this.attrs.some(([k]) => k === name)
  }
  setAttribute(name: string, value: string) {
    const found = this.attrs.find(([k]) => k === name)
    if (found) found[1] = String(value)
    else this.attrs.push([name, String(value)])
  }
  removeAttribute(name: string) {
    this.attrs = this.attrs.filter(([k]) => k !== name)
  }
  replaceWith(next: FakeElement) {
    this.doc.nodes[this.doc.nodes.indexOf(this)] = next
  }
  get outerHTML() {
    const attrs = this.attrs.map(([k, v]) => ` ${k}="${v.replace(/"/g, '&quot;')}"`).join('')
    return VOID.has(this.tag) ? `<${this.tag}${attrs}>` : `<${this.tag}${attrs}>${this.textContent}</${this.tag}>`
  }
}

const attrsOf = (text: string): [string, string][] =>
  [...text.matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)].map(m => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? ''])

/** `tag[a][b~="v"]` as a test on an element. */
function matcher(selector: string) {
  const [, tag, rest] = /^(\w+)((?:\[[^\]]+\])*)$/.exec(selector.trim()) || []
  if (!tag) throw new Error('The fake DOM does not handle the selector ' + selector)
  const tests = [...rest.matchAll(/\[([\w-]+)(?:([~$]?=)"([^"]*)")?\]/g)].map(([, name, op, value]) => (el: FakeElement) => {
    const v = el.getAttribute(name)
    if (v === null) return false
    if (op === '=') return v === value
    if (op === '~=') return v.split(/\s+/).includes(value)
    if (op === '$=') return v.endsWith(value)
    return true
  })
  return (el: FakeElement) => el.tag === tag && tests.every(t => t(el))
}

class FakeDocument {
  nodes: (FakeElement | string)[] = []
  constructor(html: string) {
    const re = /<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>|<(link|img)\b([^>]*?)\/?>/gi
    let at = 0
    for (const m of html.matchAll(re)) {
      this.nodes.push(html.slice(at, m.index))
      this.nodes.push(m[1] ? new FakeElement(this, m[1].toLowerCase(), attrsOf(m[2]), m[3]) : new FakeElement(this, m[4].toLowerCase(), attrsOf(m[5])))
      at = m.index! + m[0].length
    }
    this.nodes.push(html.slice(at))
  }
  querySelectorAll(selector: string) {
    const test = matcher(selector)
    return this.nodes.filter((n): n is FakeElement => typeof n !== 'string' && test(n))
  }
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0] ?? null
  }
  createElement(tag: string) {
    return new FakeElement(this, tag)
  }
  get head() {
    return { prepend: (el: FakeElement) => this.nodes.unshift(el) }
  }
  get documentElement() {
    return { outerHTML: this.nodes.map(n => (typeof n === 'string' ? n : n.outerHTML)).join('') }
  }
}

/** Installs the fake DOMParser for one test. */
export function fakeDomParser(t: TestContext) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'DOMParser')
  Object.defineProperty(globalThis, 'DOMParser', {
    configurable: true,
    value: class {
      parseFromString(html: string) {
        return new FakeDocument(html)
      }
    },
  })
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'DOMParser', prior)
    else Reflect.deleteProperty(globalThis, 'DOMParser')
  })
}
