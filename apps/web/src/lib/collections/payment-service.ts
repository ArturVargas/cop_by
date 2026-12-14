import {Keypair,Networks,StrKey,Transaction,TransactionBuilder} from "@stellar/stellar-sdk";
import {randomUUID} from "node:crypto";
import {amountToUnits,unitsToAmount} from "../ramp/domain";
import {RampError} from "../ramp/errors";
import {grossCollection} from "./escrow-terms";
import {isSettlementAction,probeConfig,probeAction,PROBE_ISSUER,testnetEscrowConfig,type ProbeConfig,type ProbeIntent,type ProbeRun} from "./escrow-probe";
import {EscrowProbeService,liveIO,type ProbeIO} from "./escrow-probe-service";
import {CollectionPaymentRepository,newPayment,paymentState} from "./payment-repository";
import {parseMarketReference,previewCollection,type MarketReference} from "./pricing";
import type {CollectionPayment,CollectionPaymentView} from "./payment-types";
import type {CollectionIdentity} from "./types";
import type {D1CollectionRepository} from "./repository";
import type {CollectionQrService} from "./qr";
import {BANK_EVIDENCE_MAX_BYTES,type BankEvidence} from "./bank-evidence";
export type PaymentConfig=ProbeConfig&{autoMxn?:boolean;operatorAccount:string;operatorSigning?:"cavos"|"freighter";settlementKey?:Keypair;wasmHash:string;factoryWasmHash:string;temporaryTreasury:true;treasury:string};
function fail(message:string,code="COLLECTION_PAYMENT_INVALID",status=409):never{throw new RampError(code,message,status);}
export function collectionPaymentConfig(env:Record<string,string|undefined>,origin:string):PaymentConfig{
 const hosted=origin==="https://codi.copby.money"&&env.RAMP_WEB_ORIGIN===origin&&env.COLLECTIONS_ENABLED==="true";
 const config=hosted?testnetEscrowConfig(env):probeConfig(env,origin);
 if(env.COLLECTION_PAYMENTS_TESTNET_ENABLED!=="true"||!config.temporaryTreasury||!config.treasury||!config.wasmHash||!config.factoryWasmHash)fail("El pago con QR todavía no está habilitado en esta prueba.","COLLECTION_PAYMENTS_DISABLED",503);
 const operator=env.COLLECTION_OPERATOR_CAVOS_WALLET;
 if(operator&&(!StrKey.isValidEd25519PublicKey(operator)||operator===config.payer||operator===config.treasury))fail("Configura una cuenta Cavos independiente para el operador.","INVALID_OPERATOR_ACCOUNT",503);
 const seed=env.COLLECTION_SETTLEMENT_AGENT_TESTNET_SECRET;
 if(seed&&!StrKey.isValidEd25519SecretSeed(seed))fail("Configura una firma válida para el agente de Testnet.","INVALID_SETTLEMENT_AGENT",503);
 const settlementKey=seed?Keypair.fromSecret(seed):undefined;
 if(settlementKey&&[config.operator,config.payer,config.treasury,operator].includes(settlementKey.publicKey()))fail("Usa una cuenta independiente para la firma del agente.","INVALID_SETTLEMENT_AGENT",503);
 const autoMxn=env.COLLECTION_AUTO_MXN_TESTNET_ENABLED==="true";
 if(autoMxn&&(!settlementKey||!operator))fail("Configura el operador y el agente de Testnet antes de habilitar la demo.","INVALID_SETTLEMENT_AGENT",503);
 return {...config,autoMxn,operator:operator??config.operator,operatorAccount:operator??config.payer,operatorSigning:operator?"cavos":"freighter",settlementKey} as PaymentConfig;
}
let cachedReference:MarketReference|null=null;
const settlementQueues=new Map<string,Promise<void>>();
const queuedSettlements=new Set<string>();
export async function collectionMarketReference(key?:string){
 if(cachedReference&&cachedReference.expiresAt>Date.now()+15000)return {...cachedReference};
 const response=await fetch("https://api.coingecko.com/api/v3/simple/price?ids=usd-coin&vs_currencies=mxn&include_last_updated_at=true&precision=8",{headers:key?{"x-cg-demo-api-key":key}:{},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!response.ok)fail("No pudimos consultar la tasa. Reintenta antes de publicar la cotización.","RATE_UNAVAILABLE",503);
 try{cachedReference=parseMarketReference(await response.json(),Date.now());return {...cachedReference};}catch{fail("La tasa no está actualizada. Reintenta más tarde.","RATE_UNAVAILABLE",503);}
}
export class CollectionPayments{
 private readonly io?:ProbeIO;
 constructor(readonly repository:CollectionPaymentRepository,private readonly orders:D1CollectionRepository,private readonly qr:CollectionQrService,readonly config:PaymentConfig,private readonly rate:()=>Promise<MarketReference>,private readonly now=Date.now,io?:ProbeIO){this.io=io;}
 private operatorAccount(p:CollectionPayment){return p.operatorAccount??p.quote?.operator??this.config.payer;}
 isOperator(address:string,p?:CollectionPayment){return address===(p?this.operatorAccount(p):this.config.operatorAccount);}
 private paymentConfig(p:CollectionPayment):ProbeConfig{return {...this.config,payer:p.payer,operator:p.operator,treasury:p.treasury,temporaryTreasury:p.temporaryTreasury,wasmHash:p.run.wasmHash!,factoryWasmHash:p.run.factoryWasmHash!,operatorSponsored:p.operatorSigning==="cavos"};}
 private async get(address:string,id:string){
  const p=await this.repository.read(id);
  if(!p||!this.isOperator(address,p)&&p.payer!==address&&p.order.owner!==`wallet_testnet_${address}`)fail("No encontramos este pago.","PAYMENT_NOT_FOUND",404);
  if(p.run.operator!==p.operator||p.run.payer!==p.payer||p.run.treasury!==p.treasury||!p.temporaryTreasury||!p.run.wasmHash||!p.run.factoryWasmHash)fail("La configuración guardada del pago es inconsistente. Conserva su referencia.");
  return p;
 }
 private version(p:CollectionPayment,version:number){if(!Number.isSafeInteger(version)||p.version!==version)fail("El pago cambió. Actualízalo antes de continuar.","PAYMENT_CONFLICT");}
 private operator(address:string,p:CollectionPayment){if(!this.isOperator(address,p))fail("Esta acción corresponde al operador.","OPERATOR_REQUIRED",403);}
 private async bank(p:CollectionPayment){
  if(p.order.mode!=="MXN")return;
  const merchant=await this.orders.merchant(p.order.owner);if(!merchant)fail("No encontramos el comercio.");
  const bank=await this.qr.refreshBank({address:merchant.address,network:"testnet"});
  if(p.order.destination.kind!=="codi"||bank.id!==p.order.destination.bankAccountId||bank.codiStatus!=="ACTIVE"||bank.state!=="registered")fail("Actualiza la cuenta CoDi del comercio antes de pagar.","BANK_ACCOUNT_NOT_READY");
 }
 async request(identity:CollectionIdentity,payload:string){
  const order=await this.qr.resolve(identity,payload),existing=await this.repository.byOrder(order.id);
  if(existing){if(existing.payer!==identity.address)fail("Otra persona ya está pagando este cobro.","COLLECTION_ALREADY_RESERVED");return this.view(identity.address,existing);}
  if(this.config.operatorSigning==="cavos"&&identity.address===this.config.operatorAccount)fail("Usa la cuenta del pagador; el operador debe ser otra persona.","DISTINCT_PAYER_REQUIRED",403);
  const p=newPayment(order,identity.address,this.config.operator,this.config.treasury,this.config.wasmHash,this.config.factoryWasmHash);
  p.operatorAccount=this.config.operatorAccount;p.operatorSigning=this.config.operatorSigning??"freighter";
  if(order.mode==="MXN"&&this.config.settlementKey){
   const signer=this.config.settlementKey.publicKey();
   if(identity.address===signer)fail("Usa la cuenta del pagador para solicitar este cobro.","DISTINCT_PAYER_REQUIRED",403);
   p.run.settlementSigner=signer;
  }
  if(order.mode==="MXN"&&this.config.autoMxn){
   if(order.mxnCents!=="100")fail("Genera un nuevo cobro CoDi de $1 MXN.","DEMO_AMOUNT_REQUIRED");
   p.autoMxn=true;
   // Reserve only once we have a valid quote. A rate outage must not lock the order.
   p.quote=await this.buildQuote(p,200);
  }
  const created=await this.repository.insert(p,order);
  if(!created){const concurrent=await this.repository.byOrder(order.id);if(concurrent?.payer===identity.address)return this.view(identity.address,concurrent);fail("Este cobro ya está reservado.","COLLECTION_ALREADY_RESERVED");}
  return this.view(identity.address,created);
 }
 async list(address:string){
  const own:CollectionPayment[]=[];let cursor:{at:number;id:string}|undefined;
  do{
   const page=await this.repository.page(cursor);
   own.push(...page.items.filter(p=>this.isOperator(address,p)||p.payer===address||p.order.owner===`wallet_testnet_${address}`));
   if(page.items.length<100)break;cursor=page.cursor;
  }while(own.length<100&&cursor);
  return Promise.all(own.slice(0,100).map(p=>this.view(address,p)));
 }
 async status(address:string,id:string){return this.view(address,await this.get(address,id));}
 async quote(address:string,id:string,version:number,operatorFeeBps:number){
  const p=await this.get(address,id);
  if(p.autoMxn){
   if(address!==p.payer||operatorFeeBps!==200||!this.config.autoMxn)fail("La comisión de la demo es fija al 2 %.","DEMO_QUOTE_LOCKED",403);
   if(p.quote&&p.quote.expiresAt>this.now())return this.view(address,p);
  }else this.operator(address,p);
  this.version(p,version);
  const quote=await this.buildQuote(p,operatorFeeBps);
  return this.view(address,await this.repository.save({...p,quote},p.version));
 }
 private async buildQuote(p:CollectionPayment,operatorFeeBps:number){
  if(p.acceptedAt!==null||p.run.steps.length||p.order.expiresAt<=this.now())fail("La cotización ya fue aceptada o el cobro venció.");
  if(!Number.isInteger(operatorFeeBps)||(p.order.mode==="MXN"?(operatorFeeBps<200||operatorFeeBps>600):operatorFeeBps!==0))fail("La comisión del operador debe estar entre 2 % y 6 %. Para recepción USDC debe ser cero.","INVALID_OPERATOR_FEE",400);
  await this.bank(p);
  const rate=await this.rate(),preview=previewCollection({mxnAmount:unitsToAmount(BigInt(p.order.mxnCents),2),rate,feesUsdc:[]},this.now());
  const principal=amountToUnits(preview.merchantUsdc,7),bankFee=principal*BigInt(operatorFeeBps)/10000n,charge=grossCollection(principal+bankFee);
  const quote={id:randomUUID(),rate,operatorFeeBps,principalUnits:String(principal),bankFeeUnits:String(bankFee),netUnits:String(charge.net),protocolFeeUnits:String(charge.fee),grossUnits:String(charge.gross),expiresAt:Math.min(rate.expiresAt,p.order.expiresAt),operator:this.operatorAccount(p),publishedAt:this.now()};
  return quote;
 }
 async accept(address:string,id:string,version:number,quoteId:string){
  const p=await this.get(address,id);this.version(p,version);
  if(address!==p.payer)fail("Solo el pagador puede aceptar el total.","PAYER_REQUIRED",403);
  if(p.acceptedAt!==null)return this.view(address,p);
  if(p.autoMxn&&(!this.config.autoMxn||p.order.mode!=="MXN"||p.order.mxnCents!=="100"||p.quote?.operatorFeeBps!==200||!this.agentKey(p)))fail("La cotización de la demo ya no está disponible.");
  if(p.order.mode==="MXN"&&(!Number.isInteger(p.quote?.operatorFeeBps)||p.quote!.operatorFeeBps!<200||p.quote!.operatorFeeBps!>600))fail("Pide al operador una cotización nueva con comisión entre 2 % y 6 %.","OPERATOR_REQUOTE_REQUIRED");
  if(!p.quote||p.quote.id!==quoteId||p.quote.expiresAt<=this.now()||p.order.expiresAt<=this.now()+30000)fail("La cotización venció. Pide al operador que la actualice.","QUOTE_EXPIRED");
  await this.bank(p);
  const receiver=p.order.mode==="MXN"?p.operator:p.order.destination.kind==="stellar"?p.order.destination.address:fail("Destino del cobro inválido.");
  const io=this.io??liveIO(this.paymentConfig(p));
  if(p.run.settlementSigner){
   if(!this.agentKey(p))fail("La firma del agente del cobro no está disponible.","SETTLEMENT_AGENT_UNAVAILABLE",503);
   const agent=await io.account(p.run.settlementSigner).catch(()=>null);
   if(!agent?.balances?.some(b=>b.asset_type==="native"&&Number(b.balance)>0))fail("La cuenta del agente debe tener XLM en Testnet antes de aceptar este cobro.","SETTLEMENT_AGENT_UNAVAILABLE",503);
  }
  const accounts=await Promise.all([...new Set([p.payer,p.operator,p.treasury,receiver])].map(a=>io.account(a)));
  if(accounts.some(a=>!a.balances?.some(b=>b.asset_code==="USDC"&&b.asset_issuer===PROBE_ISSUER&&b.is_authorized)))fail("Las cuentas deben estar habilitadas para recibir USDC de Circle en Testnet.","USDC_TRUSTLINE_REQUIRED");
  const collection={...(p.autoMxn?{autoDeploy:true}:{}),orderId:p.order.id,mode:p.order.mode,receiver,netUnits:p.quote.netUnits,grossUnits:p.quote.grossUnits,feeUnits:p.quote.protocolFeeUnits,fundingDeadline:p.order.expiresAt};
  const acceptedAt=this.now();
  if(p.quote.expiresAt<=acceptedAt||p.order.expiresAt<=acceptedAt+30000)fail("La cotización venció durante la verificación. Pide una nueva cotización.","QUOTE_EXPIRED");
  return this.view(address,await this.repository.save({...p,acceptedAt,run:{...p.run,collection,steps:[{action:"trustline",state:"confirmed"}]}},p.version));
 }
 private awaitingMxn(p: CollectionPayment) {
  if(p.order.mode!=="MXN"||!p.run.steps.some(s=>s.action==="fund"&&s.state==="confirmed")||p.manualConfirmation||probeAction(p.run)!=="complete") {
   fail("Esta acción solo está disponible después del depósito confirmado y antes de registrar la recepción en pesos.","MXN_SETTLEMENT_NOT_READY");
  }
 }
 private async operatorBankQr(p:CollectionPayment){
  if(p.renewedBankQr)return p.renewedBankQr;
  // Older checkout QRs may already exist in Pey. Honor them until expiry.
  const legacy=await this.orders.qr(p.order.id);
  if(legacy?.providerId)return {providerId:legacy.providerId,payload:legacy.payload??undefined,expiresAt:p.order.expiresAt,retryAt:p.order.expiresAt+15_000};
 }
 async renewBankQr(address: string, id: string, version: number, previousUnpaid=false) {
  const p=await this.get(address,id);this.operator(address,p);this.version(p,version);this.awaitingMxn(p);
  if(p.peyReceipt)fail("Pey ya registró el abono de este cobro. Revisa la recepción antes de continuar.","BANK_QR_PAYMENT_RECORDED");
  const previous=await this.operatorBankQr(p);
  if(previous&&previous.retryAt>this.now()){
   fail("El QR anterior todavía puede recibir pagos. Comprueba el estado en tu banco.","BANK_QR_STILL_ACTIVE");
  }
  if(previous&&!previousUnpaid)fail("Comprueba en tu banco que el QR anterior no se pagó.","BANK_QR_UNPAID_REQUIRED",400);
  if(previous?.providerId)await this.qr.assertBankQrUnpaid(previous.providerId);
  // Reserve before calling Pey. If the response is lost, wait out the possible QR lifetime.
  const retryAt=this.now()+16*60_000;
  await this.repository.save({...p,renewedBankQr:{...previous,retryAt}},p.version);
  const result=await this.qr.createFundedQr(p.order);
  const receivedAt=this.now();
  for(let attempt=0;attempt<3;attempt++){
   const current=await this.get(address,id);
   if(current.renewedBankQr?.retryAt!==retryAt)break;
   const bankQrIds=[...new Set([...(current.bankQrIds??[]),...(previous?.providerId?[previous.providerId]:[]),result.id])];
   try{
    const renewed=await this.repository.save({...current,bankQrIds,renewedBankQr:{payload:result.qrString,providerId:result.id,expiresAt:receivedAt+15*60_000,retryAt:receivedAt+15*60_000}},current.version);
    return this.view(address,renewed);
   }catch(error){if(!(error instanceof RampError)||error.code!=="PAYMENT_CONFLICT")throw error;}
  }
  fail("El QR se solicitó mientras cambiaba el pago. Consulta el mismo cobro.","PAYMENT_CONFLICT");
 }
 async confirmMxn(address:string,id:string,version:number,reference:string,data?:string){
  const p=await this.get(address,id);this.operator(address,p);this.version(p,version);this.awaitingMxn(p);
  if(typeof reference!=="string"||reference.trim().length<4||reference.length>120||/[\u0000-\u001f]/.test(reference))fail("Escribe una referencia o nota del pago de 4 a 120 caracteres.");
  if(!data)fail("Adjunta el comprobante de tu banco.","MXN_RECEIPT_REQUIRED",400);
  if(data.length>4*Math.ceil(BANK_EVIDENCE_MAX_BYTES/3))fail("El comprobante supera 512 KB.","MXN_RECEIPT_INVALID",413);
  const bytes=Buffer.from(data,"base64");
  const header=bytes.subarray(0,8).toString("hex");
  let kind: BankEvidence["kind"];
  if(header==="89504e470d0a1a0a")kind="png";
  else if(header.startsWith("ffd8ff"))kind="jpg";
  else if(header.startsWith("255044462d"))kind="pdf";
  else fail("Usa un comprobante en PNG, JPG o PDF.","MXN_RECEIPT_INVALID",400);
  if(bytes.length<24||bytes.length>BANK_EVIDENCE_MAX_BYTES||bytes.toString("base64")!==data)fail("No pudimos leer el comprobante. Usa PNG, JPG o PDF de hasta 512 KB.","MXN_RECEIPT_INVALID",400);
  if(!(await this.operatorBankQr(p))?.providerId)fail("Genera primero el QR CoDi para este cobro.","BANK_QR_REQUIRED");
  return this.view(address,await this.repository.save({...p,manualConfirmation:{actor:address,at:this.now(),reference:reference.trim(),evidence:{kind,data}},},p.version));
 }
 async bankEvidence(address: string, id: string) {
  const p=await this.get(address,id);this.operator(address,p);
  const evidence=p.manualConfirmation?.evidence;
  if(!evidence)fail("Este pago no tiene un comprobante bancario adjunto.","MXN_RECEIPT_NOT_FOUND",404);
  return evidence;
 }
 private engine(p:CollectionPayment){
  // A bank notice can advance the payment version while the same escrow state is in flight.
  const escrowSnapshot=(run:ProbeRun)=>JSON.stringify({...run,version:0});
  let before="";
  const repo={
   open:async()=>{
    const current=(await this.repository.read(p.id))!;
    before=escrowSnapshot(current.run);
    return current.run;
   },
   save:async(run:ProbeRun)=>{
    for(let attempt=0;attempt<3;attempt++){
     const current=(await this.repository.read(p.id))!;
     if(escrowSnapshot(current.run)!==before)break;
     try{
      const saved=await this.repository.save({...current,run},current.version);
      before=escrowSnapshot(saved.run);
      return saved.run;
     }catch(error){if(!(error instanceof RampError)||error.code!=="PAYMENT_CONFLICT")throw error;}
    }
    fail("Otro paso está en curso.","PAYMENT_CONFLICT");
   },
  };
  return new EscrowProbeService(repo,this.paymentConfig(p),this.io);
 }
 private agentKey(p:CollectionPayment){
  const key=this.config.settlementKey;
  return key&&key.publicKey()===p.run.settlementSigner?key:undefined;
 }
 async advanceMxnRelease(address:string,id:string,recover=false){
  const payment=await this.get(address,id);this.operator(address,payment);
  if(payment.order.mode!=="MXN"||!payment.run.contractId||!payment.run.steps.some(step=>step.action==="fund"&&step.state==="confirmed")||!payment.manualConfirmation?.evidence||payment.manualConfirmation.actor!==address){
   fail("Confirma la recepción en pesos y adjunta el comprobante antes de liberar.","MXN_CONFIRMATION_REQUIRED");
  }
  return this.queueAgent(payment,recover,false);
 }
 async deployMxn(address:string,id:string,recover=false){
  const p=await this.get(address,id);
  if(address!==p.payer||!this.config.autoMxn||!p.autoMxn||p.order.mode!=="MXN"||p.order.mxnCents!=="100"||
     !p.acceptedAt||p.quote?.operatorFeeBps!==200||!p.run.collection?.autoDeploy||p.run.collection.receiver!==p.operator)
    fail("Acepta la cotización del cobro antes de crear la garantía.","DEMO_ACCEPTANCE_REQUIRED");
  if(p.run.contractId||probeAction(p.run)!=="deploy"||p.order.expiresAt<=this.now())return;
  return this.queueAgent(p,recover,true);
 }
 private async queueAgent(payment:CollectionPayment,recover:boolean,deployOnly:boolean){
  const id=payment.id;
  const key=this.agentKey(payment);
  if(!key)fail("La firma del agente del cobro no está disponible.","SETTLEMENT_AGENT_UNAVAILABLE",503);
  const signer=key.publicKey();
  if(queuedSettlements.has(id))return;
  queuedSettlements.add(id);
  const prior=settlementQueues.get(signer)??Promise.resolve();
  const task=prior.catch(()=>{}).then(()=>this.runAgentSteps(payment,key,recover,deployOnly));
  settlementQueues.set(signer,task);
  try{await task;}
  finally{
   queuedSettlements.delete(id);
   if(settlementQueues.get(signer)===task)settlementQueues.delete(signer);
  }
 }
 private async runAgentSteps(payment:CollectionPayment,key:Keypair,recover:boolean,deployOnly:boolean){
  const signer=key.publicKey(),id=payment.id;
  const engine=this.engine(payment);
  for(let stage=0;stage<3;stage++){
   let {run}=await engine.status(payment.payer);
   const action=probeAction(run);
   // Never cross from deployment into funding or from funding into settlement.
   if(!action||(deployOnly?action!=="deploy"||payment.order.expiresAt<=this.now():!isSettlementAction(action)))return;
   let step=run.steps.find(entry=>entry.action===action);
   if(step?.state==="submitted"){
    ({run}=await engine.reconcile(payment.payer));
    if(probeAction(run)!==action)continue;
    step=run.steps.find(entry=>entry.action===action);
    if(!recover)return;
   }
   if(recover&&step?.signedXdr&&await engine.retryAgentSettlement(payment.payer))step=undefined;
   if(recover&&step&&!step.signedXdr&&["failed","preparing","prepared"].includes(step.state)){
    if(step.state!=="prepared"||!step.unsignedXdr){
     await engine.retryPreparation(payment.payer,{runId:id,action,hash:step.hash??null});
     step=undefined;
    }else{
     const draft=TransactionBuilder.fromXDR(step.unsignedXdr,Networks.TESTNET);
     if(draft instanceof Transaction&&Number(draft.timeBounds?.maxTime)*1000<=Date.now()){
      await engine.retryPreparation(payment.payer,{runId:id,action,hash:step.hash??null});
      step=undefined;
     }
    }
   }
   if(!step)step=(await engine.prepare(payment.payer)).run.steps.find(entry=>entry.action===action);
   if(step?.state==="prepared"&&step.unsignedXdr){
    const tx=TransactionBuilder.fromXDR(step.unsignedXdr,Networks.TESTNET);
    if(!(tx instanceof Transaction)||tx.source!==signer)fail("La firma del agente no corresponde a este paso.","INVALID_SETTLEMENT_AGENT");
    tx.sign(key);
    step=(await engine.sign(payment.payer,tx.toXDR())).run.steps.find(entry=>entry.action===action);
   }
   if(!step?.hash||!["signed","submitted"].includes(step.state))return;
   await engine.submit(payment.payer,{runId:id,action,hash:step.hash});
   for(let poll=0;poll<6;poll++){
    ({run}=await engine.reconcile(payment.payer));
    if(probeAction(run)!==action||run.steps.find(entry=>entry.action===action)?.state==="failed")break;
    if(poll<5)await new Promise(resolve=>setTimeout(resolve,1200));
   }
   if(probeAction(run)===action)return;
  }
 }
 async act(address:string,id:string,method:"prepare"|"sign"|"submit"|"retry"|"refresh",body:{version?:number;action?:string;signedXdr?:string;intent?:ProbeIntent;relayHash?:string}){
  const p=await this.get(address,id),action=probeAction(p.run);
  if(p.autoMxn&&action==="deploy"){
   if(method!=="refresh")fail("La garantía se crea automáticamente.","DEMO_AGENT_REQUIRED");
   return this.view(address,p);
  }
  if(method!=="refresh"){
   this.version(p,body.version!);
   if(!p.acceptedAt||!action||body.action!==action)fail("Actualiza el paso antes de continuar.","PAYMENT_CONFLICT");
   if(action==="fund"){if(address!==p.payer)fail("El depósito debe autorizarlo el pagador.","PAYER_REQUIRED",403);if(p.order.expiresAt<=this.now())fail("El plazo para depositar venció. Consulta el mismo pago.","FUNDING_EXPIRED");}
   else this.operator(address,p);
   if(p.order.mode==="MXN"&&isSettlementAction(action)&&!p.manualConfirmation)fail("Confirma primero que el comercio recibió el importe completo en MXN.","MXN_CONFIRMATION_REQUIRED");
   if(p.run.settlementSigner&&isSettlementAction(action))fail("Este paso lo firma el agente del cobro.","AGENT_SETTLEMENT_REQUIRED");
  }
  const engine=this.engine(p);
  if(method==="prepare")await engine.prepare(p.payer);
  if(method==="sign")await engine.sign(p.payer,body.signedXdr!);
  if(method==="submit")await engine.submit(p.payer,body.intent!);
  if(method==="retry")await engine.retryPreparation(p.payer,body.intent!);
  if(method==="refresh"&&!(p.run.settlementSigner&&isSettlementAction(action)))await engine.reconcile(p.payer,body.relayHash);
  return this.status(address,id);
 }
 private async view(address:string,p:CollectionPayment):Promise<CollectionPaymentView>{
  const q=p.quote,action=p.acceptedAt?probeAction(p.run):null;
  const operatorSettlement=this.isOperator(address,p)&&paymentState(p)==="settling";
  const bank=operatorSettlement?await this.operatorBankQr(p):undefined;
  const bankQr=bank?{bankQrPayload:!p.peyReceipt&&(bank.expiresAt??0)>this.now()?bank.payload:undefined,bankQrExpiresAt:bank.expiresAt,bankQrRetryAt:bank.retryAt}:{};
  const canAct=!!action&&!(p.autoMxn&&action==="deploy")&&(action==="fund"?address===p.payer:this.isOperator(address,p))&&!(p.order.mode==="MXN"&&isSettlementAction(action)&&(!p.manualConfirmation||p.run.settlementSigner));
  return{autoMxn:p.autoMxn,operatorAccount:this.operatorAccount(p),operatorSigning:p.operatorSigning??"freighter",id:p.id,orderId:p.order.id,merchantName:p.order.merchantName,mode:p.order.mode,mxnAmount:unitsToAmount(BigInt(p.order.mxnCents),2),concept:p.order.concept,state:paymentState(p),version:p.version,payer:p.payer,operator:p.operator,receiver:p.run.collection?.receiver??null,treasury:p.treasury,temporaryTreasury:true,quote:q&&{...q,principalUsdc:unitsToAmount(BigInt(q.principalUnits),7),bankFeeUsdc:unitsToAmount(BigInt(q.bankFeeUnits),7),netUsdc:unitsToAmount(BigInt(q.netUnits),7),protocolFeeUsdc:unitsToAmount(BigInt(q.protocolFeeUnits),7),grossUsdc:unitsToAmount(BigInt(q.grossUnits),7)},acceptedAt:p.acceptedAt,completedAt:p.completedAt??null,fundingDeadline:p.order.expiresAt,manualConfirmation:p.manualConfirmation&&{at:p.manualConfirmation.at,reference:p.manualConfirmation.reference},contractId:p.run.contractId,action,canAct,step:canAct?p.run.steps.find(s=>s.action===action)??null:null,transactions:p.run.steps.map(s=>({action:s.action,state:s.state,hash:s.relayHash??null})),...bankQr,bankReceivedAt:p.peyReceipt?.receivedAt,bankPaymentNeedsReview:this.isOperator(address,p)&&!!p.additionalPeyPayment,...(p.run.settlementSigner?{agentSettlement:true,agentAvailable:!!this.agentKey(p)}:{}),...(this.isOperator(address,p)&&p.manualConfirmation?.evidence?{bankEvidenceAttached:true}:{})};
 }
}
