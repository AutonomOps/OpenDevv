import { build } from 'esbuild'

const root = import.meta.dirname
await Promise.all([
  build({
    absWorkingDir: root, entryPoints: ['preload.ts'], outfile: 'build/preload.cjs',
    bundle: true, platform: 'node', format: 'cjs', external: ['electron'],
  }),
  build({
    absWorkingDir: root, entryPoints: ['../companion/browser.ts'], outfile: '../companion/build/bridge.js',
    bundle: true, platform: 'browser', format: 'iife',
  }),
])
