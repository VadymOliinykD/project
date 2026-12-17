require('dotenv').config();
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

function getStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  try {
    const raw = fs.readFileSync(getStatePath(), 'utf8');
    const state = JSON.parse(raw);
    if (state && typeof state.width === 'number' && typeof state.height === 'number') {
      return state;
    }
  } catch (err) {
    // Файл ще не існує або пошкоджений — використаємо значення за замовчуванням
  }
  return { width: 1100, height: 750 };
}

function saveWindowState(win) {
  if (win.isDestroyed()) return;
  const bounds = win.getBounds();
  try {
    fs.writeFileSync(getStatePath(), JSON.stringify(bounds, null, 2), 'utf8');
  } catch (err) {
    console.error('Не вдалося зберегти стан вікна:', err.message);
  }
}
const db = require('./db');
function createWindow() {
  const state = loadWindowState();
  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 1024,
    minHeight: 700,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.on('close', () => saveWindowState(win));
  win.loadFile('index.html');
}
// Обгортка для каналів: завжди повертає { ok: true, data }
// або { ok: false, error: 'текст' }
function handle(channel, fn) {
 ipcMain.handle(channel, async (event, ...args) => {
 try {
 return { ok: true, data: await fn(...args) };
 } catch (err) {
 return { ok: false, error: err.message };
 }
 });
}
handle('ping', async () => 'pong');
handle('products:list', () => db.listProducts());
handle('products:byColor', (color) => {
  if (typeof color !== 'string' || color.length > 30) {
    throw new Error('Некоректний колір для фільтрації');
  }
  return db.listProductsByColor(color);
});
handle('products:create', (data) => db.createProduct(data));
handle('products:update', (id, data) => db.updateProduct(id, data));
handle('products:delete', (id) => db.removeProduct(id));
handle('looks:list', () => db.listLooks());
handle('looks:create', (data) => db.addLook(data));
app.whenReady().then(async () => {
 try {
 await db.connect();
 } catch (err) {
 console.error(err.message); // програма все одно відкриється
 }
 createWindow();
 app.on('activate', () => {
 if (BrowserWindow.getAllWindows().length === 0) createWindow();
 });
});
app.on('before-quit', () => { db.close(); });
app.on('window-all-closed', () => {
 if (process.platform !== 'darwin') app.quit();
});