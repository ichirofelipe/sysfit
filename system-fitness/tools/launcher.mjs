// Export the existing SYSFIT mark to Android's launcher densities and web icons.
// Run from the project root with node tools/launcher.mjs.
import {chromium} from 'playwright-core';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
const res='android/app/src/main/res/';
const paths=Array.from(readFileSync('public/favicon.svg','utf8').matchAll(/<path d="([^"]+)"/g),m=>m[1]);
if(paths.length!==2)throw Error('Expected the two paths of the SYSFIT mark');
const browser=await chromium.launch({channel:process.env.CAMERA_BROWSER||'msedge',headless:true});
try{
  const page=await browser.newPage();
  async function exportMark(file,width,height,kind,markWidth){
    const url=await page.evaluate(({width,height,kind,markWidth,paths})=>{
      const canvas=document.createElement('canvas');
      const scale=width<=512?4:1;
      canvas.width=width*scale;canvas.height=height*scale;
      const ctx=canvas.getContext('2d');
      ctx.scale(scale,scale);
      if(kind==='round'||kind==='square'){
        ctx.beginPath();ctx.roundRect(0,0,width,height,width*(kind==='round' ? .5 : .22));ctx.clip();
      }
      if(kind!=='foreground'){
        const bg=ctx.createLinearGradient(0,0,width,height);
        bg.addColorStop(0,'#122b52');bg.addColorStop(.56,'#081733');bg.addColorStop(1,'#040c20');
        ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
      }
      ctx.translate(width/2,height/2);
      ctx.scale(markWidth/36,markWidth/36);ctx.translate(-18,-17);
      const mark=paths.map(d=>new Path2D(d));
      const shades=[['#aeffff','#35dcff','#008fee'],['#53dcff','#288bff','#2549ff']];
      for(const [i,path] of mark.entries()){
        const fill=ctx.createLinearGradient(8,i?13:1,14,i?32:20);
        shades[i].forEach((color,index)=>fill.addColorStop(index/2,color));
        ctx.fillStyle=fill;ctx.fill(path);
      }
      const out=document.createElement('canvas');
      out.width=width;out.height=height;
      const dst=out.getContext('2d');dst.imageSmoothingQuality='high';
      dst.drawImage(canvas,0,0,width,height);
      return out.toDataURL();
    },{width,height,kind,markWidth,paths});
    writeFileSync(file,Buffer.from(url.split(',')[1],'base64'));
  }
  for(const [density,m] of Object.entries({mdpi:1,hdpi:1.5,xhdpi:2,xxhdpi:3,xxxhdpi:4})){
    const prefix=res+'mipmap-'+density+'/ic_launcher';
    await exportMark(prefix+'.png',48*m,48*m,'square',32*m);
    await exportMark(prefix+'_round.png',48*m,48*m,'round',32*m);
    await exportMark(prefix+'_foreground.png',108*m,108*m,'foreground',49*m);
  }
  for(const d of readdirSync(res).filter(d=>/^drawable(-(port|land)-\w+)?$/.test(d))){
    const file=res+d+'/splash.png';
    const header=readFileSync(file);
    const w=header.readUInt32BE(16),h=header.readUInt32BE(20);
    await exportMark(file,w,h,'splash',Math.round(Math.min(w,h)*.27));
  }
  await exportMark('public/sysfit-icon.png',512,512,'full',334);
  await exportMark('public/apple-touch-icon.png',180,180,'full',118);
}finally{await browser.close();}
