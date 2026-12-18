// The rest of the Northline storefront around the checkout sample. A first
// index of at least 100 files shows the code graph building up, so the
// rehearsal writes these small modules next to the checkout files. Their
// names avoid the words of the task and the question, so the graph context,
// the tool calls and the answer stay on the checkout code.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const folders = {
  lib: ['format-date', 'format-number', 'slugify', 'request-json', 'read-storage', 'write-storage',
    'emit-event', 'log-event', 'validate-email', 'debounce', 'read-config', 'translate'],
  ui: ['render-button', 'open-dialog', 'show-toast', 'render-icon', 'render-badge', 'render-tabs',
    'open-drawer', 'render-field', 'render-spinner', 'render-rating', 'render-picture', 'render-layout',
    'render-menu', 'render-tooltip', 'render-carousel', 'render-pagination'],
  catalog: ['product-card', 'product-grid', 'product-page', 'apply-filters', 'sort-products',
    'list-categories', 'check-stock', 'pick-variant', 'list-reviews', 'recommend-products',
    'product-gallery', 'compare-products', 'wishlist', 'recently-viewed'],
  search: ['parse-query', 'suggest-terms', 'search-results', 'build-facets', 'highlight-matches',
    'expand-synonyms', 'search-history'],
  account: ['sign-in', 'register-account', 'edit-profile', 'list-addresses', 'save-preferences',
    'reset-password', 'restore-session', 'newsletter-signup'],
  payments: ['card-form', 'wallet-buttons', 'tokenize-card', 'print-receipt', 'request-refund', 'score-risk'],
  promotions: ['apply-coupon', 'redeem-gift-card', 'loyalty-points', 'promo-banner', 'product-bundles'],
  content: ['home-page', 'about-page', 'faq-page', 'contact-form', 'returns-page', 'store-locator',
    'careers-page', 'journal-page'],
  analytics: ['track-event', 'consent-banner', 'run-experiment', 'page-view', 'conversion-funnel'],
  api: ['api-client', 'fetch-products', 'fetch-customer', 'fetch-reviews', 'fetch-stock', 'fetch-stores',
    'refresh-token'],
  state: ['create-store', 'customer-state', 'catalog-state', 'ui-state', 'persist-state'],
}
const locales = ['en', 'de', 'fr', 'es', 'it', 'nl', 'sv', 'ja']
// Pages and widgets draw with the UI kit. Data modules call the API client
// or keep state. Every module outside lib uses a library helper, and each one
// after the first in its folder builds on its predecessor.
const usesUI = new Set(['catalog', 'search', 'account', 'payments', 'promotions', 'content'])
const camel = stem => stem.replace(/-(\w)/g, (_, letter) => letter.toUpperCase())

function modules() {
  const files = {}
  let index = 0
  for (const [folder, stems] of Object.entries(folders)) {
    stems.forEach((stem, position) => {
      const imports = new Map()
      const use = (path, name) => { if (path !== folder + '/' + stem) imports.set(name, path) }
      const helper = folders.lib[(index * 5 + 3) % folders.lib.length]
      if (folder !== 'lib') use('lib/' + helper, camel(helper))
      if (position) use(folder + '/' + stems[position - 1], camel(stems[position - 1]))
      if (usesUI.has(folder)) use('ui/' + folders.ui[index % folders.ui.length], camel(folders.ui[index % folders.ui.length]))
      if (folder === 'api' && position) use('api/api-client', 'apiClient')
      if (folder === 'state') use('lib/read-storage', 'readStorage')
      const lines = [...imports].map(([name, path]) => {
        const target = path.startsWith(folder + '/') ? './' + path.slice(folder.length + 1) : '../' + path
        return `import { ${name} } from '${target}.js'`
      })
      const calls = [...imports.keys()].reduce((inner, name) => `${name}(${inner})`, 'input')
      files[folder + '/' + stem + '.js'] = [...lines, ...(lines.length ? [''] : []),
        `export function ${camel(stem)}(input = {}) {`, `  return ${calls}`, '}', ''].join('\n')
      index++
    })
  }
  for (const locale of locales) {
    files['locales/' + locale + '.js'] = `import { translate } from '../lib/translate.js'\n\n` +
      `export const ${locale} = translate({ locale: '${locale}' })\n`
  }
  return files
}

/** Writes the checkout files and the storefront into `folder/checkout`, the
 * workspace name the rehearsal expects, and returns that path. */
export function writeStorefront(checkout, folder) {
  const project = join(folder, 'checkout')
  rmSync(project, { recursive: true, force: true })
  cpSync(checkout, project, { recursive: true })
  for (const [path, text] of Object.entries(modules())) {
    mkdirSync(join(project, path, '..'), { recursive: true })
    writeFileSync(join(project, path), text)
  }
  return project
}
