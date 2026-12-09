const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron')
const fs = require('fs')
const path = require('path')

let mainWindow = null

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    title: '万开 OmniOpen',
    backgroundColor: '#f6f8f7',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  if (app.isPackaged) {
    mainWindow.loadFile(path.join(__dirname, '..', 'web-dist', 'index.html'))
  } else {
    mainWindow.loadURL('http://localhost:5173')
    mainWindow.webContents.openDevTools({ mode: 'detach' })
  }

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
}

function sendFiles(filePaths) {
  const valid = filePaths.filter((item) => {
    try { return fs.statSync(item).isFile() } catch { return false }
  })
  if (!valid.length || !mainWindow) return
  if (mainWindow.webContents.isLoading()) {
    mainWindow.webContents.once('did-finish-load', () => mainWindow.webContents.send('file:open', valid))
  } else {
    mainWindow.webContents.send('file:open', valid)
  }
}

ipcMain.handle('file:read', async (_event, filePath) => {
  const buffer = await fs.promises.readFile(filePath)
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
})

ipcMain.handle('file:stats', async (_event, filePath) => {
  const stat = await fs.promises.stat(filePath)
  return { size: stat.size, mtime: stat.mtimeMs }
})

ipcMain.handle('app:version', () => app.getVersion())

app.whenReady().then(() => {
  if (process.env.OMNIOPEN_DEBUG) console.log('[OmniOpen] ready, packaged:', app.isPackaged)
  createWindow()
  if (process.env.OMNIOPEN_DEBUG) console.log('[OmniOpen] window created')
  if (app.isPackaged) {
    sendFiles(process.argv.slice(1).filter((arg) => !arg.startsWith('-')))
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('open-file', (event, filePath) => {
  event.preventDefault()
  sendFiles([filePath])
})
