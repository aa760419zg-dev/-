export function allowedGoogleMapUrl(value){try{const url=new URL(value);if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.port||url.href.length>4096)return false;const host=url.hostname.toLowerCase();return host==='maps.app.goo.gl'||host==='goo.gl'&&/^\/maps(?:\/|$)/.test(url.pathname)||['google.com','www.google.com','google.com.tw','www.google.com.tw'].includes(host)&&/^\/maps(?:\/|$)/.test(url.pathname)||['maps.google.com','maps.google.com.tw'].includes(host);}catch{return false;}}
export function parseGoogleMapUrl(value){if(!allowedGoogleMapUrl(value))throw Error('請使用 Google 地圖連結');const url=new URL(value);let text;try{text=decodeURIComponent(url.href);}catch{text=url.href;}const name=/\/place\/([^/]+)/.exec(url.pathname)?.[1];let lat,lng;const data=/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(text),at=/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(text),query=url.searchParams.get('q')||url.searchParams.get('query')||url.searchParams.get('ll')||'',q=/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(query);const found=data||q||at;if(found){lat=Number(found[1]);lng=Number(found[2]);}if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)throw Error('這個連結沒有可用座標，試試地圖選點或搜尋');let decoded='';try{decoded=name?decodeURIComponent(name).replaceAll('+',' '):'';}catch{}return {name:decoded.slice(0,200),lat,lng};}

export function normalizePlaceUrl(value){
 const raw=String(value??'').trim();if(!raw)return '';
 const shared=raw.match(/https?:\/\/[^\s<>"']+/i)?.[0];
 let text=shared||raw;
 if(!/^https?:\/\//i.test(text)&&!/[\s:]/.test(text)&&text.includes('.'))text='https://'+text;
 try{const url=new URL(text);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)return raw;return url.href;}catch{return raw;}
}
export function placeLookupQueries(place){
 const address=String(place.address||'').trim(),name=String(place.name||'').trim(),region=[place.city,place.district].filter(Boolean).filter(part=>!address.includes(part));
 return [...new Set([address?[...region,address].join(' '):'',name?[place.city,place.district,name].filter(Boolean).join(' '):''].filter(Boolean))];
}
