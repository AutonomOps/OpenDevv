import { exercise } from './assertions.mjs'
import { normalizeDeck, styleDeck } from '../../packages/presentations/src/deck'
import { normalizeSummary, paginate, PAGE } from '../../packages/presentations/src/summary'
import { jpegPdf } from '../../packages/presentations/src/pdf'
import { GraphAttach } from '../../packages/presentations/src/graphAttach'
import { dropGraph } from '../../packages/graph/src/indexer'
import { setKvBackend } from '../../packages/workspaces/src/kv'

const cover = { type: 'slide.title', title: 'Quarterly review' }
const chart = { type: 'bar', labels: ['Jan', 'Feb'], values: [3, 7] }
const detail = { type: 'slide.bullets', title: 'Orders', notes: 'Explain the increase', data: { bullets: ['New orders'], chart } }
const deck = { title: 'Quarterly review', slides: [cover, detail] }
const intro = { title: deck.title, slides: [cover] }

// Use the same scripts as the presentation panel, with a separate document so
// the download interception cannot affect any other exporter or browser tab.
async function exporter(frame) {
  const w = frame.contentWindow
  const doc = w.document
  for (const path of ['/app/aiminds-export.js', '/vendor/jszip.min.js', '/vendor/pptxgen.bundle.js', '/vendor/html-to-image.js']) {
    await new Promise((resolve, reject) => {
      const script = doc.createElement('script')
      script.src = new URL(path, location.href).href
      script.onload = resolve
      script.onerror = () => reject(new Error('Failed to load ' + path))
      doc.head.append(script)
    })
  }
  return async (format, input) => {
    const urls = new Map()
    const downloads = []
    const create = w.URL.createObjectURL
    const click = w.HTMLAnchorElement.prototype.click
    w.URL.createObjectURL = blob => {
      const url = create.call(w.URL, blob)
      urls.set(url, blob)
      return url
    }
    w.HTMLAnchorElement.prototype.click = function () {
      // Intercept navigation only. PptxGenJS detaches its own link asynchronously.
      downloads.push({ name: this.download, blob: urls.get(this.href) })
    }
    try {
      await w.AIM_EXPORT.run('slides', format, input)
      if (downloads.length !== 1 || !downloads[0].blob) throw new Error('Expected one exported file')
      return downloads[0]
    } finally {
      w.HTMLAnchorElement.prototype.click = click
      w.URL.createObjectURL = create
      for (const url of urls.keys()) w.URL.revokeObjectURL(url)
    }
  }
}

async function attachment(project) {
  // Limit the graph's normal parse-cache writes to memory, then retire the
  // workspace so the next attachment cannot silently reuse it as a host graph.
  const cache = new Map()
  const states = []
  const panel = new GraphAttach(() => states.push(panel.status))
  let projectGraphId
  setKvBackend({
    async get(key) { return cache.get(key) },
    async set(key, value) { cache.set(key, value) },
    async del(key) { cache.delete(key) },
  })
  try {
    await panel.attach(project)
    // Detach clears the panel's graph reference. Save only the fixture's ID
    // so teardown can retire it without dropping a shared host graph.
    if (panel.origin === 'project') projectGraphId = panel.g.repoId
    const result = panel.context('How does checkout work?')
    const observation = [panel.origin, panel.error.startsWith('No project'), result?.text.includes('cart.ts:1') ?? false]
    panel.detach()
    if (panel.g !== null) throw new Error('Detached panel retained the graph')
    return [states, ...observation, panel.context('checkout'), panel.lit]
  } finally {
    if (projectGraphId) dropGraph(projectGraphId)
    setKvBackend(null)
    if (cache.size) throw new Error('Unexpected graph cache entry')
  }
}

const values = (xml, tag) => [...new DOMParser().parseFromString(xml, 'application/xml')
  .getElementsByTagName(tag)].map(node => node.textContent)

async function verifyPdf(colors) {
  const canvas = document.createElement('canvas')
  canvas.width = 16
  canvas.height = 24
  const ctx = canvas.getContext('2d')
  const pages = colors.map(color => {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, 16, 24)
    const data = atob(canvas.toDataURL('image/jpeg').split(',')[1])
    return { pxW: 16, pxH: 24, jpeg: Uint8Array.from(data, c => c.charCodeAt(0)) }
  })
  const file = jpegPdf(pages, 595.28, 841.89, deck.title)
  // Single-byte decoding keeps the PDF's byte offsets valid across JPEG streams.
  const pdf = new TextDecoder('latin1').decode(await file.arrayBuffer())
  const offset = Number(pdf.match(/startxref\n(\d+)\n%%EOF/)[1])
  return [file.type, pdf.startsWith('%PDF-1.4'), pdf.slice(offset, offset + 4),
    pdf.match(/\/Count (\d+)/)[1], pdf.match(/\/MediaBox \[0 0 595\.28 841\.89\]/g)?.length ?? 0,
    pdf.match(/\/Filter \/DCTDecode/g)?.length ?? 0]
}

export async function run() {
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;left:-2000px;top:0;width:640px;height:360px'
  document.body.append(frame)
  try {
    const save = await exporter(frame)
    const pptx = async input => {
      const { blob, name } = await save('pptx-edit', input)
      const zip = await frame.contentWindow.JSZip.loadAsync(blob, { checkCRC32: true })
      return { name, zip, xml: path => zip.file(path).async('string') }
    }
    async function images(input) {
      const doc = frame.contentDocument
      const el = doc.createElement('div')
      doc.body.append(el)
      for (const spec of input.slides) {
        const slide = doc.createElement('section')
        slide.dataset.slide = ''
        slide.style.cssText = 'width:640px;height:360px;font:32px sans-serif'
        slide.textContent = spec.title
        el.append(slide)
      }
      try {
        const { name, blob } = await save('pptx', { ...input, el })
        const zip = await frame.contentWindow.JSZip.loadAsync(blob, { checkCRC32: true })
        const images = zip.file(/^ppt\/media\/.+\.png$/)
        const first = await zip.file('ppt/slides/slide1.xml').async('string')
        const png = await images[0].async('uint8array')
        return [name, images.length, first.includes('<p:pic>'), first.includes('descr="Quarterly review"'), [...png.slice(0, 4)]]
      } catch (error) {
        if (error.message === 'Open the deck first, then export.') return error.message
        throw error
      } finally {
        el.remove()
      }
    }

    const rows = Array.from({ length: 24 }, (_, i) => ['Order ' + (i + 1)])
    return await exercise([
      ['Slide outline follows presentation order', async input => {
        const { name, blob } = await save('md', input)
        return [name, (await blob.text()).split('\n').filter(line => line.startsWith('#'))]
      }, deck, { title: deck.title }, ['quarterly-review.md', ['# Quarterly review', '## 1. Quarterly review', '## 2. Orders']],
      ['quarterly-review.md', ['# Quarterly review']]],
      ['Slide layouts retain content between title and closing', input => {
        const data = normalizeDeck(input)
        return data && styleDeck(data, 'Orders').slides.map(s => [s.type, s.data.layout ?? s.data.bullets ?? s.data.cta])
      }, [detail], [], [['slide.title', 'center'], ['slide.bullets', ['New orders']], ['slide.closing', 'Questions?']], null],
      ['PowerPoint chart has series and embedded workbook', async input => {
        const { zip, xml } = await pptx(input)
        // PptxGenJS advances chart IDs across successive exports.
        const charts = zip.file(/^ppt\/charts\/chart\d+\.xml$/)
        const rels = await xml('ppt/slides/_rels/slide2.xml.rels')
        return [zip.file(/^ppt\/embeddings\/.+\.xlsx$/).length, charts.length,
          charts.length ? rels.includes('Target="/' + charts[0].name + '"') : false,
          charts.length ? values(await xml(charts[0].name), 'c:v') : []]
      }, deck, { ...deck, slides: [cover, { ...detail, data: { bullets: ['New orders'] } }] },
      [1, 1, true, ['Orders', 'Jan', 'Feb', '3', '7']], [0, 0, false, []]],
      ['Editable PowerPoint keeps bullets as native text', async input => {
        const { xml } = await pptx(input)
        const slide = await xml('ppt/slides/slide2.xml')
        return [values(slide, 'a:t'), slide.includes('<a:buChar'), slide.includes('<p:pic>')]
      }, deck, { ...deck, slides: [cover, { ...detail, data: {} }] },
      [['Orders', 'New orders', '2'], true, false], [['Orders', '2'], false, false]],
      ['Speaker notes stay separate from slide content', async input => {
        const { xml } = await pptx(input)
        return [values(await xml('ppt/notesSlides/notesSlide2.xml'), 'a:t'),
          (await xml('ppt/slides/slide2.xml')).includes('Explain the increase')]
      }, deck, { ...deck, slides: [cover, { ...detail, notes: '' }] }, [['Explain the increase', '2'], false], [['', '2'], false]],
      ['PowerPoint output embeds the captured slide', images, intro, { slides: [] },
        ['quarterly-review.pptx', 1, true, true, [137, 80, 78, 71]], 'Open the deck first, then export.'],
      ['A4 summary retains section and source citations', input => {
        const summary = normalizeSummary(input, deck.title)
        return summary && [PAGE.w, PAGE.h, paginate(summary, []).map(p => [p.kind, p.blocks.map(b => b.text ?? b.items)])]
      }, { sections: [{ title: 'Cart', body: 'Review totals', files: ['cart.ts:1'] }] }, { sections: [] },
      [794, 1123, [['cover', []], ['body', ['Cart', 'Review totals', ['cart.ts:1']]]]], null],
      ['PDF pagination splits tables in reading order', data => {
        const summary = normalizeSummary({ abstract: 'Orders', sections: [{ heading: 'Orders', table: { columns: ['Ref'], rows: data } }] }, deck.title)
        return paginate(summary, []).map(p => [p.kind, p.blocks.map(b => b.t === 'table' ? [b.rows.length, b.rows[0][0], b.rows.at(-1)[0]] : b.text)])
      }, rows, [], [['cover', []], ['body', ['Orders', [12, 'Order 1', 'Order 12']]], ['body', [[12, 'Order 13', 'Order 24']]]], [['cover', []]]],
      ['Graph attachment cites project code and detaches', attachment,
        { name: 'Orders', files: [{ path: 'cart.ts', text: 'export function checkout() {return 7}' }] }, null,
        [['indexing', 'ready', 'ready', 'off'], 'project', false, true, null, []], [['indexing', 'error', 'off'], '', true, false, null, []]],
      ['PDF export has matching pages images and cross reference', verifyPdf, ['white', 'black'], [],
        ['application/pdf', true, 'xref', '2', 2, 2], ['application/pdf', true, 'xref', '0', 0, 0]],
    ])
  } finally {
    frame.remove()
  }
}
