import { readFile, readdir, copyFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Use the reference family names so that templates and canvas measurements agree.
export async function stageFonts(root) {
  const folder = join(root, 'vendor/fonts')
  await mkdir(folder, { recursive: true })
  await copyFile('node_modules/animate.css/animate.min.css', join(root, 'vendor/animate.css'))
  await copyFile('node_modules/animate.css/LICENSE', join(folder, 'animate.LICENSE'))
  await copyFile('node_modules/animate.css/animate.min.css', join(root, 'vendor/animate.css'))
  await copyFile('node_modules/animate.css/LICENSE', join(folder, 'animate.LICENSE'))
  const rules = []
  const manifest = JSON.parse(await readFile('package.json', 'utf8'))
  for (const name of Object.keys(manifest.dependencies).filter(n => n.startsWith('@fontsource')).sort()) {
    const source = join('node_modules', name)
    const family = JSON.parse(await readFile(join(source, 'metadata.json'), 'utf8')).family
    const fonts = (await readdir(join(source, 'files'))).sort()
    for (const file of fonts) {
      const face = file.match(/-latin-(wght|[1-9]00)-(normal|italic)\.woff2$/)
      if (!face) continue
      const weight = face[1] === 'wght' ? '100 900' : face[1]
      await copyFile(join(source, 'files', file), join(folder, file))
      rules.push('@font-face{font-family:"' + family + '";font-display:swap;font-weight:' + weight +
        ';font-style:' + face[2] + ';src:url("./fonts/' + file + '") format("woff2")}')
    }
    await copyFile(join(source, 'LICENSE'), join(folder, name.split('/')[1] + '.LICENSE'))
  }
  await writeFile(join(root, 'vendor/fonts.css'), rules.join('\n'))
}
