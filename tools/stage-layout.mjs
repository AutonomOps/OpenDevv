import { constants } from 'node:fs'
import { copyFile, mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'

// Several packages contribute pages at the root and under shared directories.
// Recursive cp with errorOnExist also rejects existing directories on newer
// Node releases. Merge directories, but give every file exactly one owner.
export async function stageLayout(source, destination) {
  await mkdir(destination, { recursive: true })
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const from = join(source, entry.name)
    const to = join(destination, entry.name)
    if (entry.isDirectory()) await stageLayout(from, to)
    else if (entry.isFile()) await copyFile(from, to, constants.COPYFILE_EXCL)
    else throw new Error('Unsupported layout entry ' + from)
  }
}
