const {app,BrowserWindow,protocol,net,session,shell,ipcMain}=require('electron');
const path=require('path'),fs=require('fs'),os=require('os'),{pathToFileURL}=require('url');
protocol.registerSchemesAsPrivileged([{scheme:'app',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true,stream:true}}]);
const root=path.join(__dirname,'www');
app.setAppUserModelId('com.ggt.scanner');
app.whenReady().then(()=>{
  protocol.handle('app',req=>{let p=decodeURIComponent(new URL(req.url).pathname);if(p==='/'||!p)p='/index.html';const f=path.normalize(path.join(root,p));if(!f.startsWith(root))return new Response('no',{status:403});return net.fetch(pathToFileURL(f).toString())});
  session.defaultSession.setPermissionRequestHandler((wc,perm,cb)=>cb(['media','clipboard-sanitized-write','fullscreen','wakeLock'].includes(perm)));
  session.defaultSession.setPermissionCheckHandler((wc,perm)=>['media','clipboard-sanitized-write','fullscreen','wakeLock'].includes(perm));
  ipcMain.handle('print-pdf',async(e,bytes)=>{const f=path.join(os.tmpdir(),`ggt-print-${Date.now()}.pdf`);fs.writeFileSync(f,Buffer.from(bytes));
    const w=new BrowserWindow({width:900,height:1000,title:'Print – GG&T Scanner',webPreferences:{plugins:true}});w.setMenuBarVisibility(false);await w.loadURL(pathToFileURL(f).toString());return true});
  const win=new BrowserWindow({width:1280,height:900,title:'GG&T Scanner',backgroundColor:'#6b1f2e',webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true}});
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(({url})=>{if(/^https:\/\//i.test(url))shell.openExternal(url);return{action:'deny'}});
  win.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith('app://')){e.preventDefault();if(/^https:\/\//i.test(url))shell.openExternal(url)}});
  win.loadURL('app://scanner/index.html');
});
app.on('window-all-closed',()=>app.quit());
