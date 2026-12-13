import test from "node:test";
import assert from "node:assert/strict";
import {makeGoogleTransport} from "./google-transport.mjs";
const range="GB2_DEV!A2:J2",values=[1,"GB2-DEMO-0001","2026-12-10","es-ru",1,2,3,4,0,0];
function fixture(fail=0){
  let calls=[],row=[];
  const fetchImpl=async(url,options)=>{
    calls.push({url,...options});
    if(fail&&calls.length===fail)return {ok:false,status:403,json:async()=>({secret:"do not log"})};
    let body;
    if(url.includes("sts.googleapis.com"))body={access_token:"fake-sts"};
    else if(url.includes("iamcredentials.googleapis.com"))body={accessToken:"fake-sheets"};
    else if(options.method==="PUT"){row=JSON.parse(options.body).values[0];body={updatedRows:1};}
    else body=row.length?{values:[row]}:{};
    return {ok:true,json:async()=>body};
  };
  return {calls,transport:makeGoogleTransport({projectNumber:"123456789012",workbookId:"synthetic_workbook_id_12345",getOidcToken:async()=>"fake-jwt",fetchImpl})};
}
test("keyless exchange then RAW write and unformatted read",async()=>{
 const {transport,calls}=fixture();assert.deepEqual(await transport.read(range),[]);await transport.writeRaw(range,values);assert.deepEqual(await transport.read(range),values);
 assert.equal(calls.length,9);assert.equal(new URLSearchParams(calls[0].body).get("subject_token"),"fake-jwt");assert.match(new URLSearchParams(calls[0].body).get("audience"),/123456789012.*lalepro-gb2-dev\/providers\/vercel-dev$/);
 assert.deepEqual(JSON.parse(calls[1].body).scope,["https://www.googleapis.com/auth/spreadsheets"]);assert.equal(calls[1].headers.Authorization,"Bearer fake-sts");assert.match(calls[5].url,/valueInputOption=RAW$/);assert.equal(calls[5].headers.Authorization,"Bearer fake-sheets");assert.match(calls[8].url,/valueRenderOption=UNFORMATTED_VALUE$/);
});
test("reject non DEV ranges before requesting credentials",async()=>{const {transport,calls}=fixture();for(const r of ["Sessions!A2:J2","GB2_DEV!A1:J1","GB2_DEV!A2:J3","GB2_DEV!A1002:J1002"]) await assert.rejects(transport.read(r),/RANGE_NOT_ADMITTED/);assert.equal(calls.length,0);});
test("reject malformed config",()=>assert.throws(()=>makeGoogleTransport({projectNumber:"bad",workbookId:"x",getOidcToken:async()=>""}),/INVALID_DEV_CONFIG/));
for(const [index,stage] of [[1,"STS"],[2,"IAM"],[3,"SHEETS_READ"]])test(stage+" failure sanitized",async()=>{const {transport}=fixture(index);await assert.rejects(transport.read(range),{message:stage+"_HTTP_403"});});
