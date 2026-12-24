import { app, BrowserWindow, dialog, ipcMain, session } from 'electron';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createNativeClient } from './generated/client.mjs';
import { openDeviceSink } from './device-save.mjs';

const client = createNativeClient({ fetchImpl: fetch, uuid: randomUUID });
const page = new URL('./dist/index.html', import.meta.url);
let window;
let transfer;
const handlers = {
  pair: (code) => client.pair(code),
  list: () => client.list(),
  inspect: (url) => client.inspect(url),
  download: (id, option) => client.download(id, option),
  control: (id, action, version) => client.control(id, action, version),
  logout: () => client.logout(),
  abortSave: () => {
    transfer?.abort();
    return true;
  },
  async save(id) {
    if (transfer) throw new Error('TRANSFER_BUSY');
    const current = new AbortController();
    transfer = current;
    try {
      if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) throw new Error('INVALID_JOB');
      const result = await dialog.showSaveDialog(window, {
        title: 'Save verified video',
        defaultPath: `udm-${id}.mp4`,
        filters: [{ name: 'MP4 video', extensions: ['mp4'] }],
      });
      if (result.canceled || current.signal.aborted) return { canceled: true };
      const destination = result.filePath;
      const hash = createHash('sha256');
      return await client.deliver(id, {
        signal: current.signal,
        hash: { update: (chunk) => hash.update(chunk), hex: () => hash.digest('hex') },
        openSink: () => openDeviceSink(destination),
      });
    } finally {
      transfer = undefined;
    }
  },
};

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );
  session.defaultSession.setPermissionCheckHandler(() => false);
  // Renderer never needs to speak HTTP, including to the loopback service.
  session.defaultSession.webRequest.onBeforeRequest((details, callback) =>
    callback({ cancel: !details.url.startsWith(new URL('./dist/', import.meta.url).href) }),
  );
  window = new BrowserWindow({
    width: 1024,
    height: 760,
    minWidth: 700,
    minHeight: 500,
    webPreferences: {
      preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      devTools: false,
    },
  });
  window.removeMenu();
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  for (const [name, handler] of Object.entries(handlers)) {
    ipcMain.handle(`udm:${name}`, async (event, ...args) => {
      if (
        event.sender !== window?.webContents ||
        event.senderFrame !== window?.webContents.mainFrame ||
        event.senderFrame.url !== page.href
      )
        throw new Error('SENDER_DENIED');
      try {
        return { ok: true, value: await handler(...args) };
      } catch {
        return { ok: false, error: 'Operation failed. Check pairing, service and destination.' };
      }
    });
  }
  window.on('closed', () => {
    transfer?.abort();
    window = undefined;
  });
  void window.loadFile(fileURLToPath(page));
});
app.on('window-all-closed', () => app.quit());
