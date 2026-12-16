import { build } from 'esbuild'
import { cp, copyFile, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'

// All versions originate in the workspace lockfile. Keep the same paths for
// the desktop protocol and HTTP, including nested documentation pages.
const deps = resolve(import.meta.dirname, '../../node_modules')
const files = {
  'acorn/LICENSE': 'licenses/acorn.txt',
  'mermaid/dist/mermaid.min.js': 'mermaid.js',
  'pptxgenjs/dist/pptxgen.bundle.js': 'pptxgen.bundle.js',
  'html-to-image/dist/html-to-image.js': 'html-to-image.js',
  'jszip/dist/jszip.min.js': 'jszip.min.js',
  'world-atlas/countries-110m.json': 'countries-110m.json',
  '@phosphor-icons/core/dist/index.mjs': 'phosphor/catalog.js',
  'three/examples/jsm/libs/draco/draco_encoder.js': 'draco_encoder.js',
  'three/examples/jsm/libs/draco/draco_decoder.js': 'draco_decoder.js',
  'three/examples/jsm/libs/draco/README.md': 'licenses/Draco.md',
  'three/LICENSE': 'licenses/three.txt',
  'gltf-validator/LICENSE': 'licenses/gltf-validator.txt',
  'gltf-validator/NOTICES': 'licenses/gltf-validator-notices.txt',
  'meshoptimizer/LICENSE.md': 'licenses/meshoptimizer.md',
  'mermaid/LICENSE': 'licenses/mermaid.txt',
  '@phosphor-icons/core/LICENSE': 'licenses/phosphor.txt',
  'pptxgenjs/LICENSE': 'licenses/pptxgenjs.txt',
  'html-to-image/LICENSE': 'licenses/html-to-image.txt',
  'jszip/LICENSE.markdown': 'licenses/jszip.md',
  'world-atlas/LICENSE': 'licenses/world-atlas.txt',
  'typescript/LICENSE.txt': 'licenses/typescript.txt',
  'typescript/ThirdPartyNoticeText.txt': 'licenses/typescript-notices.txt'
}

export async function stageVendors(root) {
  const outdir = join(root, 'vendor')
  await Promise.all(['licenses', 'phosphor'].map(dir =>
    mkdir(join(outdir, dir), { recursive: true })))
  // A split ESM build keeps Three's constructors identical for all consumers.
  // Opening the app downloads neither the exporters nor the type checker.
  const modules = {
    three: 'three/build/three.module.js',
    OrbitControls: 'three/examples/jsm/controls/OrbitControls.js',
    OBJExporter: 'three/examples/jsm/exporters/OBJExporter.js',
    GLTFExporter: 'three/examples/jsm/exporters/GLTFExporter.js',
    GLTFLoader: 'three/examples/jsm/loaders/GLTFLoader.js',
    meshoptimizer: 'meshoptimizer/index.module.js',
    'gltf-validator': 'gltf-validator/module.mjs',
    typescript: 'typescript/lib/typescript.js'
  }
  await Promise.all([
    ...Object.entries(files).map(([source, dest]) =>
      copyFile(join(deps, source), join(outdir, dest))),
    cp(join(deps, '@phosphor-icons/core/assets'), join(outdir, 'phosphor/assets'), { recursive: true }),
    build({
      entryPoints: Object.entries(modules).map(([out, source]) => ({ out, in: join(deps, source) })),
      outdir, format: 'esm', platform: 'browser', target: 'es2022',
      bundle: true, splitting: true, minify: true, legalComments: 'inline'
    })
  ])
}
