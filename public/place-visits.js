// Keep original records intact so grouping can be undone without losing photos or opinions.
export function sharedVisits(data){
 const groups=new Map();
 for(const v of data.placeVisits||[]){
  const key=JSON.stringify([v.placeId,v.visitGroup||null,v.visitGroup?null:v.id]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(v);
 }
 return [...groups.values()].map(rows=>{
  if(rows.length===1)return rows[0];
  rows.sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt.localeCompare(b.createdAt));
  const combine=key=>Object.assign({},...rows.map(v=>v[key]));
  const unique=key=>[...new Set(rows.flatMap(v=>v[key]||[]))];
  return {...rows[0],sources:rows,participants:unique('participants'),photos:unique('photos'),
   ratings:combine('ratings'),revisit:combine('revisit'),reviews:combine('reviews')};
 });
}
export function opinions(visit){
 return (visit.sources||[visit]).flatMap(v=>[
  [null,v.review],...Object.entries(v.reviews||{})
 ]).filter(([,text])=>text?.trim());
}
export function groupVisits(data,placeId,ids,group){
 const selected=sharedVisits(data).filter(v=>v.placeId===placeId&&ids.includes(v.id));
 if(selected.length!==ids.length||selected.length<(group?2:1))throw Error('請重新選擇到訪紀錄');
 for(const visit of selected)for(const row of visit.sources||[visit]){
  if(group)row.visitGroup=group;
  else delete row.visitGroup;
 }
}
