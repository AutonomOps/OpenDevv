import { contextBridge, ipcRenderer } from 'electron'
import { createBridge } from '../../packages/runtime/host/bridge'

// No nodeIntegrationInSubFrames. Keep this check in case that preference is
// changed, and independently validate the caller in the main process.
if (process.isMainFrame && location.protocol === 'app:' && location.host === 'opendevv') {
  contextBridge.exposeInMainWorld('opendevvNative', createBridge(
    (method, ...args) => ipcRenderer.invoke('opendevv:invoke', method, args),
    process.platform,
    true,
  ))
}
