const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('crmApi', {
  getDbPath: () => ipcRenderer.invoke('db:getPath'),

  listChats: () => ipcRenderer.invoke('chats:list'),
  createChat: (payload) => ipcRenderer.invoke('chats:create', payload),
  updateChat: (id, payload) => ipcRenderer.invoke('chats:update', id, payload),
  deleteChat: (id) => ipcRenderer.invoke('chats:delete', id),

  listOurLocations: () => ipcRenderer.invoke('ourLocations:list'),
  createOurLocation: (payload) => ipcRenderer.invoke('ourLocations:create', payload),
  updateOurLocation: (id, payload) => ipcRenderer.invoke('ourLocations:update', id, payload),
  deleteOurLocation: (id) => ipcRenderer.invoke('ourLocations:delete', id),

  listCompetitors: () => ipcRenderer.invoke('competitors:list'),
  createCompetitor: (payload) => ipcRenderer.invoke('competitors:create', payload),
  updateCompetitor: (id, payload) => ipcRenderer.invoke('competitors:update', id, payload),
  deleteCompetitor: (id) => ipcRenderer.invoke('competitors:delete', id),

  listCompetitorArchive: () => ipcRenderer.invoke('competitorArchive:list'),
  createCompetitorArchive: (payload) => ipcRenderer.invoke('competitorArchive:create', payload),
  archiveCompetitor: (id, payload) => ipcRenderer.invoke('competitorArchive:archiveCompetitor', id, payload),
  restoreCompetitor: (id) => ipcRenderer.invoke('competitorArchive:restoreCompetitor', id),
  deleteCompetitorArchive: (id) => ipcRenderer.invoke('competitorArchive:delete', id),

  saveRouteCheck: (payload) => ipcRenderer.invoke('routes:saveCheck', payload),

  listCallLogs: () => ipcRenderer.invoke('callLogs:list'),
  createCallLog: (payload) => ipcRenderer.invoke('callLogs:create', payload),
  updateCallLog: (id, payload) => ipcRenderer.invoke('callLogs:update', id, payload),
  deleteCallLog: (id) => ipcRenderer.invoke('callLogs:delete', id),

  listMapTabs: () => ipcRenderer.invoke('mapTabs:list'),
  createMapTab: (payload) => ipcRenderer.invoke('mapTabs:create', payload),
  updateMapTab: (id, payload) => ipcRenderer.invoke('mapTabs:update', id, payload),
  deleteMapTab: (id) => ipcRenderer.invoke('mapTabs:delete', id),

  getSetting: (key) => ipcRenderer.invoke('settings:get', key),
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', key, value),

  exportDatabase: () => ipcRenderer.invoke('database:export'),
  importDatabase: () => ipcRenderer.invoke('database:import'),
  selectPhotoFiles: () => ipcRenderer.invoke('files:selectPhotos'),
  openExternalLink: (url) => ipcRenderer.invoke('links:openExternal', url),

  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowMaximize: () => ipcRenderer.invoke('window:maximize'),
  windowClose: () => ipcRenderer.invoke('window:close')
});
