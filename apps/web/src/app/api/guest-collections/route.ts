import {getCloudflareContext} from "@opennextjs/cloudflare";
import {guestRequest} from "@/lib/collections/guest-server";
import type {RampDatabase} from "@/lib/ramp/repository";

export async function POST(request:Request) {
  if(process.env.NEXT_PUBLIC_CAVOS_NETWORK!=="testnet"||process.env.COLLECTION_GUEST_DEMO!=="true"||
    new URL(request.url).origin!==process.env.RAMP_WEB_ORIGIN)return new Response(null,{status:404});
  const {env}=await getCloudflareContext({async:true});
  return guestRequest(request,(env as unknown as {RAMP_DB:RampDatabase}).RAMP_DB);
}
