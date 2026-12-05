let generation=0;
/** A logout intent cancels signing before any asynchronous session cleanup. */
export function walletSigningGuard():()=>void {const expected=generation;return()=>{if(expected!==generation)throw new Error("La sesión de la cuenta terminó. Abre el pago de nuevo.");};}
export async function logoutWallet(revoke:()=>Promise<unknown>,logout:()=>unknown|Promise<unknown>):Promise<void>{
 generation++;
 try{await revoke();}catch{/* Local signing is already stopped; remote payment cookies expire after 15 minutes. */}
 finally{await logout();}
}
