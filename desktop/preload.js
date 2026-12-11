const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('ggt',{printPdf:bytes=>ipcRenderer.invoke('print-pdf',bytes),platform:'windows'});
