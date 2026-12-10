import { Account, Address, FeeBumpTransaction, Networks, Operation, Transaction, TransactionBuilder, rpc, scValToNative } from "@stellar/stellar-sdk";
import { EscrowProbeRepository } from "./escrow-probe-repository";
import { readBytes } from "../ramp/body";
import { PROBE_ASSET, PROBE_ISSUER, PROBE_SAC, probeAction, probeFail, probeRoles, probeSigner, validateProbeEnvelope, validateProbeEscrow, verifyProbeSignature, type ProbeAccount, type ProbeAction, type ProbeConfig, type ProbeRun } from "./escrow-probe";

const API="https://dev.api.trustlesswork.com",HORIZON="https://horizon-testnet.stellar.org",RPC="https://soroban-testnet.stellar.org";
type ProbeIO={account:(address:string)=>Promise<ProbeAccount>;prepare:(action:ProbeAction,run:ProbeRun)=>Promise<string>;transaction:(hash:string)=>Promise<any>;submit:(xdr:string,classic:boolean)=>Promise<any>;escrow:(run:ProbeRun)=>Promise<any>;balance:(run:ProbeRun)=>Promise<bigint>;history:(source:string,hash:string)=>Promise<string|null>};
function parsed(xdr:string){return TransactionBuilder.fromXDR(xdr,Networks.TESTNET);}
function expires(xdr:string){const tx=parsed(xdr);return tx instanceof Transaction?Number(tx.timeBounds?.maxTime??0)*1000:0;}
function trustline(account:ProbeAccount){return account.balances?.find(b=>b.asset_code==="USDC"&&b.asset_issuer===PROBE_ISSUER&&b.is_authorized===true);}
async function json(url:string,options:RequestInit={}){
 const response=await fetch(url,{...options,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(25000)});
 if(!response.ok)probeFail(`El servicio de Testnet rechazó la solicitud (HTTP ${response.status}). Consulta el mismo paso antes de reintentar.`,"ESCROW_PROBE_PROVIDER_ERROR",502);
 return JSON.parse(new TextDecoder().decode(await readBytes(response,524288)));
}
function liveIO(config:ProbeConfig):ProbeIO{
 const server=new rpc.Server(RPC);
 const request=(path:string,body:unknown)=>json(API+path,{method:"POST",headers:{"x-api-key":config.apiKey,"Content-Type":"application/json"},body:JSON.stringify(body)});
 const simulate=async(run:ProbeRun,contract:string,method:string,args:any[])=>{
  const account=await server.getAccount(run.operator);
  const tx=new TransactionBuilder(account,{fee:"10000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.invokeContractFunction({contract,function:method,args})).setTimeout(300).build();
  const result=await server.simulateTransaction(tx);if(!rpc.Api.isSimulationSuccess(result)||!result.result)probeFail("No pudimos leer el estado del contrato en Testnet.","ESCROW_PROBE_CHAIN_READ",502);return scValToNative(result.result.retval);
 };
 return {
  account:address=>json(HORIZON+"/accounts/"+address),
  prepare:async(action,run)=>{
   if(action==="trustline"){
    const account=await server.getAccount(run.operator);return new TransactionBuilder(account,{fee:"1000",networkPassphrase:Networks.TESTNET}).addOperation(Operation.changeTrust({asset:PROBE_ASSET,limit:"100"})).setTimeout(300).build().toXDR();
   }
   const roles=probeRoles(run),endpoint:Record<string,string>={deploy:"/deployer/single-release",fund:"/escrow/single-release/fund-escrow",complete:"/escrow/single-release/change-milestone-status",approve:"/escrow/single-release/approve-milestone",release:"/escrow/single-release/release-funds"};
   const body:Record<string,unknown>=action==="deploy"?{signer:run.operator,engagementId:`copby-wallet-test-${run.id}`,title:"COP By real wallet test",description:"Testnet only. No bank payment.",roles:{approver:roles.approver,serviceProvider:roles.service_provider,releaseSigner:roles.release_signer,receiver:roles.receiver,platform:roles.platform,disputeResolver:roles.dispute_resolver},amount:1,platformFee:0,milestones:[{description:"Wallet signing qualification; no CoDi payment"}],trustline:{address:PROBE_ISSUER,symbol:"USDC"}}:
    action==="fund"?{contractId:run.contractId,signer:run.payer,amount:1}:action==="complete"?{contractId:run.contractId,milestoneIndex:"0",newStatus:"completed",newEvidence:"Testnet wallet test only; no bank receipt",serviceProvider:run.operator}:action==="approve"?{contractId:run.contractId,milestoneIndex:"0",approver:run.operator}:{contractId:run.contractId,releaseSigner:run.operator};
   const result=await request(endpoint[action],body);if(typeof result.unsignedTransaction!=="string"||result.unsignedTransaction.length>131072)probeFail("El proveedor no devolvió una transacción válida.");return result.unsignedTransaction;
  },
  transaction:hash=>server.getTransaction(hash),
  submit:async(xdr,classic)=>classic?json(HORIZON+"/transactions",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({tx:xdr}).toString()}):server.sendTransaction(parsed(xdr)),
  escrow:run=>simulate(run,run.contractId!,"get_escrow",[]),
  balance:async run=>BigInt(await simulate(run,PROBE_SAC,"balance",[Address.fromString(run.contractId!).toScVal()])),
  history:async(source,hash)=>{
   const result=await json(HORIZON+`/accounts/${source}/transactions?order=desc&limit=30`);
   for(const row of result._embedded?.records??[]){const tx=parsed(row.envelope_xdr);const inner=tx instanceof FeeBumpTransaction?tx.innerTransaction:tx;if(inner.hash().toString("hex")===hash)return tx.hash().toString("hex");}return null;
  },
 };
}
export class EscrowProbeService {
 private readonly io:ProbeIO;
 constructor(private readonly repo:EscrowProbeRepository,private readonly config:ProbeConfig,io?:ProbeIO){this.io=io??liveIO(config);}
 private async run(address:string){
  if(address!==this.config.payer)probeFail("Entra con la cuenta Cavos autorizada para esta prueba.","ESCROW_PROBE_WRONG_PAYER",403);
  const run=await this.repo.open(this.config);
  if(run.operator!==this.config.operator||run.wasmHash!==this.config.wasmHash||run.treasury&&run.treasury!==this.config.treasury)probeFail("La configuración cambió. Conserva la prueba original y revisa sus transacciones.");return run;
 }
 private view(run:ProbeRun){return {run,action:probeAction(run),issuer:PROBE_ISSUER,assetContract:PROBE_SAC,network:"testnet",amount:"1.0000000",protocolTreasury:this.config.treasury,blockers:[...(!this.config.wasmHash?["Falta fijar el código del contrato de Testnet."]:[]),...(!this.config.treasury?["Falta confirmar la cuenta oficial de comisión de Trustless Work. El depósito permanece bloqueado."]:[])],collectionFundingEnabled:false};}
 async status(address:string){return this.view(await this.run(address));}
 async prerequisites(address:string){const run=await this.run(address);const [payer,operator]=await Promise.all([this.io.account(run.payer),this.io.account(run.operator)]);return {...this.view(run),accounts:{payer:{address:payer.id,usdc:trustline(payer)?.balance??null,xlm:payer.balances?.find(b=>b.asset_type==="native")?.balance??null},operator:{address:operator.id,usdc:trustline(operator)?.balance??null,xlm:operator.balances?.find(b=>b.asset_type==="native")?.balance??null}}};}
 async prepare(address:string){
  let run=await this.run(address);const action=probeAction(run);if(!action)return this.view(run);
  const old=run.steps.find(s=>s.action===action);if(old)return this.view(run);
  if(action!=="trustline"&&!this.config.wasmHash)probeFail("Falta fijar el código de Testnet antes de crear el escrow.");
  if(action==="fund"||action==="release"){
   if(!this.config.treasury)probeFail("Falta verificar la cuenta oficial del protocolo antes de depositar.","ESCROW_PROBE_TREASURY_REQUIRED");
   const [payer,operator,treasury]=await Promise.all([this.io.account(run.payer),this.io.account(run.operator),this.io.account(this.config.treasury)]);
   if(!trustline(payer)||!trustline(operator)||!trustline(treasury)||Number(trustline(payer)!.balance)<(action==="fund"?1:0))probeFail("Revisa las trustlines y el saldo Circle USDC de las cuentas de la prueba.");
   validateProbeEscrow(await this.io.escrow(run),run,action==="fund");
   const balance=await this.io.balance(run);if(balance!==(action==="fund"?0n:10_000_000n))probeFail("El saldo del escrow no coincide con este paso. No envíes otro depósito.");
   run={...run,treasury:this.config.treasury};
  }
  run=await this.repo.save({...run,steps:[...run.steps,{action,state:"preparing"}]});
  try{
   if(action==="trustline"&&trustline(await this.io.account(run.operator))){run.steps[run.steps.length-1]={action,state:"confirmed"};return this.view(await this.repo.save(run));}
   const unsignedXdr=await this.io.prepare(action,run),tx=validateProbeEnvelope(unsignedXdr,action,run,this.config);
   const deadline=expires(unsignedXdr);if(deadline<=Date.now()+15000||deadline>Date.now()+900000)probeFail("El tiempo de la transacción preparada no es válido.");
   run.steps[run.steps.length-1]={action,state:"prepared",unsignedXdr,hash:tx.hash().toString("hex")};
   return this.view(await this.repo.save(run));
  }catch(error){run.steps[run.steps.length-1]={action,state:"failed",error:error instanceof Error?error.message:"No se pudo preparar el paso."};await this.repo.save(run);throw error;}
 }
 async sign(address:string,signedXdr:string){
  const run=await this.run(address),action=probeAction(run),step=run.steps.find(s=>s.action===action);
  if(!action||!step?.unsignedXdr||!["prepared","signed"].includes(step.state)||signedXdr.length>131072)probeFail("Consulta el paso preparado antes de firmar.");
  validateProbeEnvelope(step.unsignedXdr,action,run,this.config);
  if(expires(step.unsignedXdr)<=Date.now()+3000)probeFail("El paso venció. No se enviará una nueva transacción automáticamente.");
  verifyProbeSignature(signedXdr,step.unsignedXdr,await this.io.account(probeSigner(action,run)));
  if(step.signedXdr){if(step.signedXdr!==signedXdr)probeFail("Ya existe una firma guardada para este paso.");return this.view(run);}
  step.signedXdr=signedXdr;step.state="signed";return this.view(await this.repo.save(run));
 }
 async submit(address:string){
  let run=await this.run(address);const action=probeAction(run),step=run.steps.find(s=>s.action===action);
  if(!action||!step?.signedXdr||!["signed","submitted"].includes(step.state))probeFail("Primero firma y guarda la transacción revisada.");
  if(expires(step.signedXdr)<=Date.now())probeFail("La transacción venció. Consulta su resultado; no prepares otro depósito.");
  if(step.state!=="submitted"){step.state="submitted";run=await this.repo.save(run);}
  if(action!=="fund"){
   // Persist before any broadcast. An unknown response is reconciled, never re-prepared.
   const result=await this.io.submit(step.signedXdr,action==="trustline");
   if(result.status==="ERROR")probeFail("Stellar rechazó el envío. Conserva su hash y consulta el resultado.","ESCROW_PROBE_CHAIN_REJECTED");
  }
  return this.view(run);
 }
 async reconcile(address:string,relayHash?:string){
  const run=await this.run(address),action=probeAction(run),step=run.steps.find(s=>s.action===action);
  if(!action||!step?.hash||!step.signedXdr)return this.view(run);
  if(relayHash&&!/^[a-f\d]{64}$/.test(relayHash))probeFail("El hash del relayer no es válido.");
  let result=await this.io.transaction(step.hash);
  if(result.status==="NOT_FOUND"){
   const candidate=relayHash??step.relayHash??await this.io.history(probeSigner(action,run),step.hash);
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
   if(typeof id!=="string"||!id.startsWith("C"))probeFail("Conserva el hash: falta recuperar el contrato creado.");run.contractId=id;validateProbeEscrow(await this.io.escrow(run),run,true);
  }else if(action==="fund"){
   validateProbeEscrow(await this.io.escrow(run),run,true);if(await this.io.balance(run)!==10_000_000n)probeFail("La transacción existe, pero el depósito necesita revisión.");
  }else if(action==="complete"||action==="approve"){
   const escrow=await this.io.escrow(run);validateProbeEscrow(escrow,run);
   if(action==="complete"&&escrow.milestones[0].status!=="completed"||action==="approve"&&escrow.milestones[0].approved!==true)probeFail("La condición aún no está confirmada en el contrato.");
  }else if(action==="release"){
   const escrow=await this.io.escrow(run);if(escrow.flags?.released!==true||await this.io.balance(run)!==0n)probeFail("La liberación aún necesita revisión.");
  }else if(!trustline(await this.io.account(run.operator)))probeFail("La trustline aún no está activa.");
  step.state="confirmed";return this.view(await this.repo.save(run));
 }
}
