import { handleWalletRampRequest } from "@/lib/ramp/wallet-api";
export const dynamic="force-dynamic";
async function handle(request:Request,{params}:{params:Promise<{path:string[]}>}){return handleWalletRampRequest(request,(await params).path);}
export {handle as GET,handle as POST,handle as DELETE};
