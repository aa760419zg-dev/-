import {isIncome,recordAccount,moneyCents} from './ledger-model.js';
import {spendingPeriod,validateSpendingRange} from './personal-spending.js';
export function ledgerReportPeriod(preset,today){
 if(preset==='all')return {start:null,end:null};
 return spendingPeriod(preset,today);
}
export function ledgerReport(data,{kind='income',account='共同帳戶',start=null,end=null}={}){
 if(!['all','income','expense'].includes(kind))throw Error('請選擇有效的收支類型');
 if(start!==null||end!==null)validateSpendingRange(start,end);
 let incomeCents=0,expenseCents=0;
 const rows=(data.money||[]).map((record,index)=>({record,index})).filter(({record:r})=>{
  if(!(isIncome(r)||r.kind==='支出'))return false;
  if(kind==='income'&&!isIncome(r)||kind==='expense'&&r.kind!=='支出')return false;
  if(account!=='all'&&recordAccount(r)!==account)return false;
  return start===null||r.date>=start&&r.date<=end;
 }).sort((a,b)=>b.record.date.localeCompare(a.record.date)||b.index-a.index).map(({record:r})=>{if(isIncome(r))incomeCents+=moneyCents(r.amount);else expenseCents+=moneyCents(r.amount);return r;});
 return {rows,count:rows.length,income:incomeCents/100,expense:expenseCents/100,total:kind==='income'?incomeCents/100:kind==='expense'?expenseCents/100:null};
}
