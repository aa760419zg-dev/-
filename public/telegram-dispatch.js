// Called only after a successful audited save. No user-entered message or destination is sent.
export async function dispatchTelegram({token,fetchImpl=globalThis.fetch}={}){
 if(!token)return {ok:false};
 try{const response=await fetchImpl('/api/telegram',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},signal:AbortSignal.timeout(55000),body:JSON.stringify({action:'operations'})});const result=await response.json();return {ok:response.ok&&result.configured!==false&&result.uncertain===0&&result.failed===0,...result};}catch{return {ok:false};}
}
