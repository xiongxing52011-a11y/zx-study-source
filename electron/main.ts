import { app, BrowserWindow, ipcMain, session, shell } from 'electron'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { appendFileSync } from 'node:fs'
import { closeDb, initDb } from './db/connection'
import { registerIpcHandlers } from './ipc'
import { runtimeConfig } from './config'

const APP_ID = 'com.zhengxian.study'

function bootLog(msg: string): void {
  try {
    appendFileSync(join(homedir(), 'AppData', 'Local', 'Temp', 'zx-enhance-boot.log'), `[${new Date().toISOString()}] ${msg}\n`)
  } catch {
    // 忽略日志失败
  }
}

function appIcon(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(app.getAppPath(), 'build', 'icon.png')
}

function registerWindowControls(): void {
  ipcMain.on('window:minimize', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.minimize()
  })
  ipcMain.on('window:toggle-maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
  ipcMain.on('window:close', (event) => {
    BrowserWindow.fromWebContents(event.sender)?.close()
  })
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    frame: false,
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    title: '正贤学习平台',
    icon: appIcon(),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  })

  const notifyMaximize = (): void => {
    window.webContents.send('window:maximize-change', window.isMaximized())
  }
  window.on('maximize', notifyMaximize)
  window.on('unmaximize', notifyMaximize)

  window.once('ready-to-show', () => window.show())

  window.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devServerUrl = runtimeConfig.rendererUrl
  if (devServerUrl) {
    void window.loadURL(devServerUrl)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}

app.setAppUserModelId(APP_ID)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

// 增强版与原版共用同一用户数据目录，保证账号、题库、练习进度不中断。
// 必须在 whenReady 之前设置；productName 仅影响显示名和可执行文件名。
if (app.isPackaged && process.platform === 'win32') {
  const legacyUserData = join(homedir(), 'AppData', 'Roaming', '正贤学习平台')
  app.setPath('userData', legacyUserData)
}

app.whenReady().then(() => {
  bootLog('whenReady start; userData=' + app.getPath('userData'))
  initDb()
  bootLog('db init ok')
  registerIpcHandlers()
  registerWindowControls()
  session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(permission === 'media')
  })
  session.defaultSession.setPermissionCheckHandler((_contents, permission) => permission === 'media')
  createWindow()
  bootLog('window created')

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}).catch((err) => {
  bootLog('FATAL ' + (err instanceof Error ? err.stack : String(err)))
})

app.on('window-all-closed', () => {
  closeDb()
  if (process.platform !== 'darwin') app.quit()
})
