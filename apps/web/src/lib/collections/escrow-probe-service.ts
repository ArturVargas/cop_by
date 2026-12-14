import { Address, FeeBumpTransaction, Networks, Operation, Transaction, TransactionBuilder, rpc, nativeToScVal, scValToNative, xdr } from "@stellar/stellar-sdk";
import { escrowTerms } from "./escrow-terms";
import { unitsToAmount } from "../ramp/domain";
import { EscrowProbeRepository } from "./escrow-probe-repository";
import { readBytes } from "../ramp/body";
import { PROBE_ASSET, PROBE_ISSUER, PROBE_SAC, PROBE_FACTORY, agentDeploy, isSettlementAction, probeAction, probeFail, probeRoles, probeSigner, validateProbeEnvelope, validateProbeEscrow, verifyProbeSignature, verifyProbeRelease, type ProbeAccount, type ProbeAction, type ProbeConfig, type ProbeRun, type ProbeIntent } from "./escrow-probe";

const API="https://dev.api.trustlesswork.com",HORIZON="https://horizon-testnet.stellar.org",RPC="https://soroban-testnet.stellar.org";
export type ProbeIO={account:(address:string)=>Promise<ProbeAccount>;prepare:(action:ProbeAction,run:ProbeRun)=>Promise<string>;transaction:(hash:string)=>Promise<any>;submit:(xdr:string,classic:boolean)=>Promise<any>;escrow:(run:ProbeRun)=>Promise<any>;balance:(run:ProbeRun)=>Promise<bigint>;history:(source:string,hash:string)=>Promise<string|null>;executable:(id:string)=>Promise<string>;auth:(unsignedXdr:string)=>Promise<string[]>;closedAt:()=>Promise<number>};
function parsed(xdr:string){return TransactionBuilder.fromXDR(xdr,Networks.TESTNET);}
function expires(xdr:string){const tx=parsed(xdr);return tx instanceof Transaction?Number(tx.timeBounds?.maxTime??0)*1000:0;}
function trustline(account:ProbeAccount){return account.balances?.find(b=>b.asset_code==="USDC"&&b.asset_issuer===PROBE_ISSUER&&b.is_authorized===true);}
async function json(url:string,options:RequestInit={}){
 const response=await fetch(url,{...options,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(25000)});
 if(!response.ok)probeFail(`El servicio de Testnet rechazó la solicitud (HTTP ${response.status}). Consulta el mismo paso antes de reintentar.`,"ESCROW_PROBE_PROVIDER_ERROR",502);
 return JSON.parse(new TextDecoder().decode(await readBytes(response,524288)));
}
export function liveIO(config:ProbeConfig):ProbeIO{
 const server=new rpc.Server(RPC);
 const request=(path:string,body:unknown)=>json(API+path,{method:"POST",headers:{"x-api-key":config.apiKey,"Content-Type":"application/json"},body:JSON.stringify(body)});
 const simulate=async(run:ProbeRun,contract:string,method:string,args:any[])=>{
  const account=await server.getAccount(run.operator);
  const tx=new TransactionBuilder(account,{fee:"10000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.invokeContractFunction({contract,function:method,args})).setTimeout(300).build();
  const result=await server.simulateTransaction(tx);if(!rpc.Api.isSimulationSuccess(result)||!result.result)probeFail("No pudimos leer el estado del contrato en Testnet.","ESCROW_PROBE_CHAIN_READ",502);return result.result.retval;
 };
 return {
  account:address=>json(HORIZON+"/accounts/"+address),
  prepare:async(action,run)=>{
   const terms=escrowTerms(run);
   if(action==="trustline"){
    const account=await server.getAccount(run.operator);return new TransactionBuilder(account,{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.changeTrust({asset:PROBE_ASSET,limit:"100"})).setTimeout(300).build().toXDR();
   }
   if(config.temporaryTreasury&&action!=="deploy"){
    if(!run.contractId||!config.treasury)probeFail("Falta configurar el escrow y el receptor temporal de comisión.");
    const signer=probeSigner(action,run);
    const calls={fund:{method:"fund_escrow",args:async()=>[Address.fromString(run.payer).toScVal(),await simulate(run,run.contractId!,"get_escrow",[]),nativeToScVal(terms.amount,{type:"i128"})]},complete:{method:"change_milestone_status",args:async()=>[nativeToScVal(0,{type:"u32"}),nativeToScVal("completed"),nativeToScVal(terms.evidence),Address.fromString(signer).toScVal()]},approve:{method:"approve_milestone",args:async()=>[nativeToScVal(0,{type:"u32"}),Address.fromString(signer).toScVal()]},release:{method:"release_funds",args:async()=>[Address.fromString(signer).toScVal(),Address.fromString(config.treasury!).toScVal()]}};
    const call=calls[action],account=await server.getAccount(signer);
    const timeout=action==="fund"&&run.collection?.fundingDeadline?Math.min(300,Math.floor((run.collection.fundingDeadline-Date.now())/1000)):300;
    if(timeout<15)probeFail("El plazo para depositar está por vencer. Conserva el mismo cobro.");
    const tx=new TransactionBuilder(account,{fee:"10000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.invokeContractFunction({contract:run.contractId,function:call.method,args:await call.args()})).setTimeout(timeout).build();
    return (await server.prepareTransaction(tx)).toXDR();
   }
   const roles=probeRoles(run),endpoint:Record<string,string>={deploy:"/deployer/single-release",fund:"/escrow/single-release/fund-escrow",complete:"/escrow/single-release/change-milestone-status",approve:"/escrow/single-release/approve-milestone",release:"/escrow/single-release/release-funds"};
   const body:Record<string,unknown>=action==="deploy"?{signer:probeSigner(action,run),engagementId:terms.engagementId,title:terms.title,description:terms.description,roles:{approver:roles.approver,serviceProvider:roles.service_provider,releaseSigner:roles.release_signer,receiver:roles.receiver,platformAddress:roles.platform,disputeResolver:roles.dispute_resolver},amount:Number(unitsToAmount(terms.amount,7)),platformFee:0,milestones:[{description:terms.milestone}],trustline:{address:PROBE_ISSUER,symbol:"USDC"}}:
    action==="fund"?{contractId:run.contractId,signer:run.payer,amount:Number(unitsToAmount(terms.amount,7))}:action==="complete"?{contractId:run.contractId,milestoneIndex:"0",newStatus:"completed",newEvidence:terms.evidence,serviceProvider:roles.service_provider}:action==="approve"?{contractId:run.contractId,milestoneIndex:"0",approver:roles.approver}:{contractId:run.contractId,releaseSigner:roles.release_signer};
   const result=await request(endpoint[action],body);if(typeof result.unsignedTransaction!=="string"||result.unsignedTransaction.length>12000)probeFail("El proveedor no devolvió una transacción válida para el límite de esta prueba.");return result.unsignedTransaction;
  },
  transaction:hash=>server.getTransaction(hash),
  submit:async(xdr,classic)=>classic?json(HORIZON+"/transactions",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({tx:xdr}).toString()}):server.sendTransaction(parsed(xdr)),
  escrow:async run=>scValToNative(await simulate(run,run.contractId!,"get_escrow",[])),
  balance:async run=>BigInt(scValToNative(await simulate(run,PROBE_SAC,"balance",[Address.fromString(run.contractId!).toScVal()]))),
  executable:async id=>{
   const key=xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({contract:Address.fromString(id).toScAddress(),key:xdr.ScVal.scvLedgerKeyContractInstance(),durability:xdr.ContractDataDurability.persistent()}));
   const entry=(await server.getLedgerEntries(key)).entries[0];if(!entry)probeFail("No encontramos el código del contrato en Testnet.");return entry.val.contractData().val().instance().executable().wasmHash().toString("hex");
  },
  auth:async unsignedXdr=>{
   const tx=parsed(unsignedXdr);if(!(tx instanceof Transaction)||tx.operations[0].type!=="invokeHostFunction")probeFail("La transacción no es Soroban.");
   const op=tx.operations[0],bare=TransactionBuilder.cloneFrom(tx).clearOperations().addOperation(Operation.invokeHostFunction({func:op.func,auth:[]})).build();
   const simulation=await server.simulateTransaction(bare);if(!rpc.Api.isSimulationSuccess(simulation)||!simulation.result)probeFail("No se pudo verificar la autorización con Stellar.");
   return simulation.result.auth.map(entry=>entry.rootInvocation().toXDR("base64"));
  },
  closedAt:async()=>Date.parse((await json(HORIZON+"/ledgers?order=desc&limit=1"))._embedded.records[0].closed_at),
  history:async(source,hash)=>{
   const result=await json(HORIZON+`/accounts/${source}/transactions?order=desc&limit=30&include_failed=true`);
   for(const row of result._embedded?.records??[]){const tx=parsed(row.envelope_xdr);const inner=tx instanceof FeeBumpTransaction?tx.innerTransaction:tx;if(inner.hash().toString("hex")===hash)return tx.hash().toString("hex");}return null;
  },
 };
}
export class EscrowProbeService {
 private readonly io:ProbeIO;
 constructor(private readonly repo:Pick<EscrowProbeRepository,"open"|"save">,private readonly config:ProbeConfig,io?:ProbeIO){this.io=io??liveIO(config);}
 private async run(address:string){
  if(address!==this.config.payer)probeFail("Entra con la cuenta Cavos autorizada para esta prueba.","ESCROW_PROBE_WRONG_PAYER",403);
  const run=await this.repo.open(this.config);
  if(run.operator!==this.config.operator||run.wasmHash!==this.config.wasmHash||(run.factoryWasmHash??null)!==(this.config.factoryWasmHash??null)||run.treasury&&(run.treasury!==this.config.treasury||!!run.temporaryTreasury!==!!this.config.temporaryTreasury))probeFail("La configuración cambió. Conserva la prueba original y revisa sus transacciones.");return run;
 }
 private view(run:ProbeRun){return {run,action:probeAction(run),issuer:PROBE_ISSUER,assetContract:PROBE_SAC,network:"testnet",amount:unitsToAmount(escrowTerms(run).amount,7),protocolTreasury:this.config.treasury,temporaryTreasury:!!this.config.temporaryTreasury,blockers:[...(!this.config.wasmHash||!this.config.factoryWasmHash?["Falta fijar el código del factory y del escrow de Testnet."]:[]),...(!this.config.treasury?["Falta confirmar la cuenta oficial de comisión de Trustless Work. El depósito permanece bloqueado."]:[])],collectionFundingEnabled:false};}
 private async verifyCode(run:ProbeRun){
  if(run.contractId&&await this.io.executable(run.contractId)!==this.config.wasmHash)probeFail("El código del escrow no coincide con la versión revisada.","ESCROW_PROBE_CODE_CHANGED");
  if(!this.config.factoryWasmHash)probeFail("Falta fijar el código del factory de Testnet.","ESCROW_PROBE_CODE_REQUIRED");
  if(await this.io.executable(PROBE_FACTORY)!==this.config.factoryWasmHash)probeFail("El factory de Testnet cambió de código.","ESCROW_PROBE_CODE_CHANGED");
 }
 async retryPreparation(address:string,intent:ProbeIntent){
  const run=await this.run(address),action=probeAction(run),step=run.steps.find(s=>s.action===action);
  if(!action||!step||intent.runId!==run.id||intent.action!==action||intent.hash!==(step.hash??null)||step.signedXdr||!["preparing","failed","prepared"].includes(step.state))probeFail("Solo puedes recuperar el borrador que aún no firmaste.");
  if(step.unsignedXdr){
   const closedAt=await this.io.closedAt();if(!Number.isFinite(closedAt)||expires(step.unsignedXdr)>=Date.now()||closedAt<=expires(step.unsignedXdr))probeFail("El borrador todavía puede ser válido. Conserva el mismo paso.");
   const tx=parsed(step.unsignedXdr),account=await this.io.account(probeSigner(action,run));
   if(!(tx instanceof Transaction)||!account.sequence||BigInt(account.sequence)>=BigInt(tx.sequence)||(await this.io.transaction(step.hash!)).status!=="NOT_FOUND")probeFail("La secuencia cambió o ya existe un resultado. Revisa la transacción antes de sustituirla.");
  }
  // Every prior draft remains in the append-only encrypted audit snapshot.
  run.steps=run.steps.filter(s=>s.action!==action);return this.view(await this.repo.save(run));
 }
 async retryAgentSettlement(address:string){
  const run=await this.run(address),action=probeAction(run),step=run.steps.find(s=>s.action===action);
  if(!run.settlementSigner||!(isSettlementAction(action)||agentDeploy(action,run))||!step?.signedXdr||!step.hash) return false;
  const tx=parsed(step.signedXdr);
  if(!(tx instanceof Transaction)||tx.source!==run.settlementSigner||tx.hash().toString("hex")!==step.hash)probeFail("La firma guardada no corresponde al agente de este cobro.");
  // Agent settlements submit directly to RPC, so the saved envelope hash is canonical.
  const result=await this.io.transaction(step.hash);
  const closedFailure=result.status==="FAILED"&&step.state==="failed"&&step.relayHash===step.hash;
  const expired=result.status==="NOT_FOUND"&&expires(step.signedXdr)<=Date.now()&&await this.io.closedAt()>expires(step.signedXdr);
  if(!closedFailure&&!expired)return false;
  run.steps=run.steps.filter(s=>s.action!==action);
  await this.repo.save(run);
  return true;
 }
 async status(address:string){return this.view(await this.run(address));}
 async prerequisites(address:string){const run=await this.run(address);const [payer,operator]=await Promise.all([this.io.account(run.payer),this.io.account(run.operator)]);return {...this.view(run),accounts:{payer:{address:payer.id,usdc:trustline(payer)?.balance??null,xlm:payer.balances?.find(b=>b.asset_type==="native")?.balance??null},operator:{address:operator.id,usdc:trustline(operator)?.balance??null,xlm:operator.balances?.find(b=>b.asset_type==="native")?.balance??null}}};}
 async prepare(address:string){
  let run=await this.run(address);const action=probeAction(run);if(!action)return this.view(run);
  const old=run.steps.find(s=>s.action===action);if(old)return this.view(run);
  if(action!=="trustline")await this.verifyCode(run);
  if(action!=="trustline"&&!this.config.wasmHash)probeFail("Falta fijar el código de Testnet antes de crear el escrow.");
  if(action==="fund"||action==="release"){
   if(!this.config.treasury)probeFail("Falta verificar la cuenta oficial del protocolo antes de depositar.","ESCROW_PROBE_TREASURY_REQUIRED");
   const [payer,operator,treasury,receiver]=await Promise.all([this.io.account(run.payer),this.io.account(run.operator),this.io.account(this.config.treasury),this.io.account(run.collection?.receiver??run.operator)]);
   if(!trustline(payer)||!trustline(operator)||!trustline(treasury)||!trustline(receiver)||Number(trustline(payer)!.balance)<(action==="fund"?Number(unitsToAmount(escrowTerms(run).amount,7)):0))probeFail("Revisa las trustlines y el saldo Circle USDC de las cuentas de la prueba.");
   validateProbeEscrow(await this.io.escrow(run),run,action==="fund");
   const balance=await this.io.balance(run);if(balance!==(action==="fund"?0n:escrowTerms(run).amount))probeFail("El saldo del escrow no coincide con este paso. No envíes otro depósito.");
   run={...run,treasury:this.config.treasury,temporaryTreasury:!!this.config.temporaryTreasury};
  }
  run=await this.repo.save({...run,steps:[...run.steps,{action,state:"preparing"}]});
  try{
   if(action==="trustline"&&trustline(await this.io.account(run.operator))){run.steps[run.steps.length-1]={action,state:"confirmed"};return this.view(await this.repo.save(run));}
   const unsignedXdr=await this.io.prepare(action,run),auth=action==="trustline"?[]:await this.io.auth(unsignedXdr),tx=validateProbeEnvelope(unsignedXdr,action,run,this.config,auth);
   const deadline=expires(unsignedXdr);if(deadline<=Date.now()+15000||deadline>Date.now()+900000)probeFail("El tiempo de la transacción preparada no es válido.");
   run.steps[run.steps.length-1]={action,state:"prepared",unsignedXdr,hash:tx.hash().toString("hex"),auth};
   return this.view(await this.repo.save(run));
  }catch(error){run.steps[run.steps.length-1]={action,state:"failed",error:error instanceof Error?error.message:"No se pudo preparar el paso."};await this.repo.save(run);throw error;}
 }
 async sign(address:string,signedXdr:string){
  const run=await this.run(address),action=probeAction(run),step=run.steps.find(s=>s.action===action);
  if(!action||!step?.unsignedXdr||!["prepared","signed"].includes(step.state)||signedXdr.length>14000)probeFail("Consulta el paso preparado antes de firmar.");
  if(action!=="trustline")await this.verifyCode(run);
  validateProbeEnvelope(step.unsignedXdr,action,run,this.config,step.auth);
  if(expires(step.unsignedXdr)<=Date.now()+3000)probeFail("El paso venció. No se enviará una nueva transacción automáticamente.");
  verifyProbeSignature(signedXdr,step.unsignedXdr,await this.io.account(probeSigner(action,run)));
  if(step.signedXdr){if(step.signedXdr!==signedXdr)probeFail("Ya existe una firma guardada para este paso.");return this.view(run);}
  step.signedXdr=signedXdr;step.state="signed";return this.view(await this.repo.save(run));
 }
 async submit(address:string,intent:ProbeIntent){
  let run=await this.run(address);const action=probeAction(run),step=run.steps.find(s=>s.action===action);
  if(!action||!step?.signedXdr||!["signed","submitted"].includes(step.state))probeFail("Primero firma y guarda la transacción revisada.");
  if(!intent||intent.runId!==run.id||intent.action!==action||intent.hash!==step.hash)probeFail("El paso cambió desde que lo revisaste. Actualiza la prueba antes de enviar.","ESCROW_PROBE_STALE_ACTION");
  if(action!=="trustline")await this.verifyCode(run);
  if(expires(step.signedXdr)<=Date.now())probeFail("La transacción venció. Consulta su resultado; no prepares otro depósito.");
  if(step.state!=="submitted"){step.state="submitted";run=await this.repo.save(run);}
  if(action!=="fund"&&(!this.config.operatorSponsored||agentDeploy(action,run)||run.settlementSigner&&isSettlementAction(action))){
   // Persist before any broadcast. An unknown response is reconciled, never re-prepared.
   const result=await this.io.submit(step.signedXdr,action==="trustline");
   if(result.status==="ERROR")probeFail("Stellar rechazó el envío. Conserva su hash y consulta el resultado.","ESCROW_PROBE_CHAIN_REJECTED");
  }
  return this.view(run);
 }
 async reconcile(address:string,relayHash?:string){
  let run=await this.run(address);const action=probeAction(run);let step=run.steps.find(s=>s.action===action);
  if(!action||!step?.hash||!step.signedXdr)return this.view(run);
  if(relayHash&&!/^[a-f\d]{64}$/.test(relayHash))probeFail("El hash del relayer no es válido.");
  if(relayHash&&relayHash!==step.candidateHash){step.candidateHash=relayHash;run=await this.repo.save(run);step=run.steps.find(s=>s.action===action)!;}
  let result=await this.io.transaction(step.hash!);
  if(result.status==="NOT_FOUND"){
   const candidate=step.relayHash??step.candidateHash??await this.io.history(probeSigner(action,run),step.hash!);
   if(candidate){result=await this.io.transaction(candidate);if(result.status==="NOT_FOUND")return this.view(run);}
  }
  if(!["SUCCESS","FAILED"].includes(result.status))return this.view(run);
  const encoded=typeof result.envelopeXdr==="string"?result.envelopeXdr:result.envelopeXdr?.toXDR("base64");
  if(!encoded)probeFail("La red no devolvió el sobre canónico de la transacción.");
  const canonical=parsed(encoded),inner=canonical instanceof FeeBumpTransaction?canonical.innerTransaction:canonical;
  if(inner.hash().toString("hex")!==step.hash)probeFail("El hash recibido no corresponde a la transacción firmada.");
  step.relayHash=canonical.hash().toString("hex");step.ledger=result.ledger;
  if(result.status==="FAILED"){step.state="failed";step.error="La transacción falló en Testnet. No se repetirá automáticamente.";return this.view(await this.repo.save(run));}
  if(action==="deploy"){
   const value=scValToNative(result.returnValue),id=typeof value==="string"?value:Array.isArray(value)?value[0]:null;
   if(typeof id!=="string"||!id.startsWith("C"))probeFail("Conserva el hash: falta recuperar el contrato creado.");run.contractId=id;await this.verifyCode(run);validateProbeEscrow(await this.io.escrow(run),run,true);
  }else if(action==="fund"){
   validateProbeEscrow(await this.io.escrow(run),run,true);if(await this.io.balance(run)!==escrowTerms(run).amount)probeFail("La transacción existe, pero el depósito necesita revisión.");
  }else if(action==="complete"||action==="approve"){
   const escrow=await this.io.escrow(run);validateProbeEscrow(escrow,run);
   if(action==="complete"&&escrow.milestones[0].status!=="completed"||action==="approve"&&escrow.milestones[0].approved!==true)probeFail("La condición aún no está confirmada en el contrato.");
  }else if(action==="release"){
   const escrow=await this.io.escrow(run);if(escrow.flags?.released!==true||await this.io.balance(run)!==0n)probeFail("La liberación aún necesita revisión.");
   verifyProbeRelease(result.events?.contractEventsXdr?.flat()??[],run,this.config);
  }else if(!trustline(await this.io.account(run.operator)))probeFail("La trustline aún no está activa.");
  step.state="confirmed";return this.view(await this.repo.save(run));
 }
}
