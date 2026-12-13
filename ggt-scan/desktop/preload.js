const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('ggtscan',{
  saveFile:(rel,bytes)=>ipcRenderer.invoke('save-file',rel,bytes),
  openFolder:p=>ipcRenderer.invoke('open-folder',p||''),
  root:()=>ipcRenderer.invoke('root'),
  printPdf:bytes=>ipcRenderer.invoke('print-pdf',bytes),
  platform:'windows'
});
