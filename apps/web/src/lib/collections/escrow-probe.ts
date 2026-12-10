import { Address, Asset, Keypair, Networks, StrKey, Transaction, TransactionBuilder, scValToNative } from "@stellar/stellar-sdk";
import { RampError } from "../ramp/errors";
export const PROBE_ISSUER="GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const PROBE_ASSET=new Asset("USDC",PROBE_ISSUER);
export const PROBE_SAC=PROBE_ASSET.contractId(Networks.TESTNET);
export const PROBE_FACTORY="CDHBR6AFWLSLZGAQSXGYRBUEMZHV4AYHH7EAXVOU5VKOV3P5LSERR37D";
export const PROBE_ACTIONS=["trustline","deploy","fund","complete","approve","release"] as const;
export type ProbeAction=typeof PROBE_ACTIONS[number];
export type ProbeStep={action:ProbeAction;state:"preparing"|"prepared"|"signed"|"submitted"|"confirmed"|"failed";unsignedXdr?:string;signedXdr?:string;hash?:string;relayHash?:string;error?:string;ledger?:number};
export type ProbeRun={id:string;payer:string;operator:string;contractId:string|null;version:number;steps:ProbeStep[];createdAt:number;treasury?:string|null;wasmHash?:string|null};
export type ProbeConfig={payer:string;operator:string;apiKey:string;treasury:string|null;wasmHash:string|null};
export type ProbeAccount={id:string;thresholds:{low_threshold:number;med_threshold:number;high_threshold:number};signers:{key:string;type:string;weight:number}[];balances?:{asset_type:string;asset_code?:string;asset_issuer?:string;balance:string;is_authorized?:boolean}[]};
export function probeFail(message:string,code="ESCROW_PROBE_INVALID",status=409):never{throw new RampError(code,message,status);}
export function probeConfig(env:Record<string,string|undefined>,origin:string):ProbeConfig{
 if(env.NODE_ENV!=="development"||env.NEXT_PUBLIC_CAVOS_NETWORK!=="testnet"||env.ESCROW_TESTNET_ENABLED!=="true"||origin!=="http://localhost:3000")probeFail("Esta prueba está disponible solo en localhost y Stellar Testnet.","ESCROW_PROBE_DISABLED",503);
 const payer=env.ESCROW_TESTNET_PAYER??"",operator=env.ESCROW_TESTNET_OPERATOR??"";
 if(!StrKey.isValidEd25519PublicKey(payer)||!StrKey.isValidEd25519PublicKey(operator)||payer===operator||!env.TRUSTLESS_WORK_TESTNET_API_KEY)probeFail("Falta configurar las dos wallets de la prueba.","ESCROW_PROBE_NOT_CONFIGURED",503);
 const treasury=env.TRUSTLESS_WORK_TESTNET_TREASURY||null,wasmHash=env.ESCROW_TESTNET_WASM_HASH||null;
 if(treasury&&!StrKey.isValidEd25519PublicKey(treasury)||wasmHash&&!/^[a-f\d]{64}$/.test(wasmHash))probeFail("La configuración del protocolo no es válida.");
 return {payer,operator,treasury,wasmHash,apiKey:env.TRUSTLESS_WORK_TESTNET_API_KEY};
}
export function probeAction(run:ProbeRun):ProbeAction|null{return PROBE_ACTIONS.find(action=>!run.steps.some(step=>step.action===action&&step.state==="confirmed"))??null;}
export function probeSigner(action:ProbeAction,run:Pick<ProbeRun,"payer"|"operator">){return action==="fund"?run.payer:run.operator;}
export function probeRoles(run:Pick<ProbeRun,"payer"|"operator">){return {approver:run.operator,service_provider:run.operator,release_signer:run.operator,receiver:run.operator,platform:run.payer,dispute_resolver:run.payer};}
export function validateProbeEscrow(value:any,run:ProbeRun,initial=false){
 if(!value||BigInt(value.amount)!==10_000_000n||value.platform_fee!==0||value.trustline?.address!==PROBE_SAC||value.engagement_id!==`copby-wallet-test-${run.id}`||value.title!=="COP By real wallet test"||value.description!=="Testnet only. No bank payment."||value.receiver_memo!==0)probeFail("El escrow no coincide con la prueba de 1 USDC de Circle.");
 if(Object.keys(value.roles??{}).length!==6||Object.entries(probeRoles(run)).some(([name,address])=>value.roles[name]!==address))probeFail("Los roles del escrow cambiaron.");
 if(value.milestones?.length!==1||value.milestones[0].description!=="Wallet signing qualification; no CoDi payment")probeFail("La condición del escrow cambió.");
 if(value.flags?.disputed!==false||value.flags?.released!==false||value.flags?.resolved!==false)probeFail("El escrow no está disponible para este paso.");
 if(initial&&(value.milestones[0].approved!==false||value.milestones[0].status!==""||value.milestones[0].evidence!==""))probeFail("El escrow no tiene el estado inicial esperado.");
}
export function validateProbeEnvelope(xdr:string,action:ProbeAction,run:ProbeRun,config:ProbeConfig){
 let tx;try{tx=TransactionBuilder.fromXDR(xdr,Networks.TESTNET);}catch{probeFail("La transacción preparada no es válida.");}
 if(!(tx instanceof Transaction)||tx.source!==probeSigner(action,run)||tx.operations.length!==1||tx.signatures.length!==0||tx.memo.type!=="none"||!tx.timeBounds||BigInt(tx.timeBounds.maxTime)===0n||BigInt(tx.fee)>10_000_000n)probeFail("La transacción cambia la cuenta, los límites o las operaciones de la prueba.");
 const op=tx.operations[0];if(op.source&&op.source!==tx.source)probeFail("La operación usa otra cuenta.");
 if(action==="trustline"){
  if(op.type!=="changeTrust"||!(op.line instanceof Asset)||op.line.isNative()||op.line.getCode()!=="USDC"||op.line.getIssuer()!==PROBE_ISSUER||op.limit!=="100.0000000")probeFail("La trustline no corresponde a Circle USDC de Testnet.");return tx;
 }
 if(op.type!=="invokeHostFunction"||op.func.switch().name!=="hostFunctionTypeInvokeContract")probeFail("Solo se permite la llamada Soroban de la prueba.");
 if(op.auth?.some(entry=>entry.credentials().switch().name!=="sorobanCredentialsSourceAccount"))probeFail("La transacción solicita una autorización adicional no validada.");
 const call=op.func.invokeContract(),target=Address.fromScAddress(call.contractAddress()).toString(),method=call.functionName().toString(),args=call.args().map(scValToNative);
 const same=(actual:unknown,expected:unknown)=>{if(JSON.stringify(actual)!==JSON.stringify(expected))probeFail("Los argumentos no coinciden con el paso revisado.");};
 if(action==="deploy"){
  if(target!==PROBE_FACTORY||method!=="tw_new_single_release_escrow"||args.length!==6||!config.wasmHash||Buffer.from(args[1]).toString("hex")!==config.wasmHash||Buffer.from(args[2]).length!==32||args[0]!==run.operator||args[3]!=="initialize_escrow"||args[4]?.length!==1||args[5]?.length!==0)probeFail("El factory o el código del escrow no coincide con la versión revisada.");
  validateProbeEscrow(args[4][0],run,true);return tx;
 }
 if(!run.contractId||target!==run.contractId)probeFail("La transacción llama a otro contrato.");
 if(action==="fund"){
  if(!config.treasury||method!=="fund_escrow"||args.length!==3||args[0]!==run.payer||BigInt(args[2])!==10_000_000n)probeFail("No se puede depositar sin validar el monto y la cuenta del protocolo.");
  validateProbeEscrow(args[1],run,true);
 }else if(action==="complete"){if(method!=="change_milestone_status")probeFail("Método incorrecto.");same(args,[0,"completed","Testnet wallet test only; no bank receipt",run.operator]);}
 else if(action==="approve"){if(method!=="approve_milestone")probeFail("Método incorrecto.");same(args,[0,run.operator]);}
 else if(action==="release"){if(!config.treasury||method!=="release_funds")probeFail("Falta verificar la cuenta oficial del protocolo.");same(args,[run.operator,config.treasury]);}
 return tx;
}
export function verifyProbeSignature(signedXdr:string,storedXdr:string,account:ProbeAccount){
 const tx=TransactionBuilder.fromXDR(signedXdr,Networks.TESTNET),stored=TransactionBuilder.fromXDR(storedXdr,Networks.TESTNET);
 if(!(tx instanceof Transaction)||!(stored instanceof Transaction)||tx.hash().toString("hex")!==stored.hash().toString("hex")||account.id!==stored.source)probeFail("La firma cambió la transacción revisada.");
 const threshold=Math.max(1,account.thresholds.low_threshold,account.thresholds.med_threshold,account.thresholds.high_threshold);
 let weight=0;for(const signer of account.signers){if(signer.type!=="ed25519_public_key"||!Number.isSafeInteger(signer.weight)||signer.weight<=0)continue;const key=Keypair.fromPublicKey(signer.key);if(tx.signatures.some(s=>key.verify(tx.hash(),s.signature())))weight+=signer.weight;}
 if(!Number.isSafeInteger(threshold)||weight<threshold)probeFail("La firma no autoriza esta cuenta Stellar.","ESCROW_PROBE_SIGNATURE_INVALID",401);
 return tx;
}
