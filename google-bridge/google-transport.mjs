// DEV-only Google transport. No credentials stored; do not expose as HTTP endpoint.
const scope="https://www.googleapis.com/auth/spreadsheets";
const cloud="https://www.googleapis.com/auth/cloud-platform";
export function makeGoogleTransport({projectNumber,workbookId,getOidcToken,fetchImpl=fetch}) {
  if(!/^\d{6,20}$/.test(projectNumber)||!/^[-_A-Za-z0-9]{20,150}$/.test(workbookId)||typeof getOidcToken!=="function") throw Error("INVALID_DEV_CONFIG");
  const audience="//iam.googleapis.com/projects/"+projectNumber+"/locations/global/workloadIdentityPools/lalepro-gb2-dev/providers/vercel-dev";
  const service="lalepro-export-dev@lalepro-dev.iam.gserviceaccount.com";
  async function json(url,method,headers,body,stage){
    let r;
    try{r=await fetchImpl(url,{method,headers,...(body===undefined?{}:{body}),redirect:"error",signal:AbortSignal.timeout(15000)});}catch{throw Error(stage+"_NETWORK");}
    if(!r.ok) throw Error(stage+"_HTTP_"+r.status);
    try{return await r.json();}catch{throw Error(stage+"_RESPONSE");}
  }
  async function auth(){
    let oidc;try{oidc=await getOidcToken();}catch{throw Error("OIDC_UNAVAILABLE");}
    if(typeof oidc!=="string"||!oidc||oidc.length>20000) throw Error("OIDC_UNAVAILABLE");
    const exchange=await json("https://sts.googleapis.com/v1/token","POST",{"Content-Type":"application/x-www-form-urlencoded"},new URLSearchParams({audience,grant_type:"urn:ietf:params:oauth:grant-type:token-exchange",requested_token_type:"urn:ietf:params:oauth:token-type:access_token",subject_token_type:"urn:ietf:params:oauth:token-type:jwt",subject_token:oidc,scope:cloud}).toString(),"STS");
    if(typeof exchange.access_token!=="string"||!exchange.access_token) throw Error("STS_RESPONSE");
    const result=await json("https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/"+encodeURIComponent(service)+":generateAccessToken","POST",{"Authorization":"Bearer "+exchange.access_token,"Content-Type":"application/json"},JSON.stringify({scope:[scope],lifetime:"600s"}),"IAM");
    if(typeof result.accessToken!=="string"||!result.accessToken) throw Error("IAM_RESPONSE");
    return result.accessToken;
  }
  function url(range){
    const match=/^GB2_DEV!A([0-9]+):J([0-9]+)$/.exec(range);
    if(!match||match[1]!==match[2]||Number(match[1])<2||Number(match[1])>1001) throw Error("RANGE_NOT_ADMITTED");
    return "https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(workbookId)+"/values/"+encodeURIComponent(range);
  }
  return {
    async read(range){const path=url(range);const token=await auth();const r=await json(path+"?valueRenderOption=UNFORMATTED_VALUE","GET",{Authorization:"Bearer "+token},undefined,"SHEETS_READ");if(r.values===undefined)return [];if(!Array.isArray(r.values)||r.values.length>1||r.values.some(row=>!Array.isArray(row)))throw Error("INVALID_READBACK");return r.values[0]??[];},
    async writeRaw(range,values){const path=url(range);if(!Array.isArray(values)||values.length!==10||values.some(v=>!["string","number"].includes(typeof v)))throw Error("INVALID_VALUES");const token=await auth();await json(path+"?valueInputOption=RAW","PUT",{Authorization:"Bearer "+token,"Content-Type":"application/json"},JSON.stringify({range,majorDimension:"ROWS",values:[values]}),"SHEETS_WRITE");}
  };
}
