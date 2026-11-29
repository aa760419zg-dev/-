import {createHash} from 'node:crypto';
import {readdir,readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
export async function writeAppRelease({publicDir='public',extraFiles=['package-lock.json','scripts/build.js','scripts/app-release.js'],now=new Date(),commit=process.env.VERCEL_GIT_COMMIT_SHA||''}={}){
 const names=(await readdir(publicDir)).filter(name=>name.endsWith('.js')||name==='index.html'||name==='style.css'||name==='manifest.webmanifest').sort(),hash=createHash('sha256');
 for(const name of names){hash.update(name);hash.update(await readFile(path.join(publicDir,name)));}
 for(const name of extraFiles){hash.update(name);hash.update(await readFile(name));}
 const version=hash.digest('hex').slice(0,16),day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(now),revision=/^[0-9a-f]{7,40}$/i.test(commit)?commit.slice(0,7):null,label=day+' · '+(revision||version.slice(0,7)),release={version,label,commit:revision,builtAt:now.toISOString()},vendor=path.join(publicDir,'vendor');await mkdir(vendor,{recursive:true});
 // The stable loader is never cached. Each document receives a versioned entry and release checker.
 const boot=`import '/app.js?v=${version}';\nimport {startAppUpdates} from '/app-updates.js?v=${version}';\nconst css=document.querySelector('link[rel="stylesheet"][href="/style.css"]');if(css)css.href='/style.css?v=${version}';\nstartAppUpdates(${JSON.stringify({version,label})});\n`;
 await Promise.all([writeFile(path.join(vendor,'app-boot.js'),boot),writeFile(path.join(vendor,'app-version.json'),JSON.stringify(release)+'\n')]);return release;
}
