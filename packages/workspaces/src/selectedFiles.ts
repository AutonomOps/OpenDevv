import { fsAccessSource } from './localfs'
import { Workspace } from './Workspace'
import { skipPath } from './paths'

type Grant = FileSystemFileHandle & {
  queryPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission?(options: { mode: 'readwrite' }): Promise<PermissionState>
}

// Deliberately omit directory creation and deletion. File grants never imply
// permission to create a sibling or reach a file of the same name elsewhere.
export async function selectedFiles(handles: Grant[], request = true) {
  const files = new Map<string, Grant>()
  for (const handle of handles) {
    if (handle.kind !== 'file' || skipPath(handle.name) || /[\\/]/.test(handle.name))
      throw new Error('Select individual project text files.')
    if (files.has(handle.name)) throw new Error('Select files with different names.')
    files.set(handle.name, handle)
  }
  if (!files.size) throw new Error('No files selected.')
  const permission = async (prompt: boolean) => {
    for (const handle of files.values()) {
      if (!handle.queryPermission) continue
      const options = { mode: 'readwrite' } as const
      if (await handle.queryPermission(options) === 'granted') continue
      if (!prompt || await handle.requestPermission?.(options) !== 'granted') return 'denied'
    }
    return 'granted'
  }
  if (await permission(request) !== 'granted') throw new Error('Write permission is required for the selected files.')
  const name = handles.length === 1 ? handles[0].name : handles[0].name + ' + ' + (handles.length - 1)
  const denied = () => { throw new Error('Only the selected files may be edited. Choose a folder to create or delete files.') }
  const scope = {
    name, entries: () => files.entries(),
    queryPermission: () => permission(false),
    requestPermission: () => permission(true),
    getFileHandle: (path: string) => files.get(path) ?? denied(),
    getDirectoryHandle: denied, removeEntry: denied,
  }
  const source = fsAccessSource(scope)
  const workspace = new Workspace({ kind: 'local', source, name, meta: { access: 'files' } })
  workspace.id = 'files:' + crypto.randomUUID()
  await workspace.scan()
  return workspace
}

export async function chooseFiles() {
  const browser = window as Window & { showOpenFilePicker?: (options: { multiple: boolean }) => Promise<Grant[]> }
  if (!browser.showOpenFilePicker) throw new Error('Use a Chromium browser to edit files directly.')
  const handles = await browser.showOpenFilePicker({ multiple: true })
  return { handles, workspace: await selectedFiles(handles) }
}
