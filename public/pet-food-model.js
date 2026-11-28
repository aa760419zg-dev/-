import {moneyCents} from './ledger-model.js';
export const foodTypes=['罐頭','飼料'];
export const foodPreferences=['還沒試','喜歡','普通','不喜歡'];
export const foodUnits=['罐','包','袋','盒','公斤'];
const fields=['date','foodType','brand','name','flavor','packageSize','quantity','unit','totalCost','store','note'];
const text=(v,max,label,required=false)=>{if(typeof v!=='string'||v.trim().length>max||required&&!v.trim())throw Error(label+(required?'請填寫，':'')+'最多 '+max+' 字');return v.trim();};
function validDate(value){const d=new Date(value+'T00:00:00Z');return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;}
export function foodMetadata(p){return Object.fromEntries(fields.map(key=>[key,p[key]??null]));}
export function validateFoodPurchase(p){
 if(!p||typeof p.id!=='string'||!p.id||!validDate(p.date))throw Error('請填寫有效的購買日期');
 if(!foodTypes.includes(p.foodType)||!foodUnits.includes(p.unit))throw Error('請選擇食品類型與數量單位');
 text(p.name,120,'品名',true);for(const [field,max,label]of [['brand',80,'品牌'],['flavor',120,'口味'],['packageSize',80,'規格'],['store',120,'購買店家'],['note',1000,'備註']])text(p[field]??'',max,label);
 if(!Number.isFinite(Number(p.quantity))||Number(p.quantity)<=0||Number(p.quantity)>100000||Math.abs(Number(p.quantity)*1000-Math.round(Number(p.quantity)*1000))>1e-6)throw Error('數量請填大於 0 的數字，最多三位小數');
 if(p.totalCost!==null&&(!Number.isFinite(p.totalCost)||moneyCents(p.totalCost)<0))throw Error('購買總價請填非負金額，最多兩位小數');
 for(const field of ['createdBy','createdAt'])if(p[field]!==undefined&&typeof p[field]!=='string')throw Error('購買紀錄格式不正確');
 if(!Array.isArray(p.reviews))throw Error('試吃紀錄格式不正確');const seen=new Set();
 for(const review of p.reviews){if(!review||typeof review.petId!=='string'||!review.petId||seen.has(review.petId)||!foodPreferences.includes(review.preference)||!validDate(review.date))throw Error('試吃紀錄格式不正確');seen.add(review.petId);if(review.updatedBy!==undefined&&typeof review.updatedBy!=='string')throw Error('試吃紀錄格式不正確');text(review.petName,300,'毛孩名字',true);text(review.reaction,500,'吃後反應');}
 return true;
}
export function validateFoodData(data){if(data.petFoodPurchases===undefined)return true;if(!Array.isArray(data.petFoodPurchases))throw Error('食品購買紀錄格式不正確');const seen=new Set();for(const p of data.petFoodPurchases){validateFoodPurchase(p);if(seen.has(p.id))throw Error('食品購買紀錄重複');seen.add(p.id);}return true;}
export function saveFoodPurchase(data,value,{actorId,at,expected=null}={}){
 if(!data.members?.some(m=>m.userId===actorId))throw Error('找不到目前成員');
 const patch={id:value.id,...foodMetadata(value),quantity:Number(value.quantity),totalCost:value.totalCost==null||value.totalCost===''?null:moneyCents(value.totalCost)/100,reviews:[]};
 for(const [field,max,label]of [['name',120,'品名'],['brand',80,'品牌'],['flavor',120,'口味'],['packageSize',80,'規格'],['store',120,'購買店家'],['note',1000,'備註']])patch[field]=text(value[field]??'',max,label,field==='name');
 validateFoodPurchase(patch);
 const list=data.petFoodPurchases||[],old=list.find(p=>p.id===patch.id);
 if(expected&&!old)throw Error('這筆購買紀錄已被刪除');
 if(old){if(!expected){if(JSON.stringify(foodMetadata(old))===JSON.stringify(foodMetadata(patch)))return old;throw Error('這筆購買紀錄已存在，請重新開啟');}if(JSON.stringify(foodMetadata(old))!==JSON.stringify(foodMetadata(expected)))throw Error('購買資料已由另一位成員修改，請重新開啟');}
 const record={...old,...patch,reviews:structuredClone(old?.reviews||[]),createdBy:old?.createdBy||actorId,createdAt:old?.createdAt||at};
 if(!data.petFoodPurchases)data.petFoodPurchases=[];
 const index=data.petFoodPurchases.findIndex(p=>p.id===record.id);if(index<0)data.petFoodPurchases.push(record);else data.petFoodPurchases[index]=record;return record;
}
export function saveFoodReview(data,purchaseId,petId,{preference,reaction='',date},{actorId,expected=null}={}){
 const purchase=data.petFoodPurchases?.find(p=>p.id===purchaseId),pet=data.petProfiles?.find(p=>p.id===petId);
 if(!purchase)throw Error('這筆購買紀錄已被刪除');if(!pet)throw Error('毛孩資料已不存在，請重新選擇');if(!data.members?.some(m=>m.userId===actorId))throw Error('找不到目前成員');
 const old=purchase.reviews.find(r=>r.petId===petId);
 if(JSON.stringify(old||null)!==JSON.stringify(expected||null))throw Error('這隻毛孩的試吃紀錄已由另一位成員修改，請重新開啟');
 const review={petId,petName:pet.name,preference,reaction:text(reaction,500,'吃後反應'),date,updatedBy:actorId};
 validateFoodPurchase({...purchase,reviews:[...purchase.reviews.filter(r=>r.petId!==petId),review]});
 const index=purchase.reviews.findIndex(r=>r.petId===petId);if(index<0)purchase.reviews.push(review);else purchase.reviews[index]=review;return review;
}
export function foodPurchases(data,{type='',query=''}={}){
 const needle=String(query).normalize('NFKC').trim().toLocaleLowerCase();
 return [...(data.petFoodPurchases||[])].filter(p=>(!type||p.foodType===type)&&(!needle||[p.brand,p.name,p.flavor,p.packageSize,p.store,p.note,...p.reviews.flatMap(r=>[data.petProfiles?.find(pet=>pet.id===r.petId)?.name||r.petName,r.preference,r.reaction])].join(' ').normalize('NFKC').toLocaleLowerCase().includes(needle))).sort((a,b)=>b.date.localeCompare(a.date)||(b.createdAt||'').localeCompare(a.createdAt||'')||a.id.localeCompare(b.id));
}
