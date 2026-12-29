// Developer-only video replay. No listener, camera permission, credentials or app routes.
import {chromium} from 'playwright-core';
import {build} from 'vite';
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdtempSync,readdirSync,unlinkSync,rmdirSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';

const manifest=resolve(process.argv[2]??'.camera-qa/cases.json');
const cases=JSON.parse(readFileSync(manifest,'utf8'));
if(!Array.isArray(cases)||!cases.length)throw Error('Provide a nonempty video manifest');
for(const c of cases){
  if(typeof c.id!=='string'||!c.id||typeof c.file!=='string'||
     (c.expected!=null && (!Number.isInteger(c.expected)||c.expected<0))||
     !Number.isFinite(c.tolerance??0)||(c.tolerance??0)<0)
    throw Error('Invalid camera test case');
}
const debug=process.argv.includes('--debug');
const [bundle]=await build({configFile:false,publicDir:false,logLevel:'error',build:{
  write:false,minify:false,lib:{entry:'tools/camera/runner.ts',name:'qa',formats:['iife']}
}});
const files={
  '/loader.js':import.meta.resolve('@mediapipe/tasks-vision/vision_wasm_internal.js'),
  '/binary.wasm':import.meta.resolve('@mediapipe/tasks-vision/vision_wasm_internal.wasm'),
  '/pose_landmarker_lite.task':'public/pose_landmarker_lite.task',
  '/pose_landmarker_full.task':'public/pose_landmarker_full.task'
};

function decode(c,dir,step){
  const start=c.start??0,seconds=c.seconds;
  if(!Number.isFinite(start)||start<0||!Number.isFinite(seconds)||seconds<=0||seconds>240)
    throw Error('Invalid clip time range');
  if(!/\.(mp4|mov|webm|m4v)$/i.test(c.file))throw Error('Expected a local video file');
  // Select source frames by timestamp, never fill gaps with duplicated images.
  const scale=c.portrait?'crop=trunc(ih*3/8)*2:ih,scale=480:640':"scale='if(gt(iw,ih),640,-2)':'if(gt(iw,ih),-2,640)'";
  const filter="select='isnan(prev_selected_t)+gte(t-prev_selected_t,"+(step/1000-.00001)+")',"+scale+',showinfo';
  const run=spawnSync(process.env.FFMPEG||'ffmpeg',['-nostdin','-hide_banner','-ss',String(start),
    '-protocol_whitelist','file','-i',resolve(dirname(manifest),c.file),'-an','-t',String(seconds),
    '-vf',filter,'-vsync','0','-start_number','0',join(dir,'%d.png')],{encoding:'utf8',windowsHide:true,maxBuffer:8000000});
  if(run.error)throw run.error;
  if(run.status)throw Error(run.stderr.slice(-650));
  const times=[...run.stderr.matchAll(/Parsed_showinfo[^\n]*?pts_time:\s*([\d.e+-]+)/g)].map(m=>Math.round(Number(m[1])*1000));
  const n=readdirSync(dir).length;
  if(n<2||times.length<n||times[n-1]<seconds*1000-500)throw Error('Incomplete video or timestamps');
  return times.slice(0,n);
}

const browser=await chromium.launch({channel:process.env.CAMERA_BROWSER||'msedge',headless:true});
const reports=[];
try{
  const page=await browser.newPage({serviceWorkers:'block'});
  let dir;
  await page.route('**/*',route=>{
    const {origin,pathname:path}=new URL(route.request().url());
    if(origin!=='http://localhost')return route.abort();
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Camera QA</title>'});
    if(/^\/frame\/\d+$/.test(path))return route.fulfill({path:join(dir,path.slice(7)+'.png')});
    if(!Object.hasOwn(files,path))return route.abort();
    const file=files[path];
    return route.fulfill({body:readFileSync(file.startsWith('file:')?new URL(file):file),
      contentType:path.endsWith('.js')?'text/javascript':path.endsWith('.wasm')?'application/wasm':'application/octet-stream'});
  });
  await page.goto('http://localhost/');
  await page.addScriptTag({content:bundle.output[0].code});
  for(const c of cases){
    dir=mkdtempSync(join(dirname(manifest),'frames-'));
    try{
      const step=c.intervalMs??(c.mixed?(c.move==='push'?100:110):await page.evaluate(move=>qa.interval(move),c.move));
      if(!Number.isInteger(step)||step<30||step>500)throw Error('Invalid intervalMs');
      const times=decode(c,dir,step);
      const {debug:trace,...r}=await page.evaluate(args=>qa.run(...args),[c.move,times,!!c.mixed,debug,!!c.lite,!!c.practice]);
      const status=r.ready===null?'NO START':r.firstLoss!==null?'INTERRUPTED':r.lowRate?'LOW RATE':
        c.expected==null?'UNLABELLED':Math.abs(r.score-c.expected)<=(c.tolerance??0)?'PASS':'MISMATCH';
      reports.push({id:c.id,move:c.move,status,expected:c.expected,...r});
      if(trace)writeFileSync(join(dirname(manifest),'trace-'+reports.length+'.json'),JSON.stringify(trace));
      console.log(c.id,status,r.score,'/',c.expected??'?',r.unit,'ready',r.ready,'max gap',r.maxGap,'ms',Object.keys(r.issues)[0]??'');
    }catch(err){
      reports.push({id:c.id,move:c.move,status:'ERROR',error:err.message});
      console.error(c.id,err.message);
    }finally{
      for(const file of readdirSync(dir))if(/^\d+\.png$/.test(file))unlinkSync(join(dir,file));
      rmdirSync(dir);
    }
  }
  const moves=await page.evaluate(()=>qa.moves);
  const missing=moves.filter(move=>!reports.some(r=>r.move===move && r.status!=='ERROR'));
  writeFileSync(join(dirname(manifest),'camera-report.json'),JSON.stringify({missing,reports},null,2));
  if(missing.length)console.log('No video coverage:',missing.join(', '));
  if(reports.some(r=>r.status!=='PASS')||missing.length&&process.argv.includes('--all'))process.exitCode=1;
}finally{await browser.close();}
