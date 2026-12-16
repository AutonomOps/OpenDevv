// Template expressions are data lookups, never snippets of JavaScript. Restrict
// the grammar before emitting any tokens, even for a trusted controller.
const quote = JSON.stringify
const token = /\s*(===?|!==?|!|\.|\[|\]|\(|\)|-?\d+(?:\.\d+)?|[a-zA-Z_$][\w$]*|"[^"]*"|'[^']*')/y

export function lookup(source) {
  const input = source.trim()
  const tokens = []
  function invalid() {
    throw new SyntaxError(`Unsupported template binding {{ ${source} }}`)
  }
  token.lastIndex = 0
  while (token.lastIndex < input.length) {
    const match = token.exec(input)
    if (!match) invalid()
    tokens.push(match[1])
  }
  let index = 0
  function take(expected) {
    if (tokens[index] !== expected) return false
    index++
    return true
  }
  function primary() {
    if (take('!')) return `!(${primary()})`
    if (take('(')) {
      const nested = equality()
      if (!take(')')) invalid()
      return `(${nested})`
    }
    const part = tokens[index++]
    if (!part) invalid()
    if (/^['"]/.test(part)) return quote(part.slice(1, -1))
    if (/^-?\d/.test(part)) return quote(Number(part))
    if (['true', 'false', 'null', 'undefined'].includes(part)) return part
    if (!/^[a-zA-Z_$]/.test(part)) invalid()
    let path = `v[${quote(part)}]`
    while (index < tokens.length) {
      if (take('.')) {
        const key = tokens[index++]
        if (!key || !/^[\w$]+$/.test(key)) invalid()
        path += `?.[${quote(key)}]`
      } else if (take('[')) {
        path += `?.[${equality()}]`
        if (!take(']')) invalid()
      } else break
    }
    return path
  }
  function equality() {
    const left = primary()
    const op = tokens[index]
    if (!['==', '===', '!=', '!=='].includes(op)) return left
    index++
    return `(${left} ${op} ${equality()})`
  }
  const result = equality()
  if (index !== tokens.length) invalid()
  return result
}

function parts(value) {
  return value.split(/\{\{([^{}]+)\}\}/g)
}

// A ref, event callback, array or boolean must reach React with its identity
// intact. Coerce to strings only when interpolating into a larger attribute.
export function attribute(value) {
  const pieces = parts(value)
  if (pieces.length === 1) return quote(value)
  if (pieces.length === 3 && !pieces[0].trim() && !pieces[2].trim()) {
    return lookup(pieces[1])
  }
  return '[' + pieces.map((piece, i) => i % 2 ? lookup(piece) : quote(piece)).join(',') + '].join("")'
}

export function textNode(value, key, plain) {
  if (!value.trim() && !value.includes(' ')) return null
  if (plain || !value.includes('{{')) return attribute(value)
  const children = parts(value).map((piece, i) =>
    i % 2 ? `r.text(${i},${lookup(piece)})` : quote(piece))
  return `r.fragment(${key},[${children.join(',')}])`
}

export function camelCase(name) {
  return name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
}

// Split at declaration boundaries rather than every semicolon. Content strings,
// custom properties and data URLs can all contain semicolons.
function declarations(css) {
  const result = []
  let start = 0
  let depth = 0
  let delimiter = ''
  for (let i = 0; i <= css.length; i++) {
    const c = css[i]
    if (i === css.length || (c === ';' && !depth && !delimiter)) {
      const decl = css.slice(start, i).trim()
      if (decl) result.push(decl)
      start = i + 1
    } else if (c === '\\') {
      i++
    } else if (delimiter) {
      if (c === delimiter) delimiter = ''
    } else if (c === '"' || c === "'") delimiter = c
    else if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
  }
  return result
}

const hostProperties = new Set(['position', 'left', 'right', 'top', 'bottom', 'inset',
  'width', 'height', 'zIndex', 'transform'])

export function inlineStyle(css, host) {
  if (/^\s*{{[^{}]+}}\s*$/.test(css)) return attribute(css)
  const styles = new Map()
  for (const decl of declarations(css)) {
    const i = decl.indexOf(':')
    if (i <= 0) throw new SyntaxError(`Invalid CSS declaration ${decl}`)
    const raw = decl.slice(0, i).trim()
    const key = raw.startsWith('--') ? raw : camelCase(raw.replace(/^-ms-/, 'ms-'))
    if (!host || hostProperties.has(key)) {
      const input = decl.slice(i + 1).trim()
      // Preserve CSS unit semantics for bare interpolations such as flex: {{ n }}.
      const expression = attribute(input)
      styles.set(key, /^{{[^{}]+}}$/.test(input) ? `String(${expression} ?? "")` : expression)
    }
  }
  if (!styles.size) return 'undefined'
  return '{' + [...styles].map(([key, value]) => `${quote(key)}:${value}`).join(',') + '}'
}

export function pseudoRule(className, pseudo, css) {
  if (!/^[a-z-]+$/.test(pseudo)) throw new SyntaxError(`Invalid pseudo selector ${pseudo}`)
  if (pseudo === 'before' || pseudo === 'after') return `.${className}::${pseudo}{${css}}`
  const body = declarations(css).map(value =>
    /!\s*important$/i.test(value) ? value : value + ' !important')
  return `.${className}:${pseudo}{${body.join(';')}}`
}
