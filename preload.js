const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  ping: () => ipcRenderer.invoke('ping'),
  productsList: () => ipcRenderer.invoke('products:list'),
  productsByColor: (color) => ipcRenderer.invoke('products:byColor', color),
  productsCreate: (data) => ipcRenderer.invoke('products:create', data),
  productsUpdate: (id, data) => ipcRenderer.invoke('products:update', id, data),
  productsDelete: (id) => ipcRenderer.invoke('products:delete', id),
  looksList: () => ipcRenderer.invoke('looks:list'),
  looksCreate: (data) => ipcRenderer.invoke('looks:create', data)
});