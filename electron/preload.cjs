const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('omniopen', {
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  fileStats: (filePath) => ipcRenderer.invoke('file:stats', filePath),
  version: () => ipcRenderer.invoke('app:version'),
  onOpenFiles: (callback) => {
    ipcRenderer.on('file:open', (_event, paths) => callback(paths))
  },
  isElectron: true,
})
