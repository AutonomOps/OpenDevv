import { createServer } from 'node:http'
import { createTrialHandler } from './index.js'

const trial = await createTrialHandler()
const server = createServer({ requestTimeout: 30_000, headersTimeout: 10_000 }, async (req, res) => {
  if (!(await trial(req, res))) res.writeHead(404).end()
})
server.listen(3001, '127.0.0.1')
function stop() {
  server.close()
  void trial.close()
}
process.once('SIGTERM', stop)
process.once('SIGINT', stop)
