#!/usr/bin/env node
// Check the runtime before loading modules that need a current Node.js.
const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 13)) {
  console.error('OpenDevv needs Node.js 22.13 or newer. This is Node.js ' + process.versions.node + '.')
  process.exit(1)
}

// finish raises SIGINT, SIGTERM or SIGHUP again when one of them stopped the
// desktop app, so the shell sees it, and turns other results into exit codes.
import('../lib/cli.mjs')
  .then(async ({ main, finish }) => finish(await main(process.argv.slice(2))))
  .catch(error => {
    console.error('OpenDevv · ' + (error && error.message ? error.message : error))
    process.exitCode = 1
  })
