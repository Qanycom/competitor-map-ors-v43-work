const { app, BrowserWindow, ipcMain, dialog, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

let mainWindow;
let db;
let SQL;

function getDbPath() {
  const dataDir = path.join(app.getPath('userData'), 'data');
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  return path.join(dataDir, 'competitor_map.sqlite');
}

function getWasmPath(file) {
  const devPath = path.join(app.getAppPath(), 'node_modules', 'sql.js', 'dist', file);
  if (fs.existsSync(devPath)) return devPath;
  return path.join(process.resourcesPath || '', 'app.asar.unpacked', 'node_modules', 'sql.js', 'dist', file);
}

function saveDatabase() {
  if (!db) return;
  const data = db.export();
  fs.writeFileSync(getDbPath(), Buffer.from(data));
}

function all(sql, params = {}) {
  const stmt = db.prepare(sql);
  const rows = [];
  try {
    stmt.bind(params);
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

function get(sql, params = {}) {
  return all(sql, params)[0];
}

function run(sql, params = {}) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    stmt.step();
  } finally {
    stmt.free();
  }
  saveDatabase();
  const row = get('SELECT last_insert_rowid() AS id');
  return { lastInsertRowid: row ? row.id : undefined };
}

async function openDatabase() {
  SQL = await initSqlJs({ locateFile: getWasmPath });
  const dbPath = getDbPath();
  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  db.run('PRAGMA foreign_keys = ON;');
  db.run(`
    CREATE TABLE IF NOT EXISTS chats (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS our_locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER,
      name TEXT NOT NULL,
      address TEXT,
      latitude REAL,
      longitude REAL,
      type TEXT NOT NULL DEFAULT 'apartment',
      description TEXT,
      links TEXT,
      photos TEXT,
      archived_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(chat_id) REFERENCES chats(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS competitors (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat_id INTEGER,
      name TEXT NOT NULL,
      address TEXT,
      latitude REAL,
      longitude REAL,
      status TEXT NOT NULL DEFAULT 'active',
      description TEXT,
      links TEXT,
      photos TEXT,
      archived_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(chat_id) REFERENCES chats(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS route_checks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      our_location_id INTEGER NOT NULL,
      competitor_id INTEGER NOT NULL,
      distance_text TEXT,
      distance_meters INTEGER,
      duration_text TEXT,
      duration_seconds INTEGER,
      checked_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(our_location_id) REFERENCES our_locations(id) ON DELETE CASCADE,
      FOREIGN KEY(competitor_id) REFERENCES competitors(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS map_tabs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      zoom INTEGER NOT NULL DEFAULT 12,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS call_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      competitor_id INTEGER,
      status TEXT NOT NULL DEFAULT 'waiting',
      result TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(competitor_id) REFERENCES competitors(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS competitor_archive (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      competitor_id INTEGER,
      archive_type TEXT NOT NULL DEFAULT 'archive',
      title TEXT,
      old_address TEXT,
      old_latitude REAL,
      old_longitude REAL,
      new_address TEXT,
      new_latitude REAL,
      new_longitude REAL,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(competitor_id) REFERENCES competitors(id) ON DELETE SET NULL
    );
  `);

  const existingOurColumns = all('PRAGMA table_info(our_locations)').map((row) => row.name);
  if (!existingOurColumns.includes('marker_color')) db.run("ALTER TABLE our_locations ADD COLUMN marker_color TEXT NOT NULL DEFAULT '#1f8bd6'");
  if (!existingOurColumns.includes('marker_emoji')) db.run("ALTER TABLE our_locations ADD COLUMN marker_emoji TEXT NOT NULL DEFAULT '🏠'");

  const existingCompetitorColumns = all('PRAGMA table_info(competitors)').map((row) => row.name);
  if (!existingCompetitorColumns.includes('competitor_type')) db.run("ALTER TABLE competitors ADD COLUMN competitor_type TEXT NOT NULL DEFAULT 'apartment'");
  if (!existingCompetitorColumns.includes('chat_id')) db.run("ALTER TABLE competitors ADD COLUMN chat_id INTEGER");
  if (!existingCompetitorColumns.includes('archived_at')) db.run("ALTER TABLE competitors ADD COLUMN archived_at TEXT");
  saveDatabase();

  const count = get('SELECT COUNT(*) AS count FROM chats').count;
  if (count === 0) {
    ['Чат 1', 'Чат 2', 'Чат 3', 'Чат 4'].forEach((name) => {
      run('INSERT INTO chats (name) VALUES (?)', [name]);
    });
  } else {
    saveDatabase();
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 920,
    minWidth: 1100,
    minHeight: 720,
    title: 'Карта конкурентов CRM',
    frame: false,
    titleBarStyle: 'hidden',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.setMenuBarVisibility(false);
  Menu.setApplicationMenu(null);

  const isDev = !app.isPackaged;
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }


  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url && /^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription) => {
    console.error('Renderer failed to load:', errorCode, errorDescription);
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('Renderer process gone:', details);
  });
}

function safeJson(value, fallback) {
  if (!value) return fallback;
  try { return JSON.parse(value); } catch { return fallback; }
}

function parseRow(row) {
  if (!row) return row;
  return {
    ...row,
    links: safeJson(row.links, []),
    photos: safeJson(row.photos, [])
  };
}

function toJson(value) {
  return JSON.stringify(Array.isArray(value) ? value : []);
}

function toNumberOrNull(value) {
  if (value === '' || value === undefined || value === null) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}


function coordsChanged(oldRow, payload) {
  const oldAddress = String(oldRow?.address || '').trim();
  const newAddress = String(payload.address || '').trim();
  const oldLat = oldRow?.latitude === null || oldRow?.latitude === undefined ? null : Number(oldRow.latitude);
  const oldLng = oldRow?.longitude === null || oldRow?.longitude === undefined ? null : Number(oldRow.longitude);
  const newLat = toNumberOrNull(payload.latitude);
  const newLng = toNumberOrNull(payload.longitude);
  const sameLat = (oldLat === null && newLat === null) || (Number.isFinite(oldLat) && Number.isFinite(newLat) && Math.abs(oldLat - newLat) < 0.000001);
  const sameLng = (oldLng === null && newLng === null) || (Number.isFinite(oldLng) && Number.isFinite(newLng) && Math.abs(oldLng - newLng) < 0.000001);
  return oldAddress !== newAddress || !sameLat || !sameLng;
}

function insertCompetitorArchive({ competitor_id, archive_type = 'archive', title = '', old_address = '', old_latitude = null, old_longitude = null, new_address = '', new_latitude = null, new_longitude = null, note = '' }) {
  const result = run(`
    INSERT INTO competitor_archive (competitor_id, archive_type, title, old_address, old_latitude, old_longitude, new_address, new_latitude, new_longitude, note)
    VALUES ($competitor_id, $archive_type, $title, $old_address, $old_latitude, $old_longitude, $new_address, $new_latitude, $new_longitude, $note)
  `, {
    $competitor_id: competitor_id || null,
    $archive_type: archive_type || 'archive',
    $title: title || '',
    $old_address: old_address || '',
    $old_latitude: toNumberOrNull(old_latitude),
    $old_longitude: toNumberOrNull(old_longitude),
    $new_address: new_address || '',
    $new_latitude: toNumberOrNull(new_latitude),
    $new_longitude: toNumberOrNull(new_longitude),
    $note: note || ''
  });
  return result.lastInsertRowid;
}

app.whenReady().then(async () => {
  await openDatabase();
  createWindow();
}).catch((error) => {
  console.error('Startup error:', error);
  dialog.showErrorBox('Ошибка запуска приложения', String(error && error.stack ? error.stack : error));
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});


ipcMain.handle('files:selectPhotos', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Выберите фото',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }
    ]
  });

  if (result.canceled) return [];

  return result.filePaths.map((filePath) => {
    const buffer = fs.readFileSync(filePath);
    const extension = path.extname(filePath).toLowerCase().replace('.', '');
    const mime = extension === 'jpg' ? 'jpeg' : extension;
    return {
      name: path.basename(filePath),
      dataUrl: `data:image/${mime};base64,${buffer.toString('base64')}`
    };
  });
});

ipcMain.handle('window:minimize', () => {
  mainWindow?.minimize();
});

ipcMain.handle('window:maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});

ipcMain.handle('window:close', () => {
  mainWindow?.close();
});

ipcMain.handle('db:getPath', () => getDbPath());

ipcMain.handle('links:openExternal', async (_event, url) => {
  const value = String(url || '').trim();
  if (!value) return false;
  const normalized = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  await shell.openExternal(normalized);
  return true;
});


ipcMain.handle('chats:list', () => {
  return all('SELECT * FROM chats ORDER BY id ASC');
});

ipcMain.handle('chats:create', (_, payload) => {
  const name = String(payload.name || '').trim();
  if (!name) throw new Error('Название чата обязательно');
  const result = run('INSERT INTO chats (name) VALUES (?)', [name]);
  return get('SELECT * FROM chats WHERE id = ?', [result.lastInsertRowid]);
});

ipcMain.handle('chats:update', (_, id, payload) => {
  const name = String(payload.name || '').trim();
  if (!name) throw new Error('Название чата обязательно');
  run('UPDATE chats SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [name, id]);
  return get('SELECT * FROM chats WHERE id = ?', [id]);
});

ipcMain.handle('chats:delete', (_, id) => {
  run('DELETE FROM chats WHERE id = ?', [id]);
  return { ok: true };
});

ipcMain.handle('ourLocations:list', () => {
  return all(`
    SELECT our_locations.*, chats.name AS chat_name
    FROM our_locations
    LEFT JOIN chats ON chats.id = our_locations.chat_id
    ORDER BY our_locations.updated_at DESC, our_locations.id DESC
  `).map(parseRow);
});

ipcMain.handle('ourLocations:create', (_, payload) => {
  const name = String(payload.name || '').trim().slice(0, 12);
  if (!name) throw new Error('Название локации обязательно');
  const result = run(`
    INSERT INTO our_locations (chat_id, name, address, latitude, longitude, type, marker_color, marker_emoji, description, links, photos)
    VALUES ($chat_id, $name, $address, $latitude, $longitude, $type, $marker_color, $marker_emoji, $description, $links, $photos)
  `, {
    $chat_id: payload.chat_id || null,
    $name: name,
    $address: payload.address || '',
    $latitude: toNumberOrNull(payload.latitude),
    $longitude: toNumberOrNull(payload.longitude),
    $type: payload.type || 'apartment',
    $marker_color: payload.marker_color || '#1f8bd6',
    $marker_emoji: payload.marker_emoji || '🏠',
    $description: payload.description || '',
    $links: toJson(payload.links),
    $photos: toJson(payload.photos)
  });
  return parseRow(get('SELECT * FROM our_locations WHERE id = ?', [result.lastInsertRowid]));
});

ipcMain.handle('ourLocations:update', (_, id, payload) => {
  const name = String(payload.name || '').trim().slice(0, 12);
  if (!name) throw new Error('Название локации обязательно');
  run(`
    UPDATE our_locations SET
      chat_id = $chat_id,
      name = $name,
      address = $address,
      latitude = $latitude,
      longitude = $longitude,
      type = $type,
      marker_color = $marker_color,
      marker_emoji = $marker_emoji,
      description = $description,
      links = $links,
      photos = $photos,
      updated_at = CURRENT_TIMESTAMP
    WHERE id = $id
  `, {
    $id: id,
    $chat_id: payload.chat_id || null,
    $name: name,
    $address: payload.address || '',
    $latitude: toNumberOrNull(payload.latitude),
    $longitude: toNumberOrNull(payload.longitude),
    $type: payload.type || 'apartment',
    $marker_color: payload.marker_color || '#1f8bd6',
    $marker_emoji: payload.marker_emoji || '🏠',
    $description: payload.description || '',
    $links: toJson(payload.links),
    $photos: toJson(payload.photos)
  });
  return parseRow(get('SELECT * FROM our_locations WHERE id = ?', [id]));
});

ipcMain.handle('ourLocations:delete', (_, id) => {
  run('DELETE FROM our_locations WHERE id = ?', [id]);
  return { ok: true };
});

ipcMain.handle('competitors:list', () => {
  return all(`
    SELECT competitors.*, chats.name AS chat_name
    FROM competitors
    LEFT JOIN chats ON chats.id = competitors.chat_id
    WHERE competitors.archived_at IS NULL
    ORDER BY competitors.updated_at DESC, competitors.id DESC
  `).map(parseRow);
});

ipcMain.handle('competitors:create', (_, payload) => {
  const name = String(payload.name || '').trim().slice(0, 12);
  if (!name) throw new Error('Название конкурента обязательно');
  const result = run(`
    INSERT INTO competitors (chat_id, name, address, latitude, longitude, status, competitor_type, description, links, photos)
    VALUES ($chat_id, $name, $address, $latitude, $longitude, $status, $competitor_type, $description, $links, $photos)
  `, {
    $chat_id: payload.chat_id || null,
    $name: name,
    $address: payload.address || '',
    $latitude: toNumberOrNull(payload.latitude),
    $longitude: toNumberOrNull(payload.longitude),
    $status: payload.status || 'active',
    $competitor_type: payload.competitor_type || 'apartment',
    $description: payload.description || '',
    $links: toJson(payload.links),
    $photos: toJson(payload.photos)
  });
  return parseRow(get('SELECT * FROM competitors WHERE id = ?', [result.lastInsertRowid]));
});

ipcMain.handle('competitors:update', (_, id, payload) => {
  const name = String(payload.name || '').trim().slice(0, 12);
  if (!name) throw new Error('Название конкурента обязательно');
  const oldRow = get('SELECT * FROM competitors WHERE id = ?', [id]);
  const shouldArchiveMove = oldRow && coordsChanged(oldRow, payload);
  run(`
    UPDATE competitors SET
      chat_id = $chat_id,
      name = $name,
      address = $address,
      latitude = $latitude,
      longitude = $longitude,
      status = $status,
      competitor_type = $competitor_type,
      description = $description,
      links = $links,
      photos = $photos,
      updated_at = CURRENT_TIMESTAMP
    WHERE id = $id
  `, {
    $id: id,
    $chat_id: payload.chat_id || null,
    $name: name,
    $address: payload.address || '',
    $latitude: toNumberOrNull(payload.latitude),
    $longitude: toNumberOrNull(payload.longitude),
    $status: payload.status || 'active',
    $competitor_type: payload.competitor_type || 'apartment',
    $description: payload.description || '',
    $links: toJson(payload.links),
    $photos: toJson(payload.photos)
  });
  if (shouldArchiveMove) {
    insertCompetitorArchive({
      competitor_id: id,
      archive_type: 'movement',
      title: 'Изменение адреса',
      old_address: oldRow.address || '',
      old_latitude: oldRow.latitude,
      old_longitude: oldRow.longitude,
      new_address: payload.address || '',
      new_latitude: payload.latitude,
      new_longitude: payload.longitude,
      note: 'Автоматически сохранено после изменения адреса/координат'
    });
  }
  return parseRow(get('SELECT * FROM competitors WHERE id = ?', [id]));
});

ipcMain.handle('competitors:delete', (_, id) => {
  run('DELETE FROM competitors WHERE id = ?', [id]);
  return { ok: true };
});




ipcMain.handle('competitorArchive:list', () => {
  return all(`
    SELECT competitor_archive.*, competitors.name AS competitor_name, competitors.status AS competitor_status, competitors.competitor_type AS competitor_type, competitors.address AS current_address, competitors.archived_at AS competitor_archived_at
    FROM competitor_archive
    LEFT JOIN competitors ON competitors.id = competitor_archive.competitor_id
    ORDER BY competitor_archive.created_at DESC, competitor_archive.id DESC
  `);
});

ipcMain.handle('competitorArchive:create', (_, payload) => {
  const competitor = payload.competitor_id ? get('SELECT * FROM competitors WHERE id = ?', [payload.competitor_id]) : null;
  const archiveId = insertCompetitorArchive({
    competitor_id: payload.competitor_id || null,
    archive_type: payload.archive_type || 'archive',
    title: payload.title || (payload.archive_type === 'movement' ? 'Перемещение' : 'Добавлено в архив'),
    old_address: payload.old_address || '',
    old_latitude: payload.old_latitude,
    old_longitude: payload.old_longitude,
    new_address: payload.new_address ?? competitor?.address ?? '',
    new_latitude: payload.new_latitude ?? competitor?.latitude,
    new_longitude: payload.new_longitude ?? competitor?.longitude,
    note: payload.note || ''
  });
  return get('SELECT * FROM competitor_archive WHERE id = ?', [archiveId]);
});

ipcMain.handle('competitorArchive:archiveCompetitor', (_, id, payload = {}) => {
  const competitor = get('SELECT * FROM competitors WHERE id = ?', [id]);
  if (!competitor) throw new Error('Конкурент не найден');

  // Не дублируем одного и того же конкурента в архиве.
  // Если он уже архивирован — просто возвращаем существующую запись.
  const existing = get(`
    SELECT * FROM competitor_archive
    WHERE competitor_id = ? AND archive_type = 'archive'
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `, [id]);

  if (!competitor.archived_at) {
    run('UPDATE competitors SET archived_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  }

  if (existing) return existing;

  const archiveId = insertCompetitorArchive({
    competitor_id: id,
    archive_type: 'archive',
    title: 'Конкурент добавлен в архив',
    new_address: competitor.address || '',
    new_latitude: competitor.latitude,
    new_longitude: competitor.longitude,
    note: payload.note || ''
  });
  return get('SELECT * FROM competitor_archive WHERE id = ?', [archiveId]);
});

ipcMain.handle('competitorArchive:restoreCompetitor', (_, id) => {
  const competitor = get('SELECT * FROM competitors WHERE id = ?', [id]);
  if (!competitor) throw new Error('Конкурент не найден');
  run('UPDATE competitors SET archived_at = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [id]);
  return parseRow(get('SELECT * FROM competitors WHERE id = ?', [id]));
});

ipcMain.handle('competitorArchive:delete', (_, id) => {
  run('DELETE FROM competitor_archive WHERE id = ?', [id]);
  return { ok: true };
});

ipcMain.handle('callLogs:list', () => {
  return all(`
    SELECT call_logs.*, competitors.name AS competitor_name, competitors.address AS competitor_address
    FROM call_logs
    LEFT JOIN competitors ON competitors.id = call_logs.competitor_id
    ORDER BY call_logs.updated_at DESC, call_logs.id DESC
  `);
});

ipcMain.handle('callLogs:create', (_, payload) => {
  const result = run(`
    INSERT INTO call_logs (competitor_id, status, result)
    VALUES ($competitor_id, $status, $result)
  `, {
    $competitor_id: payload.competitor_id || null,
    $status: payload.status || 'waiting',
    $result: payload.result || ''
  });
  return get('SELECT * FROM call_logs WHERE id = ?', [result.lastInsertRowid]);
});

ipcMain.handle('callLogs:update', (_, id, payload) => {
  run(`
    UPDATE call_logs SET
      competitor_id = $competitor_id,
      status = $status,
      result = $result,
      updated_at = CURRENT_TIMESTAMP
    WHERE id = $id
  `, {
    $id: id,
    $competitor_id: payload.competitor_id || null,
    $status: payload.status || 'waiting',
    $result: payload.result || ''
  });
  return get('SELECT * FROM call_logs WHERE id = ?', [id]);
});

ipcMain.handle('callLogs:delete', (_, id) => {
  run('DELETE FROM call_logs WHERE id = ?', [id]);
  return { ok: true };
});

ipcMain.handle('mapTabs:list', () => {
  return all('SELECT * FROM map_tabs ORDER BY updated_at DESC, id DESC');
});

ipcMain.handle('mapTabs:create', (_, payload) => {
  const name = String(payload.name || '').trim();
  if (!name) throw new Error('Название вкладки обязательно');
  const result = run(`
    INSERT INTO map_tabs (name, latitude, longitude, zoom)
    VALUES ($name, $latitude, $longitude, $zoom)
  `, {
    $name: name,
    $latitude: toNumberOrNull(payload.latitude) || 39.8283,
    $longitude: toNumberOrNull(payload.longitude) || -98.5795,
    $zoom: Number(payload.zoom) || 12
  });
  return get('SELECT * FROM map_tabs WHERE id = ?', [result.lastInsertRowid]);
});

ipcMain.handle('mapTabs:update', (_, id, payload) => {
  const name = String(payload.name || '').trim();
  if (!name) throw new Error('Название вкладки обязательно');
  run(`
    UPDATE map_tabs SET name = $name, latitude = $latitude, longitude = $longitude, zoom = $zoom, updated_at = CURRENT_TIMESTAMP
    WHERE id = $id
  `, {
    $id: id,
    $name: name,
    $latitude: toNumberOrNull(payload.latitude) || 39.8283,
    $longitude: toNumberOrNull(payload.longitude) || -98.5795,
    $zoom: Number(payload.zoom) || 12
  });
  return get('SELECT * FROM map_tabs WHERE id = ?', [id]);
});

ipcMain.handle('mapTabs:delete', (_, id) => {
  run('DELETE FROM map_tabs WHERE id = ?', [id]);
  return { ok: true };
});

ipcMain.handle('routes:saveCheck', (_, payload) => {
  const result = run(`
    INSERT INTO route_checks (our_location_id, competitor_id, distance_text, distance_meters, duration_text, duration_seconds)
    VALUES ($our_location_id, $competitor_id, $distance_text, $distance_meters, $duration_text, $duration_seconds)
  `, {
    $our_location_id: payload.our_location_id,
    $competitor_id: payload.competitor_id,
    $distance_text: payload.distance_text || '',
    $distance_meters: payload.distance_meters || null,
    $duration_text: payload.duration_text || '',
    $duration_seconds: payload.duration_seconds || null
  });
  return get('SELECT * FROM route_checks WHERE id = ?', [result.lastInsertRowid]);
});

ipcMain.handle('settings:get', (_, key) => {
  const row = get('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? row.value : '';
});

ipcMain.handle('settings:set', (_, key, value) => {
  run(`
    INSERT INTO settings (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `, [key, value]);
  return { ok: true };
});

ipcMain.handle('database:export', async () => {
  saveDatabase();
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Экспорт базы данных',
    defaultPath: 'competitor_map_backup.sqlite',
    filters: [{ name: 'SQLite database', extensions: ['sqlite'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  fs.copyFileSync(getDbPath(), result.filePath);
  return { ok: true, path: result.filePath };
});

ipcMain.handle('database:import', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Импорт базы данных',
    properties: ['openFile'],
    filters: [{ name: 'SQLite database', extensions: ['sqlite'] }]
  });
  if (result.canceled || !result.filePaths?.[0]) return { canceled: true };
  const source = result.filePaths[0];
  if (db) db.close();
  fs.copyFileSync(source, getDbPath());
  await openDatabase();
  return { ok: true, path: source };
});
