// Read-only release checks. Reload is always an explicit action and never interrupts a form/save.
export function startAppUpdates({version,label=version,document:doc=globalThis.document,fetchImpl=globalThis.fetch,reload,intervalMs=300000}={}){
 const win=doc.defaultView;reload??=()=>win.location.reload();let stopped=false,checking=false,nextVersion='';
 doc.documentElement.dataset.appVersion=version;
 for(const host of [doc.querySelector('#more-sheet'),doc.querySelector('.sidebar-note')].filter(Boolean)){const text=doc.createElement('small');text.className='app-version-label';text.textContent='版本 '+label;host.append(text);}
 const notice=doc.createElement('div');notice.id='app-update-notice';notice.hidden=true;notice.setAttribute('role','status');const message=doc.createElement('span'),button=doc.createElement('button');button.type='button';button.className='subtle';button.textContent='重新載入';notice.append(message,button);doc.body.append(notice);
 button.addEventListener('click',()=>{if(!nextVersion)return;if(doc.documentElement.dataset.appBusy==='true'){message.textContent='正在儲存，完成後再重新載入。';return;}if(doc.querySelector('dialog[open] form')){message.textContent='請先儲存或關閉正在編輯的內容，再重新載入。';return;}reload();});
 async function check(){if(stopped||checking||doc.visibilityState==='hidden')return;checking=true;try{const response=await fetchImpl('/vendor/app-version.json?check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(8000)});if(!response.ok)return;const release=await response.json();if(stopped||typeof release.version!=='string'||!release.version||release.version.length>128)return;if(release.version!==version){nextVersion=release.version;message.textContent='有新版本可用，重新載入即可更新。';notice.hidden=false;}}catch{}finally{checking=false;}}
 const onVisible=()=>{if(doc.visibilityState!=='hidden')void check();};win.addEventListener('focus',onVisible);doc.addEventListener('visibilitychange',onVisible);const timer=win.setInterval(()=>void check(),intervalMs);void check();
 return {check,dispose(){stopped=true;win.clearInterval(timer);win.removeEventListener('focus',onVisible);doc.removeEventListener('visibilitychange',onVisible);notice.remove();}};
}
