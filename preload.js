// Tells the Rekon pages they are running in the desktop app. Nothing else is exposed.
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('RK_DESKTOP', { platform: process.platform });
