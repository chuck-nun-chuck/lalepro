import {createHandler} from "./auth.mjs";
// Closed until owner-approved OAuth client is registered and resource binding tested.
Deno.serve(createHandler({clientId:Deno.env.get("LALEPRO_AL2_CLIENT_ID")??"",enabled:Deno.env.get("LALEPRO_AL2_ENABLED")==="true"}));
