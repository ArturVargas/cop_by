"use client";
import { isValidClabe,normalizeClabe,SPEI_MONTHLY_LIMIT,type SpeiQuota } from "@/lib/spei";
import { parsePixInput } from "@/lib/pix-code";
import type { StellarReceiptData } from "./shareable-receipt";
import type { BankPaymentHistory,BankRecipient } from "@/lib/bank-payment-history";
import { lazy,Suspense,useEffect,useId,useMemo,useRef,useState } from "react";
import { BankPaymentConfirmation,bankConfirmationTitle } from "./bank-payment-confirmation";
import { Button } from "./ui/button";
import { SpendOperationView,SpendHolderDetails,canStartNewPayment,shouldRememberPayment,BankRecipients,PaymentMethodSelector } from "./stellar-spend-view";
import { useStellarWallet } from "@/hooks/use-stellar-wallet";
import { CAVOS_NETWORK } from "@/lib/cavos-config";
import { WalletRampClient,WalletRampError,paymentTerminal,type RampCapability,type RampDestination,type WalletRampOperation } from "@/lib/wallet-ramp-client";
import { walletSigningGuard } from "@/lib/wallet-signing-guard";
import { submitRampFunding,type FundingProgress } from "@/lib/submit-ramp-funding";
import { formatTucopAmount,tucopAmountError,type TucopPayLimits } from "@/lib/tucop-pay-limits";
type Wallet=NonNullable<ReturnType<typeof useStellarWallet>["wallet"]>;
const PayerCollectionFlow=lazy(()=>import("./collections/payer-collection-flow").then(module=>({default:module.PayerCollectionFlow})));
const fieldClass="mt-1 min-h-12 w-full rounded-[8px] border border-wallet-muted bg-wallet-card px-3 text-base text-wallet-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand";
type Saved={id:string};
export function BankPaymentFlow({wallet,onBalance}:{wallet:Wallet;onBalance:()=>Promise<unknown>}){
 const [sessionGuard]=useState(walletSigningGuard),[client]=useState(()=>new WalletRampClient()),[cap,setCap]=useState<RampCapability|null>(null),[capError,setCapError]=useState(false);
 const [currency,setCurrency]=useState<"BRL"|"COP"|"MXN">("BRL"),[amount,setAmount]=useState(""),[pixKey,setPixKey]=useState(""),[name,setName]=useState(""),[document,setDocument]=useState("");
 const [destination,setDestination]=useState<RampDestination|null>(null),[confirmed,setConfirmed]=useState(false),[operation,setOperation]=useState<WalletRampOperation|null>(null),[saved,setSaved]=useState<Saved|null>(null);
 const [bankHistory,setBankHistory]=useState<BankPaymentHistory|null>(null),[selectedRecipient,setSelectedRecipient]=useState<BankRecipient|null>(null);
 const [historyLoading,setHistoryLoading]=useState(false),[historyError,setHistoryError]=useState(false),historyRequest=useRef(0);
 const recipients=bankHistory?.recipients??null;
 const [speiQuota,setSpeiQuota]=useState<SpeiQuota|null>(null),[quotaFailure,setQuotaFailure]=useState(false);
 const [keyTouched,setKeyTouched]=useState(false),[nameTouched,setNameTouched]=useState(false);
 const [pixReferenceConsent,setPixReferenceConsent]=useState<string|null>(null);
 const pixInput=useMemo(()=>currency==="BRL"?parsePixInput(pixKey):null,[currency,pixKey]),pixCode=pixInput?.code;
 const keyInput=useRef<HTMLInputElement>(null),nameInput=useRef<HTMLInputElement>(null),previousErrors=useRef<(string|null)[]>([null,null,null]);
 const keyIssue=currency==="BRL"?pixInput?.error??null:currency==="MXN"&&!isValidClabe(pixKey)?"Revisa la CLABE: debe tener 18 dígitos y un dígito verificador válido.":null;
 const nameIssue=currency==="MXN"&&(name.trim().length<5||name.trim().length>120||!/^\S+\s+\S/.test(name.trim()))?"Indica el nombre completo del titular, con dos palabras y entre 5 y 120 caracteres.":null;
 const [submissionPending,setSubmissionPending]=useState(false);
 const [sendPhase,setSendPhase]=useState<FundingProgress|"preparing"|null>(null),[submittedHash,setSubmittedHash]=useState<string|null>(null),[receiptOpen,setReceiptOpen]=useState(false);
 const receiptTrigger=useRef<HTMLButtonElement>(null),presentedReceipt=useRef<string|null>(null);
 const hasConfirmation=!!operation&&(!!submittedHash||!!operation.txHash||["funding_reported","processing","paid","refunded"].includes(operation.state));
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[now,setNow]=useState(Date.now),id=useId();
 const latestOperation=useRef<WalletRampOperation|null>(null),currentOperation=useRef<string|null>(null),lock=useRef(false),active=useRef(true),destinationKey=useRef<string|null>(null),confirmKey=useRef<string|null>(null),quoteKey=useRef<string|null>(null),pendingHash=useRef<string|null>(null);
 const [limits,setLimits]=useState<TucopPayLimits|null>(null),[limitsFailure,setLimitsFailure]=useState(false),[limitsAttempt,setLimitsAttempt]=useState(0),[amountTouched,setAmountTouched]=useState(false),[amountAnnouncement,setAmountAnnouncement]=useState("");
 const amountInput=useRef<HTMLInputElement>(null),enabled=!!cap?.enabled;
 const currentLimits=limits?.currency===currency?limits:null,amountIssue=tucopAmountError(amount,currency,currentLimits),visibleAmountError=amountTouched?amountIssue:null;
 useEffect(()=>{
  if(!enabled)return;let canceled=false;setLimits(null);setLimitsFailure(false);
  void client.payLimits(currency).then(value=>{if(canceled)return;if(value.currency!==currency)throw new Error("Unexpected limits currency");setLimits(value);}).catch(()=>{if(!canceled)setLimitsFailure(true);});
  return()=>{canceled=true;};
 },[client,currency,enabled,limitsAttempt]);
 useEffect(()=>{keyInput.current?.setCustomValidity(keyIssue??"");nameInput.current?.setCustomValidity(nameIssue??"");},[keyIssue,nameIssue,selectedRecipient,destination]);
 useEffect(()=>{amountInput.current?.setCustomValidity(amount?amountIssue??"":"");},[amount,amountIssue,currentLimits,destination]);
 useEffect(()=>{if(visibleAmountError&&!destination)amountInput.current?.focus();},[destination]);
 useEffect(()=>{
  setAmountAnnouncement("");
  const errors=[visibleAmountError,keyTouched?keyIssue:null,nameTouched?nameIssue:null],fields=[amountInput,keyInput,nameInput],labels=["Monto",currency==="BRL"?"PIX":"CLABE","Nombre completo del titular"];
  const changed=errors.findIndex((value,index)=>!!value&&value!==previousErrors.current[index]);previousErrors.current=errors;
  if(changed<0||destination||selectedRecipient)return;
  const timer=window.setTimeout(()=>{if(window.document.activeElement!==fields[changed].current)setAmountAnnouncement(`${labels[changed]}: ${errors[changed]}`);},500);return()=>window.clearTimeout(timer);
 },[visibleAmountError,keyTouched,keyIssue,nameTouched,nameIssue,destination,selectedRecipient,currency]);
 const validateAmount=()=>{setAmountTouched(true);if(amountIssue){amountInput.current?.setCustomValidity(amountIssue);amountInput.current?.reportValidity();return false;}return true;};
 const storageKey=`copby-ramp:${CAVOS_NETWORK}:${wallet.address}`;
 useEffect(()=>{active.current=true;try{const value=JSON.parse(localStorage.getItem(storageKey)??"null");if(value&&typeof value.id==="string"&&/^[a-f0-9-]{36}$/i.test(value.id))setSaved({id:value.id});else localStorage.removeItem(storageKey);}catch{}void client.capability().then(value=>{if(active.current)setCap(value);}).catch(()=>{if(active.current)setCapError(true);});return()=>{active.current=false;};},[client,storageKey]);
 const remember=(value:Saved)=>{try{localStorage.setItem(storageKey,JSON.stringify(value));}catch{}setSaved(value);};
 const forget=()=>{try{localStorage.removeItem(storageKey);}catch{}setSaved(null);};
 const update=(op:WalletRampOperation)=>{if(latestOperation.current?.id===op.id&&op.version<latestOperation.current.version)return;latestOperation.current=op;if(paymentTerminal(op)||["funding_reported","processing"].includes(op.state)){pendingHash.current=null;setSubmissionPending(false);}currentOperation.current=op.id;setOperation(op);if(op.quote?.destinationCurrency==="MXN")void client.speiQuota().then(value=>{if(active.current){setSpeiQuota(value);setQuotaFailure(false);}}).catch(()=>{if(active.current)setQuotaFailure(true);});if(shouldRememberPayment(op))remember({id:op.id});else forget();if(op.state==="paid"||op.state==="refunded"){void onBalance().catch(()=>undefined);void loadRecipients().catch(()=>undefined);}};
 const run=async(action:()=>Promise<void>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError("");try{await action();}catch(e){if(active.current)setError(e instanceof WalletRampError?e.message:"No se completó la confirmación. Consulta el estado antes de repetir el envío.");}finally{lock.current=false;if(active.current)setBusy(false);}};
 const assertActive=()=>{sessionGuard();if(!active.current)throw new WalletRampError("ACCOUNT_CHANGED","La cuenta cambió. Abre el pago de nuevo.",401);};
 const loadQuota=async()=>{try{const quota=await client.speiQuota();assertActive();setSpeiQuota(quota);setQuotaFailure(false);return quota;}catch(e){setQuotaFailure(true);throw e;}};
 const authenticate=async()=>{await client.authenticate(wallet,CAVOS_NETWORK);assertActive();};
 useEffect(()=>{if(currency!=="MXN"||!enabled)return;let canceled=false;void client.speiQuota().then(value=>{if(!canceled){setSpeiQuota(value);setQuotaFailure(false);}}).catch(()=>{if(!canceled)setQuotaFailure(true);});return()=>{canceled=true;};},[client,currency,enabled]);
 const loadRecipients=async()=>{const request=++historyRequest.current;setHistoryLoading(true);setHistoryError(false);try{const result=await client.history();assertActive();if(result.address!==wallet.address||result.network!==CAVOS_NETWORK)throw new Error("Account changed");if(request===historyRequest.current)setBankHistory(result);}catch(e){if(active.current&&request===historyRequest.current)setHistoryError(true);throw e;}finally{if(active.current&&request===historyRequest.current)setHistoryLoading(false);}};
 useEffect(()=>{void loadRecipients().catch(()=>undefined);},[client,storageKey]);
 const receive=(op:WalletRampOperation)=>{if(active.current)update(op);};
 useEffect(()=>{if(!operation)return;const clock=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(clock);},[operation?.id]);
 useEffect(()=>{
  if(!operation||paymentTerminal(operation)||operation.state==="quoted")return;let canceled=false,inFlight=false;
  const timer=window.setInterval(()=>{if(lock.current||inFlight||documentHidden())return;inFlight=true;void client.operation(operation.id).then(op=>{if(!canceled&&active.current&&currentOperation.current===op.id)receive(op);}).catch(()=>{if(!canceled&&active.current&&currentOperation.current===operation.id)setError("No pudimos actualizar el pago. Usa Consultar estado para reintentar.");}).finally(()=>{inFlight=false;});},5000);
  return()=>{canceled=true;window.clearInterval(timer);};
 },[client,operation?.id,operation?.state]);
 useEffect(()=>{if(!hasConfirmation&&(destination||operation)){window.document.getElementById(operation?"payment-review-title":`${id}-holder`)?.focus();}},[destination?.holderRevision,operation?.state,id,hasConfirmation]);
 const register=()=>{if(!validateAmount())return;if(!selectedRecipient&&pixCode?.reference&&pixReferenceConsent!==pixKey)return;if(!selectedRecipient&&(keyIssue||nameIssue)){setKeyTouched(true);setNameTouched(true);if(keyIssue)keyInput.current?.reportValidity();else nameInput.current?.reportValidity();return;}return run(async()=>{await authenticate();if(currency==="MXN"){const quota=await loadQuota();if(Number(amount.replace(",","."))>Number(quota.remaining))throw new WalletRampError("SPEI_MONTHLY_LIMIT",`El disponible mensual para SPEI es ${formatTucopAmount(quota.remaining,"MXN")}. Revisa el monto antes de continuar.`,409);}destinationKey.current??=crypto.randomUUID();const result=selectedRecipient?await client.request<RampDestination>(`destinations/${selectedRecipient.id}`):await client.destination({currency,key:currency==="MXN"?normalizeClabe(pixKey):pixInput?.key??pixKey.trim(),...(name.trim()?{ownerName:name.trim()}:{}),...(currency==="BRL"&&document.trim()?{documentNumber:document.trim()}:{})},destinationKey.current);if(result.currency!==currency)throw new WalletRampError("WRONG_CURRENCY","El destinatario no corresponde a esta forma de pago.",409);if(active.current){setDestination(result);setConfirmed(false);}});};
 const quote=()=>{if(!validateAmount()){setDestination(null);setConfirmed(false);return;}return run(async()=>{
  if(!destination||!confirmed)return;await authenticate();confirmKey.current??=crypto.randomUUID();
  try{const result=await client.confirm(destination,confirmKey.current);if(active.current)setDestination(result);}catch(e){if(active.current){setConfirmed(false);const fresh=await client.request<RampDestination>(`destinations/${destination.id}`);assertActive();if(fresh.holderRevision!==destination.holderRevision)confirmKey.current=null;setDestination(fresh);}throw e;}
  assertActive();quoteKey.current??=crypto.randomUUID();receive(await client.quote({currency,destinationId:destination.id,amount:amount.replace(",",".")},quoteKey.current));
 });};
 const resume=()=>run(async()=>{if(!saved)return;await authenticate();try{const op=await client.operation(saved.id);assertActive();if(shouldRememberPayment(op)||op.state==="paid"||op.state==="refunded")receive(op);else forget();await loadRecipients();}catch(e){if(active.current&&e instanceof WalletRampError&&e.status===404){forget();return;}throw e;}});
 useEffect(()=>{if(enabled&&saved?.id&&!operation)void resume();},[enabled,saved?.id]);
 const refresh=()=>run(async()=>{if(!operation)return;await authenticate();if(pendingHash.current){receive(await client.report(operation.id,pendingHash.current));pendingHash.current=null;}receive(await client.reconcile(operation.id));});
 const accept=()=>run(async()=>{if(!operation)return;await authenticate();receive(await client.accept(operation.id));});
 const send=()=>run(async()=>{
  if(!operation)return;setSendPhase("preparing");try{await authenticate();const latest=await client.operation(operation.id);assertActive();receive(latest);
  if(latest.quote?.reviewRevision!==operation.quote?.reviewRevision)throw new WalletRampError("FUNDING_CHANGED","El depósito cambió. Revisa el nuevo monto antes de firmar.",409);
  const prepared=await client.prepare(latest);assertActive();receive(prepared.operation);
  const hash=await submitRampFunding(wallet,prepared.transaction,assertActive,phase=>{if(active.current)setSendPhase(phase);});assertActive();pendingHash.current=hash;
  if(active.current){setSubmittedHash(hash);setReceiptOpen(true);setSubmissionPending(true);void onBalance().catch(()=>undefined);}
  receive(await client.report(operation.id,hash));pendingHash.current=null;
  }finally{if(active.current)setSendPhase(null);}
 });
 const fresh=()=>{latestOperation.current=null;setSendPhase(null);setSubmittedHash(null);setReceiptOpen(false);presentedReceipt.current=null;setSubmissionPending(false);currentOperation.current=null;setOperation(null);setSelectedRecipient(null);setDestination(null);setConfirmed(false);setError("");setSaved(null);destinationKey.current=null;confirmKey.current=null;quoteKey.current=null;pendingHash.current=null;try{localStorage.removeItem(storageKey);}catch{}};
 const receipt=useMemo<StellarReceiptData|null>(()=>{if(operation?.state!=="paid"||bankHistory?.address!==wallet.address||bankHistory.network!==CAVOS_NETWORK)return null;const payment=bankHistory.payments.find(value=>value.id===operation.id&&value.state==="paid"&&value.network===CAVOS_NETWORK&&value.from===wallet.address);return payment?{variant:"stellar-transfer",direction:"sent",amount:payment.amount,senderAddress:payment.from,recipientAddress:payment.to,completedAt:payment.createdAt,txHash:payment.txHash,memo:payment.memo,network:payment.network,bankPayment:payment}:null;},[operation?.id,operation?.state,bankHistory,wallet.address]);
 const statusPayment=bankHistory?.address===wallet.address&&bankHistory.network===CAVOS_NETWORK?bankHistory.payments.find(value=>value.id===operation?.id&&value.network===CAVOS_NETWORK&&value.from===wallet.address):undefined;
 useEffect(()=>{if(!hasConfirmation||!operation)return;const key=`${operation.id}:${paymentTerminal(operation)?operation.state:"pending"}`;if(presentedReceipt.current!==key){presentedReceipt.current=key;setReceiptOpen(true);}},[hasConfirmation,operation?.id,operation?.state]);
 const retryReceipt=()=>void run(async()=>{await authenticate();try{await loadRecipients();}catch{}});
 return <div className="rounded-[8px] border border-wallet-border bg-wallet-card p-4" aria-busy={busy&&!hasConfirmation&&!sendPhase}>
  {error&&!receiptOpen&&<p tabIndex={-1} className="mb-5 rounded-[8px] bg-wallet-negative-soft p-3 text-sm text-wallet-negative" role="alert">{error}</p>}
  {!operation&&<><h2 className="text-xl font-bold text-wallet-ink">Pagar a una cuenta bancaria</h2><p className="mt-2 text-sm text-wallet-muted">Usa USDC de Stellar para pagar por PIX en Brasil, Bre-B en Colombia o SPEI en México.</p></>}
  {capError&&<p className="mt-4 text-sm text-wallet-negative" role="alert">No pudimos consultar la disponibilidad de pagos. Vuelve a abrir Gastar para reintentar.</p>}
  {!cap&&!capError&&<p className="mt-4 text-sm text-wallet-muted" role="status">Consultando disponibilidad…</p>}
  {cap&&!enabled&&<p className="mt-4 rounded-[8px] bg-wallet-surface p-3 text-sm text-wallet-muted" role="status">Los pagos bancarios todavía no están disponibles en esta red. Puedes seguir usando Enviar y Recibir.{CAVOS_NETWORK==="testnet"?" Tu saldo actual es de prueba.":""}</p>}
  {saved&&!operation&&enabled&&<div className="mt-5 space-y-2"><p className="text-sm text-wallet-ink">Hay un envío que debemos comprobar antes de volver a pagar.</p><Button type="button" className="h-12 w-full" variant="outline" disabled={busy} onClick={resume}>Comprobar envío</Button></div>}
  {hasConfirmation&&operation?<section className="space-y-4"><div><h2 className="text-xl font-bold text-wallet-ink">{bankConfirmationTitle(operation)}</h2><p role="status" className="mt-2 text-sm text-wallet-muted">{operation.state==="paid"?"El proveedor confirmó tu pago. Puedes consultar y compartir el comprobante.":"Tu pago tiene seguimiento. Abre el comprobante para consultar su estado."}</p></div><Button ref={receiptTrigger} type="button" className="h-12 w-full" onClick={()=>setReceiptOpen(true)}>Ver comprobante del pago</Button></section>:operation?<SpendOperationView operation={operation} busy={busy} now={now} submissionPending={submissionPending} sendPhase={sendPhase} onAccept={accept} onSend={send} onRefresh={refresh} onNew={fresh}/>:!canStartNewPayment(!!saved,operation)?<p className="mt-4 text-sm text-wallet-muted">Primero consulta el pago pendiente. Si no puedes recuperar su estado, conserva la referencia y contacta a soporte antes de crear otro pago.</p>:destination?<form method="post" action="/api/wallet-ramp/quotes" aria-labelledby={`${id}-holder`} onSubmit={e=>{e.preventDefault();void quote();}} className="mt-5 space-y-5">
   <h3 id={`${id}-holder`} tabIndex={-1} className="text-lg font-bold text-wallet-ink">Confirma el destinatario</h3>
   <SpendHolderDetails destination={destination} amount={amount} currency={currency}/>
   {destination.status==="verified"&&destination.active&&destination.holder?<label className="flex min-h-12 items-start gap-3 py-2 text-sm text-wallet-ink"><input type="checkbox" name="confirmHolder" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-wallet-brand"/>Revisé los datos y confirmo que este es el destinatario.</label>:<p role="status" className="text-sm text-wallet-muted">El destinatario todavía no está verificado.</p>}
   <Button type="submit" disabled={busy||destination.status!=="verified"} className="h-12 w-full">{busy?"Consultando cotización…":"Ver cotización"}</Button><Button type="button" variant="outline" disabled={busy} onClick={()=>{setDestination(null);setConfirmed(false);confirmKey.current=null;quoteKey.current=null;}} className="h-12 w-full">Cambiar destinatario</Button>
  </form>:<form method="post" action="/api/wallet-ramp/destinations" className="mt-5 space-y-5" onSubmit={e=>{e.preventDefault();void register();}}>
   <fieldset disabled={!enabled||busy} className="space-y-5"><legend className="sr-only">Datos del pago bancario</legend>
    <PaymentMethodSelector id={`${id}-currency`} currency={currency} disabled={busy} onChange={value=>{setCurrency(value);setSelectedRecipient(null);setPixKey("");setName("");setDocument("");setError("");setAmountTouched(false);setKeyTouched(false);setNameTouched(false);destinationKey.current=null;confirmKey.current=null;quoteKey.current=null;}}/>
    {recipients?<BankRecipients recipients={recipients} currency={currency} selectedId={selectedRecipient?.id} busy={busy} onChoose={recipient=>{setSelectedRecipient(recipient);setPixKey("");setName(recipient.name);setDocument("");setError("");setKeyTouched(false);setNameTouched(false);destinationKey.current=null;confirmKey.current=null;quoteKey.current=null;}} onNew={()=>{setSelectedRecipient(null);setPixKey("");setName("");setDocument("");setError("");setKeyTouched(false);setNameTouched(false);destinationKey.current=null;confirmKey.current=null;quoteKey.current=null;}}/>:<Button type="button" variant="outline" disabled={busy} className="min-h-12 w-full" onClick={()=>void run(async()=>{await authenticate();await loadRecipients();})}>Ver destinatarios guardados</Button>}
    <div><label htmlFor={`${id}-amount`} className="text-sm font-semibold text-wallet-ink">Monto que recibirá ({currency})</label>
     <p id={`${id}-amount-help`} className="mt-1 text-xs text-wallet-muted">{currentLimits?`Mínimo: ${formatTucopAmount(currentLimits.minimum,currency)}.${currentLimits.maximum?` Máximo: ${formatTucopAmount(currentLimits.maximum,currency)}.`:""}`:limitsFailure?"Límites no disponibles.":"Consultando límites…"} {currency==="COP"?"Usa pesos enteros.":"Usa hasta dos decimales."} La cotización mostrará cuánto USDC necesitas.{pixCode?.amount&&" El monto viene del código PIX; cambia el código para modificarlo."}</p>
     <input ref={amountInput} id={`${id}-amount`} name="amount" required readOnly={!!pixCode?.amount} value={amount} onChange={e=>{e.currentTarget.setCustomValidity("");setAmount(e.target.value);setAmountTouched(false);}} onBlur={()=>{if(amount)setAmountTouched(true);}} onInvalid={()=>setAmountTouched(true)} inputMode="decimal" pattern={currency==="COP"?"[0-9]+":"[0-9]+([.,][0-9]{1,2})?"} maxLength={15} aria-invalid={visibleAmountError?"true":"false"} aria-describedby={`${id}-amount-help${visibleAmountError?` ${id}-amount-error`:""}`} className={`${fieldClass} aria-[invalid=true]:border-wallet-negative`}/>
     <p id={`${id}-amount-error`} className="mt-1 text-sm text-wallet-negative">{visibleAmountError??""}</p><span className="sr-only" aria-live="polite">{amountAnnouncement}</span>
     {limitsFailure&&<div className="mt-2 space-y-2"><p role="alert" className="text-sm text-wallet-negative">No pudimos consultar los límites de TuCOP.</p><Button type="button" variant="outline" className="min-h-12" onClick={()=>setLimitsAttempt(value=>value+1)}>Reintentar límites</Button></div>}
    </div>
    {currency==="MXN"&&<p className="text-sm text-wallet-muted">Límite mensual: {formatTucopAmount(SPEI_MONTHLY_LIMIT,"MXN")} por cuenta (mes UTC).{speiQuota?` Disponible: ${formatTucopAmount(speiQuota.remaining,"MXN")}. Usado: ${formatTucopAmount(speiQuota.used,"MXN")}. Reservado: ${formatTucopAmount(speiQuota.reserved,"MXN")}.`:quotaFailure?" Confirma el acceso al verificar el destinatario para consultar tu disponible.":" Consultando tu disponible…"}</p>}
    {selectedRecipient?<div className="space-y-5"><div><label htmlFor={`${id}-saved-key`} className="text-sm font-semibold text-wallet-ink">{currency==="MXN"?"CLABE":"Llave "+(currency==="BRL"?"PIX":"Bre-B")}</label><input id={`${id}-saved-key`} name="savedRecipientKey" readOnly value={selectedRecipient.keyMasked??"Destinatario guardado"} autoComplete="off" aria-describedby={`${id}-saved-help`} className={`${fieldClass} bg-wallet-surface`}/></div><div><label htmlFor={`${id}-saved-name`} className="text-sm font-semibold text-wallet-ink">Nombre completo del titular</label><input id={`${id}-saved-name`} name="savedOwnerName" readOnly value={selectedRecipient.name} autoComplete="off" className={`${fieldClass} bg-wallet-surface`}/></div><p id={`${id}-saved-help`} className="text-xs text-wallet-muted">Usaremos los datos de este destinatario guardado. Verifica el titular antes de continuar.</p></div>:<>
    <div>
     <label htmlFor={`${id}-key`} className="text-sm font-semibold text-wallet-ink">{currency==="MXN"?"CLABE":currency==="BRL"?"Llave o código PIX (obligatorio)":"Llave Bre-B"}</label>
     {currency==="MXN"&&<p id={`${id}-key-help`} className="mt-1 text-xs text-wallet-muted">18 dígitos. TuCOP valida la cuenta con un pago de 0,01 MXN al registrar la CLABE.</p>}
     {currency==="BRL"&&<p id={`${id}-key-help`} className="mt-1 text-xs text-wallet-muted">Pega la llave o el código completo de PIX Copia e Cola. Extraeremos la llave para este pago.</p>}
     <input ref={keyInput} id={`${id}-key`} name="recipientKey" required value={pixKey} onChange={e=>{e.currentTarget.setCustomValidity("");const value=currency==="MXN"?normalizeClabe(e.target.value):e.target.value;setPixKey(value);setPixReferenceConsent(null);setKeyTouched(false);destinationKey.current=null;if(currency==="BRL"){const parsed=parsePixInput(value);if(parsed.code?.amount){setAmount(parsed.code.amount);setAmountTouched(false);}}}} onBlur={()=>setKeyTouched(true)} onInvalid={()=>setKeyTouched(true)} inputMode={currency==="MXN"?"numeric":undefined} pattern={currency==="MXN"?"[0-9]{18}":undefined} maxLength={currency==="MXN"?35:2048} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-invalid={keyTouched&&!!keyIssue} aria-describedby={`${currency!=="COP"?`${id}-key-help`:""}${keyTouched&&keyIssue?` ${id}-key-error`:""}`.trim()||undefined} className={`${fieldClass} aria-[invalid=true]:border-wallet-negative`}/>
     {keyTouched&&keyIssue&&<p id={`${id}-key-error`} className="mt-1 text-sm text-wallet-negative">{keyIssue}</p>}
     {pixCode&&<div className="mt-3 space-y-2 text-sm text-wallet-ink">
      <p role="status">Llave extraída del código: <span className="break-all font-semibold">{pixInput?.key}</span></p>
      <p className="text-wallet-muted">Nombre en el código (sin verificar): {pixCode.merchantName}. Completa el nombre del titular y verifícalo antes de pagar.</p>
      {pixCode.reference&&<><p id={`${id}-pix-reference`} className="break-words text-wallet-muted">Referencia del código: {pixCode.reference}. Este pago por llave no enviará esa referencia al destinatario.</p><label className="flex min-h-12 items-start gap-3 py-2"><input type="checkbox" name="pixReferenceConsent" required checked={pixReferenceConsent===pixKey} onChange={e=>setPixReferenceConsent(e.target.checked?pixKey:null)} aria-describedby={`${id}-pix-reference`} className="mt-0.5 h-5 w-5 shrink-0 accent-wallet-brand"/>Quiero pagar a esta llave sin vincular el pago a la referencia del código.</label></>}
     </div>}
    </div>
    <div><label htmlFor={`${id}-name`} className="text-sm font-semibold text-wallet-ink">Nombre completo del titular{currency==="COP"?" (opcional)":""}</label><input ref={nameInput} id={`${id}-name`} name="ownerName" required={currency!=="COP"} value={name} onChange={e=>{e.currentTarget.setCustomValidity("");setName(e.target.value);setNameTouched(false);destinationKey.current=null;}} onBlur={()=>setNameTouched(true)} onInvalid={()=>setNameTouched(true)} minLength={currency==="MXN"?5:undefined} maxLength={currency==="MXN"?120:200} autoComplete="section-recipient name" aria-invalid={nameTouched&&nameIssue?true:undefined} aria-describedby={nameTouched&&nameIssue?`${id}-name-error`:undefined} className={`${fieldClass} aria-[invalid=true]:border-wallet-negative`}/>{nameTouched&&nameIssue&&<p id={`${id}-name-error`} className="mt-1 text-sm text-wallet-negative">{nameIssue}</p>}</div>
    {currency==="BRL"&&<div><label htmlFor={`${id}-document`} className="text-sm font-semibold text-wallet-ink">CPF o CNPJ del titular (opcional)</label><input id={`${id}-document`} name="documentNumber" value={document} onChange={e=>{setDocument(e.target.value.replace(/\D/g,""));destinationKey.current=null;}} pattern="[0-9]{11}([0-9]{3})?" maxLength={14} inputMode="numeric" aria-describedby={`${id}-document-help`} className={fieldClass}/><p id={`${id}-document-help`} className="mt-1 text-xs text-wallet-muted">Puedes dejarlo vacío. Si lo indicas, usa 11 o 14 dígitos del titular del PIX.</p></div>}
    </>}
    <Button type="submit" disabled={!currentLimits} className="h-12 w-full">{busy?"Verificando destinatario…":"Verificar destinatario"}</Button>
   </fieldset>
  </form>}
  {operation&&hasConfirmation&&<BankPaymentConfirmation open={receiptOpen} operation={operation} triggerRef={receiptTrigger} txHash={submittedHash??operation.txHash} payment={statusPayment} receipt={receipt} busy={busy} error={error} historyLoading={historyLoading} historyError={historyError} onRefresh={refresh} onRetryReceipt={retryReceipt} onNew={fresh} onClose={()=>setReceiptOpen(false)}/>}
 </div>;
}
function documentHidden(){return typeof window!=="undefined"&&window.document.visibilityState==="hidden";}
export function StellarSpendPanel({collectionsEnabled=false}:{collectionsEnabled?:boolean}){
 const {wallet,status,trustlineReady,refreshUsdcBalance}=useStellarWallet();
 const [mode,setMode]=useState<"bank"|"collection">("bank"),id=useId();
 if(!wallet||status!=="ready")return <p className="text-sm text-wallet-muted">Prepara tu cuenta USDC para consultar pagos bancarios.</p>;
 const collection=collectionsEnabled&&mode==="collection";
 return <div className="space-y-5">
  {collectionsEnabled&&<fieldset className="border-b border-wallet-border pb-4 text-wallet-ink"><legend className="text-sm font-semibold">Qué quieres pagar</legend><div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
   <label className="flex min-h-12 items-center gap-2"><input type="radio" name={`${id}-mode`} checked={!collection} onChange={()=>setMode("bank")} className="h-5 w-5 accent-wallet-brand"/>A una cuenta bancaria</label>
   <label className="flex min-h-12 items-center gap-2"><input type="radio" name={`${id}-mode`} checked={collection} onChange={()=>setMode("collection")} className="h-5 w-5 accent-wallet-brand"/>Un cobro con QR</label>
  </div></fieldset>}
  {/* Keep bank progress mounted when reviewing a collection; switching must not discard an existing payment. */}
  <div hidden={collection}>{trustlineReady?<BankPaymentFlow key={`${CAVOS_NETWORK}:${wallet.address}`} wallet={wallet} onBalance={refreshUsdcBalance}/>:<p className="text-sm text-wallet-muted">Prepara tu cuenta USDC para consultar pagos bancarios.</p>}</div>
  {collection&&<Suspense fallback={<p role="status" className="text-sm text-wallet-muted">Cargando lectura del cobro…</p>}><PayerCollectionFlow key={`${CAVOS_NETWORK}:${wallet.address}`} wallet={wallet} network={CAVOS_NETWORK}/></Suspense>}
 </div>;
}
