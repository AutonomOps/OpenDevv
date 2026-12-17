import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'

// Serve the same offline player the README links to. Keep the movie and
// authoring assets out of desktop builds and the initial workspace payload.
// The directory must be a real path, normally docs/tour in a checkout.
const resources = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['tour.js', 'text/javascript; charset=utf-8'],
  ['films.js', 'text/javascript; charset=utf-8'],
  ['transcript.js', 'text/javascript; charset=utf-8'],
  ['intro-transcript.js', 'text/javascript; charset=utf-8'],
  ['overview-transcript.js', 'text/javascript; charset=utf-8'],
  ['tour.css', 'text/css; charset=utf-8'],
  ['opendevv.mp4', 'video/mp4'],
  ['intro.mp4', 'video/mp4'],
  ['overview.mp4', 'video/mp4'],
])

export async function serveTour(directory: string, url: string, req: IncomingMessage, res: ServerResponse) {
  if (url === '/tour') {
    res.writeHead(302, { Location: '/tour/' })
    return res.end()
  }
  const name = url.slice('/tour/'.length) || 'index.html'
  const type = resources.get(name)
  const file = join(directory, name)
  // A listed film may not be rendered yet. Answer 404 until its file exists.
  if (!type || await realpath(file).catch(() => undefined) !== file) {
    res.writeHead(404)
    return res.end()
  }

  const { size } = await stat(file)
  res.setHeader('Content-Type', type)
  res.setHeader('Cache-Control', 'no-cache')
  let start = 0
  let end = size - 1
  if (type === 'video/mp4') {
    res.setHeader('Accept-Ranges', 'bytes')
    // The native player seeks with single byte ranges. Ignore unsupported
    // range units and multipart requests and send the full representation.
    const range = req.method === 'GET' && /^bytes=(\d*)-(\d*)$/i.exec(req.headers.range ?? '')
    if (range && (range[1] || range[2])) {
      start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
      if (range[1] && range[2]) end = Math.min(end, Number(range[2]))
      if (start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + size })
        return res.end()
      }
      res.statusCode = 206
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
    }
  }
  res.setHeader('Content-Length', end - start + 1)
  if (req.method === 'HEAD') return res.end()
  await pipeline(createReadStream(file, { start, end }), res)
}
