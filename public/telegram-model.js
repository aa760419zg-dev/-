import {taipeiDate,weekStart} from './dates.js';
import {medicationSlots,preventiveAlerts,pendingVisits} from './pets-model.js';
import {restockSuggestions,weightObservations,courseReminders} from './smart-model.js';
import {pendingGroups} from './reimbursements.js';
import {effectivePlan} from './exercise-model.js';
const clean=value=>String(value??'').replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'').trim();
export function boundMessage(text){return [...text].slice(0,3900).join('');}
export function operationMessage(payload){const name=clean(payload.name)||'家庭成員',summary=clean(payload.summary)||[clean(payload.action),clean(payload.area)].join('');return boundMessage('🏠 家裡有新動態\n'+(summary.startsWith(name)?summary:name+' · '+summary)+'\n時間：'+new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(payload.at)));}
export function dailyTodoMessage(document,now=new Date()){
 const date=taipeiDate(now),d={...document,petMedications:document.petMedications||[],petDoses:document.petDoses||[]},rows=[],pet=id=>d.petProfiles?.find(p=>p.id===id)?.name||'毛孩';
 for(const slot of medicationSlots(d,date).filter(s=>!s.done))rows.push('💊 '+pet(slot.plan.petId)+' · '+slot.plan.drug+' · '+slot.name);
 for(const chore of d.chores||[])if(chore.next&&chore.next<=date)rows.push('🧹 '+chore.title+' · '+(chore.next<date?'已逾期':'今天到期'));
 for(const r of preventiveAlerts(d,date))rows.push('🐾 '+pet(r.petId)+' · '+r.item+' · '+r.next);
 for(const r of pendingVisits(d).filter(r=>(r.next||r.nextVisit||r.followUp)<=date))rows.push('🏥 '+pet(r.petId)+' · 回診 · '+(r.hospital||''));
 for(const group of pendingGroups(d))rows.push('💰 '+group.member.name+'有 '+group.records.length+' 筆待補款 NT$'+group.amount.toLocaleString('zh-TW'));
 for(const r of restockSuggestions(d,date))rows.push('🛍 '+r.name+'快買了');
 for(const r of weightObservations(d,date))rows.push('🐾 '+r.text);
 for(const r of courseReminders(d,date))rows.push('💊 '+r.text);
 // A midnight shared digest lists today's shared plan, not an individual's evening reminder.
 const plan=effectivePlan(d,weekStart(date));const day=((new Date(date+'T00:00:00Z').getUTCDay()+6)%7)+1;
 if(plan&&!plan.skipped&&plan.days?.includes(day)){const item=plan.items?.[day];rows.push('👟 今天是運動日'+(item?'：'+item.title+' '+item.minutes+' 分鐘':''));}
 const header='🏠 '+date.replaceAll('-','/')+' 今日待辦\n';if(!rows.length)return header+'今天沒有待辦，輕鬆過一天 ☀️';
 const visible=[];let used=header.length;for(const row of rows){const text='• '+clean(row);if(used+text.length>3550)break;visible.push(text);used+=text.length+1;}
 return boundMessage(header+'共 '+rows.length+' 項\n'+visible.join('\n')+(visible.length<rows.length?'\n還有 '+(rows.length-visible.length)+' 項，請打開 App 查看。':'')+'\n\n完成後請在 App 記錄；餵藥前請先與另一半確認，避免重複餵藥。');
}
