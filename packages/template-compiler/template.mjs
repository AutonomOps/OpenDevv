import { createHash } from 'node:crypto'
import { Parser, html, Token } from 'parse5'
import { attribute, camelCase, inlineStyle, pseudoRule, textNode } from './bindings.mjs'

const quote = JSON.stringify
const protectedTags = new Set(['select', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption'])
const importTags = new Set(['x-import', 'dc-import'])

// HTML's table and select insertion modes discard or relocate control flow
// elements. Treat those containers as ordinary nodes until React renders them.
// Changing the token preserves byte offsets and leaves literal HTML in JS alone.
class TemplateParser extends Parser {
  onStartTag(token) {
    if (protectedTags.has(token.tagName)) token.tagID = html.TAG_ID.UNKNOWN
    super.onStartTag(token)
    if (token.selfClosing && importTags.has(token.tagName)) {
      super.onEndTag({ ...token, type: Token.TokenType.END_TAG, selfClosing: false, attrs: [] })
    }
  }
  onEndTag(token) {
    if (protectedTags.has(token.tagName)) token.tagID = html.TAG_ID.UNKNOWN
    super.onEndTag(token)
  }
}

const attrs = node => Object.fromEntries(node.attrs.map(a => [a.name, a.value]))
const content = node => node.childNodes.map(child => child.value ?? '').join('')

const normalNames = new Map(Object.entries({ class: 'className', for: 'htmlFor' }))
for (const name of `tabIndex spellCheck readOnly maxLength minLength autoComplete
  autoFocus autoCapitalize crossOrigin srcSet colSpan rowSpan formAction noValidate
  onClick onDoubleClick onChange onInput onSubmit onKeyDown onKeyUp onKeyPress
  onMouseDown onMouseUp onMouseEnter onMouseLeave onMouseMove onMouseOver onMouseOut
  onFocus onBlur onContextMenu onPointerDown onPointerUp onPointerEnter onPointerLeave
  onPointerMove onPointerCancel onPointerOver onPointerOut onGotPointerCapture
  onLostPointerCapture onTouchStart onTouchEnd onTouchMove onTouchCancel onDrag
  onDragStart onDragEnd onDragEnter onDragLeave onDragOver onDrop onScroll onWheel
  onAnimationStart onAnimationEnd onAnimationIteration onTransitionEnd onSelect
  onLoad onError onPaste onCopy onCut`.split(/\s+/)) normalNames.set(name.toLowerCase(), name)

const booleans = new Set(['checked', 'disabled', 'hidden', 'multiple', 'open', 'required',
  'selected', 'readOnly', 'autoFocus', 'noValidate', 'controls', 'loop', 'muted'])
const plainTextTags = new Set(['option', 'textarea', 'title', 'style'])
const omitted = new Set(['hint-size', 'sc-name', 'data-dc-tpl'])

function reactName(node, original, imported) {
  if (imported) {
    if (node.tagName === 'x-import' && /^(aria|data)-/.test(original)) return original
    return camelCase(original)
  }
  if (node.namespaceURI === html.NS.SVG && !/^(aria|data)-/.test(original)) {
    return camelCase(original)
  }
  return normalNames.get(original) || original
}

export function compileTemplate(source, name) {
  const parser = new TemplateParser({ sourceCodeLocationInfo: true })
  parser.tokenizer.write(source, true)
  const document = parser.document.childNodes.find(node => node.tagName === 'html')
  const body = document?.childNodes.find(node => node.tagName === 'body')
  const root = body?.childNodes.find(node => node.tagName === 'x-dc')
  if (!root?.sourceCodeLocation?.endTag) throw new SyntaxError('Expected a complete <x-dc> template')
  const logic = body.childNodes.find(node =>
    node.tagName === 'script' && Object.hasOwn(attrs(node), 'data-dc-script'))
  const metadata = logic ? JSON.parse(attrs(logic)['data-props'] || '{}') : {}
  const defaults = Object.fromEntries(Object.entries(metadata)
    .filter(([key, spec]) => !key.startsWith('$') && spec?.default !== undefined)
    .map(([key, spec]) => [key, spec.default]))

  const head = []
  const siblings = new Set()
  const modules = new Map()
  const rules = new Map()
  const namespace = createHash('sha256').update(name).digest('hex').slice(0, 10)

  function properties(node) {
    const imported = importTags.has(node.tagName)
    const fields = []
    const classes = []
    let className, style
    for (const { name: key, value } of node.attrs) {
      if (omitted.has(key)) continue
      if (node.tagName === 'dc-import' && ['name', 'component'].includes(key)) continue
      if (node.tagName === 'x-import' && ['component-from-global-scope', 'component', 'from'].includes(key)) continue
      if (key.startsWith('style-')) {
        const hash = key + ':' + value
        if (!rules.has(hash)) {
          const id = 'sp-' + namespace + '-' + rules.size
          rules.set(hash, { id, css: pseudoRule(id, key.slice(6), value) })
        }
        classes.push(rules.get(hash).id)
        continue
      }
      if (key === 'style') {
        style = inlineStyle(value, imported)
        continue
      }
      // HTML normalizes attribute names. Restore the original React prop case,
      // including acronyms such as dangerouslySetInnerHTML, from source offsets.
      const pos = node.sourceCodeLocation?.attrs?.[key.toLowerCase()]
      const original = pos ? source.slice(pos.startOffset, pos.startOffset + key.length) : key
      const prop = reactName(node, original, imported)
      let expression = attribute(value)
      if (!imported) {
        if (prop === 'className') {
          className = expression
          continue
        }
        if (booleans.has(prop) && value === '') expression = 'true'
        if (prop === 'value' || prop === 'checked') {
          expression = `(${expression} ?? ${prop === 'checked' ? 'false' : '""'})`
        }
      }
      if (imported && prop === 'dcProps') fields.push(`...(${expression})`)
      else fields.push(`${quote(prop)}:${expression}`)
    }
    if (classes.length) {
      className = className
        ? `[${className},${quote(classes.join(' '))}].filter(Boolean).join(" ")`
        : quote(classes.join(' '))
    }
    if (className) fields.push('className:' + className)
    if (style && !imported) fields.push('style:' + style)
    return { fields: fields.join(','), style: style || 'undefined' }
  }

  function children(parent) {
    const kids = []
    for (const node of parent.childNodes) {
      const key = kids.length
      if (node.nodeName === '#text') {
        const rendered = textNode(node.value, key, plainTextTags.has(parent.tagName))
        if (rendered !== null) kids.push(rendered)
      } else if (node.tagName === 'helmet') {
        for (const item of node.childNodes) {
          if (item.tagName) head.push({ tag: item.tagName, attrs: attrs(item), text: content(item) })
        }
      } else if (node.tagName && node.tagName !== 'template') {
        try {
          kids.push(element(node, key))
        } catch (error) {
          error.line ??= node.sourceCodeLocation?.startLine
          throw error
        }
      }
    }
    return kids.join(',\n')
  }

  function element(node, key) {
    const tag = node.tagName
    const data = attrs(node)
    if (tag === 'sc-if') {
      return `(${attribute(data.value || '')} ? r.fragment(${key},[${children(node)}]) : null)`
    }
    if (tag === 'sc-for') {
      // The row alias and $index only exist inside the iterator's scope.
      const identity = data.key ? `,v=>${attribute(data.key)}` : ''
      return `r.each(${key},v,${attribute(data.list || '')},${quote(data.as || 'item')},v=>[${children(node)}]${identity})`
    }
    const { fields, style } = properties(node)
    const kids = children(node)
    if (tag === 'dc-import') {
      const target = data.name || data.component
      if (!target || /[\\/{}?#]/.test(target)) throw new SyntaxError('Expected a literal sibling component name')
      siblings.add(target)
      return `r.sibling(${key},${quote(target)},${style},{${fields}},[${kids}])`
    }
    if (tag === 'x-import') {
      const global = data['component-from-global-scope']
      const target = global || data.component || data.name
      if (!target) throw new SyntaxError('Missing component on x-import')
      const from = data.from || (!global && (data.src || data.import)) || ''
      let url = ''
      for (const item of from.trim().split(/\s+/).filter(Boolean)) {
        if (/[{}]/.test(item)) throw new SyntaxError('Expected a literal module path')
        url = item.replace(/^\.\//, '')
        modules.set(url, modules.get(url) || !global)
      }
      return `r.external(${key},${attribute(target)},${quote(url)},${style},{${fields}},[${kids}])`
    }
    return `r.h(${quote(tag)},{key:${key},${fields}}${kids ? ',' + kids : ''})`
  }

  const render = `v=>[\n${children(root)}\n]`
  return {
    name, head, siblings, modules, render, defaults,
    controller: logic ? content(logic) : '',
    fullPage: !metadata.$preview,
    css: Array.from(rules.values(), rule => rule.css).join('\n')
  }
}
