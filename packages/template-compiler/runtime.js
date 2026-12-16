// Shared browser adapter for the compiled pages. All controller and render
// functions arrive as static scripts. No template parsing takes place here.
(() => {
  'use strict'
  const { React, ReactDOM } = window
  const h = React.createElement
  const fragment = (key, children) => h(React.Fragment, { key }, children)
  const definitions = new Map()
  const siblings = new Map()
  const modules = new Map()
  const resources = new Map()

  // The root page uses defer, so the parser can preload its dependencies in
  // parallel. Nested pages only need the resources the parent hasn't loaded.
  const linkKey = path => new URL(path, document.baseURI).href
  for (const node of document.querySelectorAll('script[src],link[href]')) {
    resources.set(node.src || node.href, Promise.resolve())
  }

  function attach({ tag, attrs, text }) {
    if (tag === 'title' && document.title) return
    const url = attrs.src || attrs.href
    const key = url ? linkKey(url) : JSON.stringify([tag, attrs, text])
    if (resources.has(key)) return resources.get(key)
    const element = document.createElement(tag)
    for (const [name, value] of Object.entries(attrs)) element.setAttribute(name, value)
    if (text) element.textContent = text
    // Dynamic scripts are asynchronous by default. Preserve the declared
    // order, including between multiple x-import modules sharing a global.
    if (tag === 'script') element.async = false
    const pending = tag === 'script' || (tag === 'link' && attrs.rel === 'stylesheet')
      ? new Promise((resolve, reject) => {
          element.onload = resolve
          element.onerror = () => reject(new Error(`Unable to load ${url}`))
        })
      : Promise.resolve()
    resources.set(key, pending)
    document.head.appendChild(element)
    return pending
  }

  function text(key, value) {
    if (value == null || typeof value === 'boolean') return null
    if (React.isValidElement(value) || Array.isArray(value)) return fragment(key, value)
    return h('span', { className: 'sc-interp', key }, String(value))
  }

  function each(key, scope, list, alias, render, identity) {
    if (!Array.isArray(list)) return null
    const seen = identity && new Set()
    return fragment(key, list.map((item, index) => {
      // Inherit outer scopes without copying a large view model per row.
      const nested = Object.create(scope)
      nested[alias] = item
      nested.$index = index
      // Unkeyed lists keep positional identity. Prefix explicit keys so a
      // missing or repeated ID cannot collide with a positional fallback.
      const id = identity?.(nested)
      if (typeof id === 'string' || Number.isFinite(id)) {
        const rowKey = typeof id + ':' + id
        if (!seen.has(rowKey)) {
          seen.add(rowKey)
          return fragment(rowKey, render(nested))
        }
      }
      return fragment(index, render(nested))
    }))
  }

  // Controllers read their state synchronously between related actions. React
  // still batches the host refresh and invokes callbacks after the commit.
  class DCLogic {
    constructor(props) {
      this.props = props
      this.state = {}
    }
    setState(update, callback) {
      if (!this.host) return
      const patch = typeof update === 'function' ? update(this.state, this.props) : update
      this.state = { ...this.state, ...patch }
      this.host.forceUpdate(callback)
    }
    forceUpdate() {
      this.host?.forceUpdate()
    }
    renderVals() { return {} }
  }

  class Controller extends React.Component {
    constructor(props) {
      super(props)
      this.logic = new props.definition.Logic(props.values)
      this.logic.host = this
    }
    componentDidMount() {
      this.logic.componentDidMount?.()
    }
    componentDidUpdate(previous) {
      this.logic.componentDidUpdate?.(previous.values)
    }
    componentWillUnmount() {
      this.logic.host = null
      this.logic.componentWillUnmount?.()
    }
    render() {
      this.logic.props = this.props.values
      return this.props.definition.render({ ...this.logic.props, ...this.logic.renderVals() })
    }
  }

  class Boundary extends React.Component {
    static getDerivedStateFromError(error) {
      return { message: error?.message || String(error) }
    }
    componentDidCatch(error, info) {
      console.error(`Render failed in ${this.props.name}`, error, info.componentStack)
    }
    render() {
      if (this.state?.message) {
        return h('div', { className: 'sc-logic-error', role: 'alert' },
          this.props.name + ': ' + this.state.message)
      }
      return this.props.children
    }
  }

  async function loadSibling(name) {
    await attach({ tag: 'script', attrs: { src: encodeURIComponent(name) + '.dc.js' } })
    const definition = definitions.get(name)
    if (!definition) throw new Error(`Missing component ${name}`)
    await Promise.all(definition.head.map(attach))
    return {
      default: function Imported({ values }) {
        return h(Controller, { definition, values })
      }
    }
  }

  function sibling(key, name, style, values, children) {
    if (!siblings.has(name)) siblings.set(name, React.lazy(() => loadSibling(name)))
    if (children.length) values.children = children
    return h('div', { key, className: 'sc-host', style, 'data-sc-name': name },
      h(Boundary, { name }, h(React.Suspense, { fallback: null },
        h(siblings.get(name), { values }))))
  }

  function resolve(name, url) {
    const module = modules.get(url)
    const global = name.split('.').reduce((scope, key) => scope?.[key], window)
    return module?.[name] || global || module?.default
  }

  // Some components, such as the editor, are installed by the store after
  // initialization. Subscribe only while the requested export is outstanding.
  function External({ name, url, values }) {
    const component = resolve(name, url)
    const [attempt, setAttempt] = React.useState(0)
    React.useEffect(() => {
      if (component) return
      const id = setTimeout(() => setAttempt(n => n + 1), Math.min(500, 25 * (attempt + 1)))
      return () => clearTimeout(id)
    }, [component, attempt])
    if (component) return h(component, values)
    if (attempt >= 70) throw new Error(`Missing export ${name}`)
    return null
  }

  function external(key, name, url, style, values, children) {
    if (!name) return null
    if (children.length) values.children = children
    return h('div', { key, className: 'sc-host-x', style: style || { display: 'contents' } },
      h(Boundary, { key: name, name }, h(External, { name, url, values })))
  }

  function define(name, definition) {
    definitions.set(name, definition)
    if (!document.currentScript?.hasAttribute('data-root')) return
    ReactDOM.createRoot(document.getElementById('dc-root')).render(
      h('div', { className: 'sc-host', 'data-sc-name': name },
        h(Boundary, { name }, h(Controller, { definition, values: definition.defaults }))))
  }

  window.OpenDevvTemplates = { DCLogic, define, h, text, fragment, each, sibling, external, modules }
})()
