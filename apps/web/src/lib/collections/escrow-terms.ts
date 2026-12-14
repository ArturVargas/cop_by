export type CollectionEscrowTerms={autoDeploy?:boolean;orderId:string;mode:"USDC"|"MXN";receiver:string;netUnits:string;grossUnits:string;feeUnits:string;fundingDeadline?:number};
export function grossCollection(net:bigint){
 if(net<=0n||net>1_000_000_000n)throw Error("El importe supera el límite de 100 USDC de Testnet.");
 const fee=(net-1n)*30n/9970n;
 return {gross:net+fee,fee,net};
}
export function escrowTerms(run:{id:string;collection?:CollectionEscrowTerms}){
 const c=run.collection;
 return c?{amount:BigInt(c.grossUnits),net:BigInt(c.netUnits),fee:BigInt(c.feeUnits),engagementId:`copby-collection-${c.orderId}`,title:"COP By collection",description:`Testnet collection ${c.orderId}`,milestone:c.mode==="MXN"?"Manual MXN receipt confirmed by operator":"USDC settlement to merchant",evidence:`COP By Testnet order ${c.orderId}; ${c.mode==="MXN"?"manual bank confirmation":"USDC settlement"}`}:{amount:10_000_000n,net:9_970_000n,fee:30_000n,engagementId:`copby-wallet-test-${run.id}`,title:"COP By real wallet test",description:"Testnet only. No bank payment.",milestone:"Wallet signing qualification; no CoDi payment",evidence:"Testnet wallet test only; no bank receipt"};
}
