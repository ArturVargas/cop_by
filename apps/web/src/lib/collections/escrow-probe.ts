import { Address, Asset, Keypair, Networks, StrKey, Transaction, TransactionBuilder, scValToNative, xdr } from "@stellar/stellar-sdk";
import { escrowTerms, type CollectionEscrowTerms } from "./escrow-terms";
import { RampError } from "../ramp/errors";
export const PROBE_ISSUER="GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
export const PROBE_ASSET=new Asset("USDC",PROBE_ISSUER);
export const PROBE_SAC=PROBE_ASSET.contractId(Networks.TESTNET);
export const PROBE_FACTORY="CDHBR6AFWLSLZGAQSXGYRBUEMZHV4AYHH7EAXVOU5VKOV3P5LSERR37D";
export const PROBE_ACTIONS=["trustline","deploy","fund","complete","approve","release"] as const;
export type ProbeAction=typeof PROBE_ACTIONS[number];
export type ProbeStep={action:ProbeAction;state:"preparing"|"prepared"|"signed"|"submitted"|"confirmed"|"failed";unsignedXdr?:string;signedXdr?:string;hash?:string;relayHash?:string;candidateHash?:string;auth?:string[];error?:string;ledger?:number};
export type ProbeRun={collection?:CollectionEscrowTerms;settlementSigner?:string;id:string;payer:string;operator:string;contractId:string|null;version:number;steps:ProbeStep[];createdAt:number;treasury?:string|null;temporaryTreasury?:boolean;wasmHash?:string|null;factoryWasmHash?:string|null};
export type ProbeConfig={operatorSponsored?:boolean;payer:string;operator:string;apiKey:string;treasury:string|null;temporaryTreasury?:boolean;wasmHash:string|null;factoryWasmHash?:string|null};
export type ProbeIntent={runId:string;action:ProbeAction;hash:string|null};
export type ProbeAccount={id:string;sequence?:string;thresholds:{low_threshold:number;med_threshold:number;high_threshold:number};signers:{key:string;type:string;weight:number}[];balances?:{asset_type:string;asset_code?:string;asset_issuer?:string;balance:string;is_authorized?:boolean}[]};
export function probeFail(message:string,code="ESCROW_PROBE_INVALID",status=409):never{throw new RampError(code,message,status);}
export function probeConfig(env:Record<string,string|undefined>,origin:string):ProbeConfig{
 if(env.NODE_ENV!=="development"||env.NEXT_PUBLIC_CAVOS_NETWORK!=="testnet"||env.ESCROW_TESTNET_ENABLED!=="true"||origin!=="http://localhost:3000")probeFail("Esta prueba está disponible solo en localhost y Stellar Testnet.","ESCROW_PROBE_DISABLED",503);
 return testnetEscrowConfig(env);
}
export function testnetEscrowConfig(env:Record<string,string|undefined>):ProbeConfig{
 if(env.NEXT_PUBLIC_CAVOS_NETWORK!=="testnet")probeFail("El escrow del piloto requiere Stellar Testnet.","ESCROW_PROBE_DISABLED",503);
 const payer=env.ESCROW_TESTNET_PAYER??"",operator=env.ESCROW_TESTNET_OPERATOR??"";
 if(!StrKey.isValidEd25519PublicKey(payer)||!StrKey.isValidEd25519PublicKey(operator)||payer===operator||!env.TRUSTLESS_WORK_TESTNET_API_KEY)probeFail("Falta configurar las dos wallets de la prueba.","ESCROW_PROBE_NOT_CONFIGURED",503);
 const temporary=env.ESCROW_TESTNET_TEMPORARY_FEE_RECIPIENT||null;
 if(temporary&&env.TRUSTLESS_WORK_TESTNET_TREASURY)probeFail("Configura solo el receptor temporal o la cuenta oficial de comisión.");
 const treasury=temporary||env.TRUSTLESS_WORK_TESTNET_TREASURY||null,wasmHash=env.ESCROW_TESTNET_WASM_HASH||null,factoryWasmHash=env.ESCROW_TESTNET_FACTORY_WASM_HASH||null;
 if(treasury&&(!StrKey.isValidEd25519PublicKey(treasury)||treasury===operator)||wasmHash&&!/^[a-f\d]{64}$/.test(wasmHash)||factoryWasmHash&&!/^[a-f\d]{64}$/.test(factoryWasmHash))probeFail("La configuración del protocolo no es válida.");
 return {payer,operator,treasury,temporaryTreasury:!!temporary,wasmHash,factoryWasmHash,apiKey:env.TRUSTLESS_WORK_TESTNET_API_KEY};
}
export function probeAction(run:ProbeRun):ProbeAction|null{return PROBE_ACTIONS.find(action=>!run.steps.some(step=>step.action===action&&step.state==="confirmed"))??null;}
export function isSettlementAction(action:ProbeAction|null){return action==="complete"||action==="approve"||action==="release";}
export function agentDeploy(action:ProbeAction|null,run:Pick<ProbeRun,"collection"|"settlementSigner">){
 return action==="deploy"&&run.collection?.mode==="MXN"&&run.collection.autoDeploy===true&&!!run.settlementSigner;
}
export function probeSigner(action:ProbeAction,run:Pick<ProbeRun,"payer"|"operator"|"settlementSigner"|"collection">){
 return action==="fund"?run.payer:isSettlementAction(action)||agentDeploy(action,run)?run.settlementSigner??run.operator:run.operator;
}
export function probeRoles(run:Pick<ProbeRun,"payer"|"operator"|"collection"|"settlementSigner">){
 const signer=run.settlementSigner??run.operator;
 return {approver:signer,service_provider:signer,release_signer:signer,receiver:run.collection?.receiver??run.operator,platform:run.payer,dispute_resolver:run.payer};
}
export function validateProbeEscrow(value:any,run:ProbeRun,initial=false){
 const terms=escrowTerms(run);
 if(!value||BigInt(value.amount)!==terms.amount||value.platform_fee!==0||value.trustline?.address!==PROBE_SAC||value.engagement_id!==terms.engagementId||value.title!==terms.title||value.description!==terms.description||value.receiver_memo!==0)probeFail("El escrow no coincide con los términos acordados en Testnet.");
 if(Object.keys(value.roles??{}).length!==6||Object.entries(probeRoles(run)).some(([name,address])=>value.roles[name]!==address))probeFail("Los roles del escrow cambiaron.");
 if(value.milestones?.length!==1||value.milestones[0].description!==terms.milestone)probeFail("La condición del escrow cambió.");
 if(value.flags?.disputed!==false||value.flags?.released!==false||value.flags?.resolved!==false)probeFail("El escrow no está disponible para este paso.");
 if(initial&&(value.milestones[0].approved!==false||value.milestones[0].status!=="pending"||value.milestones[0].evidence!==""))probeFail("El escrow no tiene el estado inicial esperado.");
}
export function validateProbeEnvelope(xdr:string,action:ProbeAction,run:ProbeRun,config:ProbeConfig,expectedAuth:string[]=[]){
 if(xdr.length>12000)probeFail("La transacción supera el límite de esta prueba local.");
 let tx;try{tx=TransactionBuilder.fromXDR(xdr,Networks.TESTNET);}catch{probeFail("La transacción preparada no es válida.");}
 if(!(tx instanceof Transaction)||tx.source!==probeSigner(action,run)||tx.operations.length!==1||tx.signatures.length!==0||tx.memo.type!=="none"||!tx.timeBounds||BigInt(tx.timeBounds.maxTime)===0n||BigInt(tx.fee)>10_000_000n)probeFail("La transacción cambia la cuenta, los límites o las operaciones de la prueba.");
 const op=tx.operations[0];if(op.source&&op.source!==tx.source)probeFail("La operación usa otra cuenta.");
 if(action==="trustline"){
  if(op.type!=="changeTrust"||!(op.line instanceof Asset)||op.line.isNative()||op.line.getCode()!=="USDC"||op.line.getIssuer()!==PROBE_ISSUER||op.limit!=="100.0000000")probeFail("La trustline no corresponde a Circle USDC de Testnet.");return tx;
 }
 if(op.type!=="invokeHostFunction"||op.func.switch().name!=="hostFunctionTypeInvokeContract")probeFail("Solo se permite la llamada Soroban de la prueba.");
 if(op.auth?.some(entry=>entry.credentials().switch().name!=="sorobanCredentialsSourceAccount"))probeFail("La transacción solicita una autorización adicional no validada.");
 if(JSON.stringify((op.auth??[]).map(entry=>entry.rootInvocation().toXDR("base64")))!==JSON.stringify(expectedAuth))probeFail("Las autorizaciones no coinciden con la simulación independiente de Stellar.");
 const call=op.func.invokeContract(),target=Address.fromScAddress(call.contractAddress()).toString(),method=call.functionName().toString(),args=call.args().map(scValToNative);
 const same=(actual:unknown,expected:unknown)=>{if(JSON.stringify(actual)!==JSON.stringify(expected))probeFail("Los argumentos no coinciden con el paso revisado.");};
 if(action==="deploy"){
  if(target!==PROBE_FACTORY||method!=="tw_new_single_release_escrow"||args.length!==6||!config.wasmHash||Buffer.from(args[1]).toString("hex")!==config.wasmHash||Buffer.from(args[2]).length!==32||args[0]!==probeSigner(action,run)||args[3]!=="initialize_escrow"||args[4]?.length!==1||args[5]?.length!==0)probeFail("El factory o el código del escrow no coincide con la versión revisada.");
  validateProbeEscrow(args[4][0],run,true);return tx;
 }
 if(!run.contractId||target!==run.contractId)probeFail("La transacción llama a otro contrato.");
 if(action==="fund"){
  if(!config.treasury||method!=="fund_escrow"||args.length!==3||args[0]!==run.payer||BigInt(args[2])!==escrowTerms(run).amount)probeFail("No se puede depositar sin validar el monto y la cuenta del protocolo.");
  validateProbeEscrow(args[1],run,true);
 }else if(action==="complete"){if(method!=="change_milestone_status")probeFail("Método incorrecto.");same(args,[0,"completed",escrowTerms(run).evidence,probeSigner(action,run)]);}
 else if(action==="approve"){if(method!=="approve_milestone")probeFail("Método incorrecto.");same(args,[0,probeSigner(action,run)]);}
 else if(action==="release"){if(!config.treasury||method!=="release_funds")probeFail("Falta verificar la cuenta oficial del protocolo.");same(args,[probeSigner(action,run),config.treasury]);}
 return tx;
}
export function verifyProbeSignature(signedXdr:string,storedXdr:string,account:ProbeAccount){
 const tx=TransactionBuilder.fromXDR(signedXdr,Networks.TESTNET),stored=TransactionBuilder.fromXDR(storedXdr,Networks.TESTNET);
 if(!(tx instanceof Transaction)||!(stored instanceof Transaction)||tx.hash().toString("hex")!==stored.hash().toString("hex")||account.id!==stored.source)probeFail("La firma cambió la transacción revisada.");
 const threshold=Math.max(1,account.thresholds.med_threshold),matched=new Set<string>();let weight=0;
 for(const signature of tx.signatures){
  const signer=account.signers.find(s=>{if(s.type!=="ed25519_public_key"||!Number.isSafeInteger(s.weight)||s.weight<=0)return false;const key=Keypair.fromPublicKey(s.key);try{return key.signatureHint().equals(signature.hint())&&key.verify(tx.hash(),signature.signature());}catch{return false;}});
  if(!signer||matched.has(signer.key))probeFail("La firma incluye un firmante o hint no válido.");matched.add(signer.key);weight+=signer.weight;
 }
 if(!Number.isSafeInteger(threshold)||weight<threshold)probeFail("La firma no autoriza esta cuenta Stellar.","ESCROW_PROBE_SIGNATURE_INVALID",401);
 return tx;
}
export function verifyProbeRelease(events:xdr.ContractEvent[],run:ProbeRun,config:ProbeConfig){
 if(!run.contractId||!config.treasury)probeFail("Falta identificar el contrato o la cuenta del protocolo.");
 const totals=new Map<string,bigint>(),terms=escrowTerms(run),receiver=run.collection?.receiver??run.operator;
 for(const event of events){
  const id=event.contractId();if(!id||Address.fromScAddress(xdr.ScAddress.scAddressTypeContract(id)).toString()!==PROBE_SAC||event.type().name!=="contract"||event.body().switch()!==0)continue;
  const body=event.body().v0(),topics=body.topics().map(scValToNative);if(topics[0]!=="transfer"||topics[1]!==run.contractId)continue;
  const value=scValToNative(body.data()),amount=typeof value==="bigint"?value:value?.amount;
  if(typeof topics[2]!=="string"||typeof amount!=="bigint"||amount<=0n||![receiver,config.treasury].includes(topics[2]))probeFail("La liberación incluye una transferencia no esperada.");
  totals.set(topics[2],(totals.get(topics[2])??0n)+amount);
 }
 const expected=new Map<string,bigint>();
 for(const [address,units] of [[receiver,terms.net],[config.treasury,terms.fee]] as const)if(units>0n)expected.set(address,(expected.get(address)??0n)+units);
 if(totals.size!==expected.size||[...expected].some(([address,units])=>totals.get(address)!==units))probeFail("Falta confirmar el neto del receptor y la comisión real del protocolo.");
}
