/** GB.2 synthetic-only transport contract. Not an auth boundary; no production adapter. */
export function project(receipt) {
  const keys=["environment","status","profile","revision","session_id","date","direction","first_known","first_hard","first_unknown","retry_known","retry_hard","retry_unknown"];
  if(!receipt || Object.keys(receipt).length!==keys.length || keys.some(k=>!Object.hasOwn(receipt,k))) throw Error("INVALID_RECEIPT_SHAPE");
  if(receipt.environment!=="synthetic"||receipt.status!=="applied"||receipt.profile!=="GB2-DEV-A") throw Error("NOT_ADMITTED");
  if(!Number.isSafeInteger(receipt.revision)||receipt.revision<1||receipt.revision>1000) throw Error("REVISION_OUT_OF_RANGE");
  if(receipt.session_id!==`GB2-DEMO-${String(receipt.revision).padStart(4,"0")}`) throw Error("INVALID_DEMO_ID");
  if(!/^2026-12-(0[1-9]|[12][0-9]|3[01])$/.test(receipt.date)||!["es-ru","ru-es"].includes(receipt.direction)) throw Error("INVALID_DEMO_FIELDS");
  const counts=keys.slice(7).map(k=>receipt[k]);
  if(counts.some(n=>!Number.isSafeInteger(n)||n<0||n>500)||counts.slice(0,3).reduce((a,b)=>a+b,0)<1||counts.slice(3).reduce((a,b)=>a+b,0)>4*counts.slice(0,3).reduce((a,b)=>a+b,0)) throw Error("INVALID_COUNTS");
  return {range:`GB2_DEV!A${receipt.revision+1}:J${receipt.revision+1}`,values:[receipt.revision,receipt.session_id,receipt.date,receipt.direction,...counts]};
}

export async function deliver(receipt,transport) {
  const {range,values}=project(receipt);
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  let current=await transport.read(range);
  if(!Array.isArray(current)) throw Error("INVALID_READBACK");
  if(current.length && !same(current,values)) throw Error("ROW_CONFLICT");
  if(!current.length) await transport.writeRaw(range,values);
  current=await transport.read(range);
  if(!same(current,values)) throw Error("VERIFY_FAILED");
  return {status:"verified",revision:receipt.revision,range};
}
