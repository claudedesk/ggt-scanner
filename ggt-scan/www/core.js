/* GGT Scan image engine. Runs in a Web Worker, or on the main thread as a fallback. */
function mk(w,h){w=Math.max(1,Math.round(w));h=Math.max(1,Math.round(h));if(typeof OffscreenCanvas!=='undefined')return new OffscreenCanvas(w,h);const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function toBlob(c,type,q){return c.convertToBlob?c.convertToBlob({type,quality:q}):new Promise(r=>c.toBlob(r,type,q))}
const FULL=[[0,0],[1,0],[1,1],[0,1]];
const clamp=v=>v<0?0:v>255?255:v;

/* ---------- finding pages and objects ---------- */
function comps(img,invert){
  const S=320/Math.max(img.width,img.height),w=Math.max(8,Math.round(img.width*S)),h=Math.max(8,Math.round(img.height*S));
  const c=mk(w,h),x=c.getContext('2d');x.drawImage(img,0,0,w,h);const d=x.getImageData(0,0,w,h).data;
  const n=w*h,g=new Uint8Array(n),hist=new Float64Array(256);
  for(let i=0;i<n;i++){let v=(d[i*4]*77+d[i*4+1]*150+d[i*4+2]*29)>>8;if(invert)v=255-v;g[i]=v;hist[v]++}
  let sa=0;for(let i=0;i<256;i++)sa+=i*hist[i];
  let wb=0,sb=0,best=0,t=128;
  for(let i=0;i<256;i++){wb+=hist[i];if(!wb)continue;const wf=n-wb;if(!wf)break;sb+=i*hist[i];const mb=sb/wb,mf=(sa-sb)/wf,v=wb*wf*(mb-mf)**2;if(v>best){best=v;t=i}}
  const lab=new Int32Array(n),q=new Int32Array(n),sizes=[0];let id=0;
  for(let s=0;s<n;s++){if(g[s]<=t||lab[s])continue;id++;let hd=0,tl=0;q[tl++]=s;lab[s]=id;
    while(hd<tl){const p=q[hd++],px=p%w,py=(p-px)/w;
      if(px>0&&!lab[p-1]&&g[p-1]>t){lab[p-1]=id;q[tl++]=p-1}
      if(px<w-1&&!lab[p+1]&&g[p+1]>t){lab[p+1]=id;q[tl++]=p+1}
      if(py>0&&!lab[p-w]&&g[p-w]>t){lab[p-w]=id;q[tl++]=p-w}
      if(py<h-1&&!lab[p+w]&&g[p+w]>t){lab[p+w]=id;q[tl++]=p+w}}
    sizes.push(tl)}
  return{w,h,n,lab,sizes};
}
function quadsOf(C,ids){
  const ex=new Map();ids.forEach(i=>ex.set(i,{tl:[0,0,1e9],tr:[0,0,-1e9],br:[0,0,-1e9],bl:[0,0,-1e9]}));
  const{w,h,n,lab}=C;
  for(let p=0;p<n;p++){const e=ex.get(lab[p]);if(!e)continue;const X=p%w,Y=(p-X)/w;
    if(X+Y<e.tl[2])e.tl=[X,Y,X+Y];if(X-Y>e.tr[2])e.tr=[X,Y,X-Y];if(X+Y>e.br[2])e.br=[X,Y,X+Y];if(Y-X>e.bl[2])e.bl=[X,Y,Y-X]}
  return ids.map(i=>{const e=ex.get(i);return[e.tl,e.tr,e.br,e.bl].map(p=>[(p[0]+.5)/w,(p[1]+.5)/h])});
}
const area=q=>{let a=0;for(let i=0;i<4;i++){const p=q[i],r=q[(i+1)%4];a+=p[0]*r[1]-r[0]*p[1]}return Math.abs(a/2)};
function detect(img){
  const C=comps(img,false);let bl=0,bs=0;C.sizes.forEach((s,i)=>{if(s>bs){bs=s;bl=i}});
  if(bs<C.n*.12||bs>C.n*.97)return null;
  const q=quadsOf(C,[bl])[0];return area(q)<.1?null:q;
}
function detectMulti(img){
  for(const inv of[false,true]){
    const C=comps(img,inv),ids=[];C.sizes.forEach((s,i)=>{if(i&&s>C.n*.012&&s<C.n*.9)ids.push(i)});
    if(!ids.length)continue;
    const qs=quadsOf(C,ids).filter(q=>area(q)>.01&&!(q.every(p=>p[0]<.02||p[0]>.98||p[1]<.02||p[1]>.98)));
    if(qs.length){qs.sort((a,b)=>{const ay=(a[0][1]+a[2][1])/2,by=(b[0][1]+b[2][1])/2;return Math.abs(ay-by)>.12?ay-by:(a[0][0]+a[2][0])-(b[0][0]+b[2][0])});return qs.slice(0,20)}
  }
  return[];
}
function warp(img,qn,max){
  const W=img.width,H=img.height,P=qn.map(p=>[p[0]*W,p[1]*H]),D=(a,b)=>Math.hypot(P[a][0]-P[b][0],P[a][1]-P[b][1]);
  let ow=Math.max(D(0,1),D(3,2)),oh=Math.max(D(0,3),D(1,2));const s=Math.min(1,(max||1e5)/Math.max(ow,oh));ow=Math.max(1,Math.round(ow*s));oh=Math.max(1,Math.round(oh*s));
  const sc=mk(W,H),sx=sc.getContext('2d');sx.drawImage(img,0,0);const sd=sx.getImageData(0,0,W,H).data;
  const[x0,y0]=P[0],[x1,y1]=P[1],[x2,y2]=P[2],[x3,y3]=P[3];
  const dx1=x1-x2,dx2=x3-x2,dx3=x0-x1+x2-x3,dy1=y1-y2,dy2=y3-y2,dy3=y0-y1+y2-y3,den=dx1*dy2-dx2*dy1||1e-9;
  const G=(dx3*dy2-dx2*dy3)/den,Hh=(dx1*dy3-dx3*dy1)/den,a=x1-x0+G*x1,b=x3-x0+Hh*x3,d=y1-y0+G*y1,e=y3-y0+Hh*y3;
  const oc=mk(ow,oh),ox=oc.getContext('2d'),out=ox.createImageData(ow,oh),o=out.data;
  for(let j=0;j<oh;j++){const v=(j+.5)/oh;for(let i=0;i<ow;i++){const u=(i+.5)/ow,z=G*u+Hh*v+1;
    let X=(a*u+b*v+x0)/z-.5,Y=(d*u+e*v+y0)/z-.5;if(X<0)X=0;if(Y<0)Y=0;if(X>W-1.001)X=W-1.001;if(Y>H-1.001)Y=H-1.001;
    const xi=X|0,yi=Y|0,fx=X-xi,fy=Y-yi,k=(yi*W+xi)*4,k2=k+W*4,oi=(j*ow+i)*4;
    for(let c=0;c<3;c++){const t=sd[k+c]+(sd[k+4+c]-sd[k+c])*fx,bt=sd[k2+c]+(sd[k2+4+c]-sd[k2+c])*fx;o[oi+c]=t+(bt-t)*fy}o[oi+3]=255}}
  ox.putImageData(out,0,0);return oc;
}
function scaleTo(img,max){const s=Math.min(1,max/Math.max(img.width,img.height)),c=mk(img.width*s,img.height*s);c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c}

/* ---------- colour modes: color, gray, bw, stamp, none ---------- */
function colorMode(c,mode){
  if(!mode||mode==='none')return c;
  const w=c.width,h=c.height,x=c.getContext('2d'),im=x.getImageData(0,0,w,h),d=im.data,B=Math.max(12,Math.round(Math.max(w,h)/40)),bw=Math.ceil(w/B),bh=Math.ceil(h/B);
  let bg=new Float32Array(bw*bh);
  for(let y=0;y<h;y+=2)for(let X=0;X<w;X+=2){const k=(y*w+X)*4,v=(d[k]*77+d[k+1]*150+d[k+2]*29)>>8,bi=((y/B)|0)*bw+((X/B)|0);if(v>bg[bi])bg[bi]=v}
  for(let r=0;r<2;r++){const nb=new Float32Array(bw*bh);for(let y=0;y<bh;y++)for(let X=0;X<bw;X++){let s=0,m=0;for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){const yy=y+j,xx=X+i;if(yy>=0&&yy<bh&&xx>=0&&xx<bw){s+=bg[yy*bw+xx];m++}}nb[y*bw+X]=s/m}bg=nb}
  for(let y=0;y<h;y++){const gy=Math.min(bh-1.001,Math.max(0,(y+.5)/B-.5)),y0=gy|0,fy=gy-y0,y1=Math.min(bh-1,y0+1);
    for(let X=0;X<w;X++){const gx=Math.min(bw-1.001,Math.max(0,(X+.5)/B-.5)),x0=gx|0,fx=gx-x0,x1=Math.min(bw-1,x0+1);
      const t=bg[y0*bw+x0]+(bg[y0*bw+x1]-bg[y0*bw+x0])*fx,bt=bg[y1*bw+x0]+(bg[y1*bw+x1]-bg[y1*bw+x0])*fx,bv=Math.max(40,t+(bt-t)*fy),k=(y*w+X)*4;
      if(mode==='color'){for(let c2=0;c2<3;c2++)d[k+c2]=clamp((d[k+c2]*255/bv-30)*1.15)}
      else{const r=d[k]*255/bv,g2=d[k+1]*255/bv,b2=d[k+2]*255/bv,g=(r*77+g2*150+b2*29)/256;
        if(mode==='stamp'){const mx=Math.max(r,g2,b2),mn=Math.min(r,g2,b2);if(mx-mn>55&&g<235){d[k]=clamp((r-40)*1.3);d[k+1]=clamp((g2-40)*1.3);d[k+2]=clamp((b2-40)*1.3);continue}}
        const v=mode==='gray'?clamp((g-50)*1.3):(g>190?255:g<120?0:(g-120)*3.64);d[k]=d[k+1]=d[k+2]=v}}}
  x.putImageData(im,0,0);return c;
}
/* curved book pages: straighten the top and bottom edges */
function flatten(c){
  const W=c.width,H=c.height,sw=Math.min(240,W),sh=Math.max(8,Math.round(H*sw/W)),t=mk(sw,sh),tx=t.getContext('2d');tx.drawImage(c,0,0,sw,sh);
  const d=tx.getImageData(0,0,sw,sh).data,g=new Float32Array(sw*sh);let m=0;for(let i=0;i<sw*sh;i++){g[i]=(d[i*4]+d[i*4+1]+d[i*4+2])/3;m+=g[i]}m/=sw*sh;
  const th=m*.72,lim=Math.round(sh*.25),top=new Float32Array(sw),bot=new Float32Array(sw);
  for(let x=0;x<sw;x++){let y=0;while(y<lim&&!(g[y*sw+x]>th&&g[(y+1)*sw+x]>th&&g[(y+2)*sw+x]>th))y++;top[x]=y<lim?y:0;
    y=sh-1;while(y>sh-1-lim&&!(g[y*sw+x]>th&&g[(y-1)*sw+x]>th&&g[(y-2)*sw+x]>th))y--;bot[x]=y>sh-1-lim?y+1:sh}
  const sm=a=>{const o=new Float32Array(sw);for(let x=0;x<sw;x++){let s=0,n=0;for(let k=-6;k<=6;k++){const xx=x+k;if(xx>=0&&xx<sw){s+=a[xx];n++}}o[x]=s/n}return o};
  const T=sm(top),Bt=sm(bot);let dev=0;for(let x=0;x<sw;x++)dev=Math.max(dev,T[x],sh-Bt[x]);if(dev<sh*.012)return c;
  const sd=c.getContext('2d').getImageData(0,0,W,H).data,oc=mk(W,H),ox=oc.getContext('2d'),out=ox.createImageData(W,H),o=out.data,k=H/sh;
  for(let X=0;X<W;X++){const fx=Math.min(sw-1,X*sw/W),x0=fx|0,x1=Math.min(sw-1,x0+1),f=fx-x0,tp=(T[x0]+(T[x1]-T[x0])*f)*k,bt=(Bt[x0]+(Bt[x1]-Bt[x0])*f)*k;
    for(let Y=0;Y<H;Y++){let sy=tp+(Y+.5)/H*(bt-tp)-.5;if(sy<0)sy=0;if(sy>H-1.001)sy=H-1.001;const yi=sy|0,fy=sy-yi,a=(yi*W+X)*4,b=a+W*4,oi=(Y*W+X)*4;
      for(let ch=0;ch<3;ch++)o[oi+ch]=sd[a+ch]+(sd[b+ch]-sd[a+ch])*fy;o[oi+3]=255}}
  ox.putImageData(out,0,0);return oc;
}
/* the book's spine: the darkest column near the middle */
function spine(c){
  const sw=200,sh=Math.max(8,Math.round(c.height*sw/c.width)),t=mk(sw,sh),x=t.getContext('2d');x.drawImage(c,0,0,sw,sh);const d=x.getImageData(0,0,sw,sh).data;
  let best=sw/2,bv=1e18;for(let X=Math.round(sw*.38);X<=Math.round(sw*.62);X++){let s=0;for(let y=Math.round(sh*.1);y<sh*.9;y++){const k=(y*sw+X)*4;s+=d[k]+d[k+1]+d[k+2]}s+=Math.abs(X-sw/2)*sh*1.2;if(s<bv){bv=s;best=X}}
  return best/sw;
}
function cut(c,x0,y0,x1,y1){const W=c.width,H=c.height,n=mk((x1-x0)*W,(y1-y0)*H);n.getContext('2d').drawImage(c,-x0*W,-y0*H);return n}

/* ---------- edits ---------- */
function balance(c,o){
  const x=c.getContext('2d'),im=x.getImageData(0,0,c.width,c.height),d=im.data,br=(o.b||0)*1.28,ct=(o.c||0)/100,cf=ct>=0?1+ct*2:1+ct,sat=1+(o.s||0)/100,R=(o.r||0)*1.28,G=(o.g||0)*1.28,Bl=(o.bl||0)*1.28;
  for(let k=0;k<d.length;k+=4){let r=d[k],g=d[k+1],b=d[k+2];const l=(r*77+g*150+b*29)/256;r=l+(r-l)*sat;g=l+(g-l)*sat;b=l+(b-l)*sat;
    d[k]=clamp((r-128)*cf+128+br+R);d[k+1]=clamp((g-128)*cf+128+br+G);d[k+2]=clamp((b-128)*cf+128+br+Bl)}
  x.putImageData(im,0,0);return c;
}
function rotate(c,deg,fh,fv){
  deg=((deg%360)+360)%360;const r=deg*Math.PI/180,cs=Math.abs(Math.cos(r)),sn=Math.abs(Math.sin(r)),W=c.width,H=c.height;
  if(!deg&&!fh&&!fv)return c;
  const n=mk(W*cs+H*sn,W*sn+H*cs),x=n.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,n.width,n.height);x.translate(n.width/2,n.height/2);x.rotate(r);x.scale(fh?-1:1,fv?-1:1);x.drawImage(c,-W/2,-H/2);return n;
}
function watermark(c,o){
  const t=(o.text||'').trim();if(!t)return c;
  const x=c.getContext('2d'),W=c.width,H=c.height,dg=Math.hypot(W,H),fs=Math.max(8,dg*(o.size||6)/100);
  x.save();x.globalAlpha=(o.op==null?30:o.op)/100;x.fillStyle=o.color||'#c8371e';x.font=`700 ${fs}px "Schibsted Grotesk", Arial, sans-serif`;x.textBaseline='middle';
  const tw=x.measureText(t).width,pad=fs*.6;
  if(o.pos==='tile'){x.translate(W/2,H/2);x.rotate(-Math.PI/6);x.textAlign='center';const sx=tw+fs*3,sy=fs*3.2;for(let yy=-dg;yy<dg;yy+=sy)for(let xx=-dg;xx<dg;xx+=sx)x.fillText(t,xx+((yy/sy)%2?sx/2:0),yy)}
  else if(o.pos==='diag'){let f=fs;if(tw>dg*.85){f=fs*dg*.85/tw;x.font=`700 ${f}px "Schibsted Grotesk", Arial, sans-serif`}x.translate(W/2,H/2);x.rotate(-Math.atan2(H,W));x.textAlign='center';x.fillText(t,0,0)}
  else{const px={tl:pad,tr:W-pad,bl:pad,br:W-pad,c:W/2,b:W/2,t:W/2}[o.pos]||W-pad,py={tl:pad+fs/2,tr:pad+fs/2,t:pad+fs/2,bl:H-pad-fs/2,br:H-pad-fs/2,b:H-pad-fs/2,c:H/2}[o.pos]||H-pad-fs/2;
    x.textAlign={tl:'left',bl:'left',tr:'right',br:'right'}[o.pos]||'center';x.fillText(t,px,py)}
  x.restore();return c;
}
function resize(c,W,H,fit){
  const n=mk(W,H),x=n.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);x.imageSmoothingQuality='high';
  if(fit==='stretch')x.drawImage(c,0,0,W,H);
  else{const k=fit==='fill'?Math.max(W/c.width,H/c.height):Math.min(W/c.width,H/c.height),dw=c.width*k,dh=c.height*k;x.drawImage(c,(W-dw)/2,(H-dh)/2,dw,dh)}
  return n;
}
/* ---------- encoders with DPI ---------- */
function crc32(b,s,e){let t=crc32.t;if(!t){t=crc32.t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}}let c=0xFFFFFFFF;for(let i=s||0;i<(e==null?b.length:e);i++)c=t[(c^b[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
async function encode(c,fmt,q,dpi){
  dpi=Math.max(1,Math.min(65535,Math.round(dpi||300)));
  if(fmt==='jpg'||fmt==='jpeg'){const b=new Uint8Array(await(await toBlob(c,'image/jpeg',q)).arrayBuffer());
    if(b[2]===0xFF&&b[3]===0xE0&&b[6]===0x4A&&b[7]===0x46){b[13]=1;b[14]=dpi>>8;b[15]=dpi&255;b[16]=dpi>>8;b[17]=dpi&255}return new Blob([b],{type:'image/jpeg'})}
  if(fmt==='png'){const b=new Uint8Array(await(await toBlob(c,'image/png')).arrayBuffer()),ppm=Math.round(dpi/.0254),ch=new Uint8Array(21),v=new DataView(ch.buffer);
    v.setUint32(0,9);ch.set([0x70,0x48,0x59,0x73],4);v.setUint32(8,ppm);v.setUint32(12,ppm);ch[16]=1;v.setUint32(17,crc32(ch,4,17));
    return new Blob([b.subarray(0,33),ch,b.subarray(33)],{type:'image/png'})}
  const W=c.width,H=c.height,d=c.getContext('2d').getImageData(0,0,W,H).data;
  if(fmt==='bmp'){const row=Math.ceil(W*3/4)*4,size=54+row*H,b=new Uint8Array(size),v=new DataView(b.buffer),ppm=Math.round(dpi/.0254);
    b[0]=66;b[1]=77;v.setUint32(2,size,true);v.setUint32(10,54,true);v.setUint32(14,40,true);v.setInt32(18,W,true);v.setInt32(22,H,true);v.setUint16(26,1,true);v.setUint16(28,24,true);v.setUint32(34,row*H,true);v.setInt32(38,ppm,true);v.setInt32(42,ppm,true);
    for(let y=0;y<H;y++){const o=54+(H-1-y)*row;for(let x=0;x<W;x++){const k=(y*W+x)*4,p=o+x*3;b[p]=d[k+2];b[p+1]=d[k+1];b[p+2]=d[k]}}
    return new Blob([b],{type:'image/bmp'})}
  if(fmt==='tiff'||fmt==='tif'){const N=12,ifd=8,dataOff=ifd+2+N*12+4,bpsOff=dataOff,resOff=dataOff+8,pix=dataOff+24,len=W*H*3,b=new Uint8Array(pix+len),v=new DataView(b.buffer);
    b[0]=73;b[1]=73;v.setUint16(2,42,true);v.setUint32(4,ifd,true);v.setUint16(ifd,N,true);let p=ifd+2;
    const tag=(id,type,count,val)=>{v.setUint16(p,id,true);v.setUint16(p+2,type,true);v.setUint32(p+4,count,true);if(type===3&&count===1)v.setUint16(p+8,val,true);else v.setUint32(p+8,val,true);p+=12};
    tag(256,4,1,W);tag(257,4,1,H);tag(258,3,3,bpsOff);tag(259,3,1,1);tag(262,3,1,2);tag(273,4,1,pix);tag(277,3,1,3);tag(278,4,1,H);tag(279,4,1,len);tag(282,5,1,resOff);tag(283,5,1,resOff+8);tag(296,3,1,2);v.setUint32(p,0,true);
    v.setUint16(bpsOff,8,true);v.setUint16(bpsOff+2,8,true);v.setUint16(bpsOff+4,8,true);v.setUint32(resOff,dpi,true);v.setUint32(resOff+4,1,true);v.setUint32(resOff+8,dpi,true);v.setUint32(resOff+12,1,true);
    for(let i=0,o=pix;i<W*H;i++,o+=3){b[o]=d[i*4];b[o+1]=d[i*4+1];b[o+2]=d[i*4+2]}
    return new Blob([b],{type:'image/tiff'})}
  return toBlob(c,'image/png');
}
async function decode(src){
  if(src instanceof Blob&&/tiff|bmp/.test(src.type)){try{return await createImageBitmap(src)}catch(e){}}
  return createImageBitmap(src);
}
async function store(c,o){const fmt=o.fmt==='jpg'?'jpg':'png',blob=await encode(c,fmt,o.q||.92,o.dpi),t=scaleTo(c,360),thumb=await toBlob(t,'image/jpeg',.75);return{blob,thumb,w:c.width,h:c.height}}

/* ---------- jobs ---------- */
async function handle(m){
  if(m.op==='detect'){const img=m.bmp||await decode(m.blob);return{quad:detect(img),multi:m.multi?detectMulti(img):null}}
  if(m.op==='scan'){
    const img=m.bmp||await decode(m.blob),mode=m.mode,col=m.color,out=[],max=m.max||5000;
    if(mode==='original'){out.push(colorMode(scaleTo(img,max),col==='color'?'none':col))}
    else if(mode==='multi'){const qs=m.quads||detectMulti(img);if(!qs.length)out.push(colorMode(scaleTo(img,max),col));else for(const q of qs)out.push(colorMode(warp(img,q,max),col))}
    else if(mode==='book'){const q=m.quad||detect(img)||FULL;let c=warp(img,q,max);const sp=spine(c),halves=[cut(c,0,0,sp,1),cut(c,sp,0,1,1)];
      for(const h of halves)out.push(colorMode(flatten(h),col))}
    else{const q=m.quad||detect(img)||FULL;out.push(colorMode(warp(img,q,max),col))}
    if(m.bmp&&m.bmp.close)m.bmp.close();
    const res=[];for(const c of out)res.push(await store(c,m));return{pages:res};
  }
  if(m.op==='card'){
    const a=await decode(m.a),b=m.b?await decode(m.b):null,dpi=m.dpi||300,W=Math.round(8.27*dpi),H=Math.round(11.69*dpi),cw=Math.round(85.6/25.4*dpi);
    const n=mk(W,H),x=n.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,H);
    const put=(img,top)=>{const ch=Math.round(cw*img.height/img.width),y=top-ch/2;x.drawImage(img,(W-cw)/2,y,cw,ch)};
    put(a,b?H*.3:H*.35);if(b)put(b,H*.68);
    return store(n,m);
  }
  if(m.op==='edit'){
    let img=await decode(m.blob),c;
    c=mk(img.width,img.height);c.getContext('2d').drawImage(img,0,0);if(img.close)img.close();
    if(m.max)c=scaleTo(c,m.max);
    for(const s of m.steps||[]){
      if(s.t==='quad')c=warp(c,s.q);
      else if(s.t==='color')c=colorMode(c,s.m);
      else if(s.t==='bal')c=balance(c,s);
      else if(s.t==='rot')c=rotate(c,s.deg||0,s.fh,s.fv);
      else if(s.t==='wm')c=watermark(c,s);
      else if(s.t==='size'){let W=s.W,H=s.H;if(m.max&&m.srcW){const k=c.width/m.srcW;W=Math.max(1,Math.round(W*k));H=Math.max(1,Math.round(H*k))}c=resize(c,W,H,s.fit)}
    }
    if(m.preview){const blob=await toBlob(c,'image/jpeg',.85);return{blob,w:c.width,h:c.height}}
    return store(c,m);
  }
  if(m.op==='encode'){const img=await decode(m.blob),c=mk(img.width,img.height);c.getContext('2d').drawImage(img,0,0);if(img.close)img.close();return{blob:await encode(c,m.fmt,m.q,m.dpi),w:c.width,h:c.height}}
  if(m.op==='frame'){const img=m.bmp,c=scaleTo(img,m.max||5000);let o=c;if(m.rot||m.mirror)o=rotate(c,m.rot||0,!!m.mirror,false);if(m.zoom>1){const z=1/m.zoom,a=(1-z)/2;o=cut(o,a,a,a+z,a+z)}if(img.close)img.close();return store(o,m)}
  throw 'unknown job';
}
if(typeof window==='undefined'){onmessage=async e=>{const m=e.data;try{postMessage({id:m.id,ok:1,r:await handle(m)})}catch(err){postMessage({id:m.id,ok:0,err:String(err&&err.message||err)})}}}
