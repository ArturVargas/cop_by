import { isValidClabe, normalizeClabe } from "../../spei";
import { RampError } from "../../ramp/errors";
import { amountToUnits, unitsToAmount } from "../../ramp/domain";
import { readBytes } from "../../ramp/body";

export type BankInput = { alias:string; name:string; clabe:string; entity:"BUSINESS"|"PERSON"; taxId?:string };
export type BankStatus = "PENDING"|"PROCESSING"|"ACTIVE"|"ERROR";
export type BankResult = { id:string; codiStatus:BankStatus };
export type CanonicalBank = BankInput & BankResult;
type Config = { enabled:boolean; apiKey?:string; fetch?:typeof fetch };
function object(value: unknown): Record<string,unknown> {
  if (!value || typeof value!=="object" || Array.isArray(value)) throw new RampError("PEY_INVALID_RESPONSE","Pey devolvió una respuesta que no pudimos verificar.",502);
  return value as Record<string,unknown>;
}
function text(value: unknown, max: number) { return typeof value==="string" && !!value.trim() && value.length<=max && !/[\u0000-\u001f\u007f]/.test(value); }
export function parseBankInput(input: unknown): BankInput {
  const b=object(input);
  if (Object.keys(b).some(key=>!["alias","name","clabe","entity","taxId"].includes(key)) || !text(b.alias,255) || !text(b.name,255) || typeof b.clabe!=="string" || b.clabe.length>64 || !isValidClabe(b.clabe) || typeof b.entity!=="string" || !["BUSINESS","PERSON"].includes(b.entity)) throw new RampError("INVALID_BANK_ACCOUNT","Revisa el titular, la CLABE y el tipo de cuenta.");
  if (b.taxId!==undefined && typeof b.taxId!=="string") throw new RampError("INVALID_RFC","Revisa el RFC del titular.");
  const taxId=(b.taxId as string|undefined)?.trim().toUpperCase();
  if (taxId && (taxId.length!==(b.entity==="BUSINESS"?12:13) || !/^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/.test(taxId))) throw new RampError("INVALID_RFC","Revisa el RFC del titular.");
  return {alias:(b.alias as string).trim(),name:(b.name as string).trim(),clabe:normalizeClabe(b.clabe),entity:b.entity as BankInput["entity"],...(taxId?{taxId}:{})};
}
function bankResult(value: unknown): BankResult {
  const b=object(value);
  if (typeof b.id!=="string" || !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(b.id) || typeof b.codiStatus!=="string" || !["PENDING","PROCESSING","ACTIVE","ERROR"].includes(b.codiStatus)) throw new RampError("PEY_INVALID_RESPONSE","No pudimos verificar el estado de la cuenta CoDi.",502);
  return {id:b.id,codiStatus:b.codiStatus as BankStatus};
}
export function peyMxnAmount(cents: string) {
  if (!/^\d{1,16}$/.test(cents) || BigInt(cents)<=0n) throw new RampError("INVALID_AMOUNT","El monto supera la precisión admitida por Pey.");
  const amount=Number(unitsToAmount(BigInt(cents),2));
  if (!Number.isSafeInteger(Number(cents)) || amountToUnits(String(amount),2)!==BigInt(cents)) throw new RampError("INVALID_AMOUNT","El monto supera la precisión admitida por Pey.");
  return amount;
}
export class PeyClient {
  constructor(private readonly config: Config) {}
  assertConfigured() {
    if (!this.config.enabled || !this.config.apiKey?.trim()) throw new RampError("PEY_DISABLED","La conexión con Pey todavía no está habilitada.",503);
  }
  private async request(path: string, body?: unknown): Promise<unknown> {
    this.assertConfigured();
    let response: Response;
    try {
      response=await (this.config.fetch ?? fetch)(`https://api.pey.mx${path}`,{method:body===undefined?"GET":"POST",headers:{Authorization:`Bearer ${this.config.apiKey}`,...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15_000)});
    } catch { throw new RampError("PEY_RESULT_UNKNOWN","No pudimos confirmar la respuesta de Pey. Revisa el estado antes de reintentar.",502); }
    let data: Record<string,unknown>;
    try { data=object(JSON.parse(new TextDecoder().decode(await readBytes(response,131_072)))); }
    catch { throw new RampError("PEY_INVALID_RESPONSE","Pey devolvió una respuesta que no pudimos verificar.",502); }
    if (!response.ok) {
      const error=data.error && typeof data.error==="object" ? data.error as Record<string,unknown> : {};
      const id=typeof error.requestId==="string" && /^[A-Za-z\d_+/=-]{1,128}$/.test(error.requestId) ? ` Referencia: ${error.requestId}.` : "";
      throw new RampError(response.status===400||response.status===401||response.status===403||response.status===404?"PEY_REQUEST_REJECTED":"PEY_RESULT_UNKNOWN",`Pey no pudo completar la solicitud.${id}`,response.status>=500?502:422);
    }
    return data;
  }
  async registerBank(input: BankInput): Promise<BankResult> { return bankResult(await this.request("/bank-account",parseBankInput(input))); }
  async bank(id: string): Promise<CanonicalBank> {
    if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) throw new RampError("INVALID_BANK_ACCOUNT","Cuenta CoDi no válida.");
    const b=object(await this.request(`/bank-account/${id}`)), result=bankResult(b);
    if (result.id!==id) throw new RampError("PEY_INVALID_RESPONSE","La respuesta no corresponde a la cuenta del comercio.",502);
    try { return {...parseBankInput({alias:b.alias,name:b.name,clabe:b.clabe,entity:b.entity,...(b.taxId===undefined?{}:{taxId:b.taxId})}),...result}; }
    catch { throw new RampError("PEY_INVALID_RESPONSE","No pudimos verificar los datos de la cuenta CoDi.",502); }
  }
  async hasQrTransactions(id: string) {
    if(!/^[a-z\d_-]{1,128}$/i.test(id))throw new RampError("INVALID_CODI_QR","No podemos consultar el QR anterior.",409);
    const result=object(await this.request(`/transaction/codi/qr/${id}`));
    if(!Array.isArray(result.items)||result.nextToken!=null&&typeof result.nextToken!=="string")throw new RampError("PEY_INVALID_RESPONSE","No pudimos verificar los movimientos del QR anterior.",502);
    return result.items.length>0||!!result.nextToken;
  }
  // Omission is supported by Pey for its API-key-linked account; merchant orders always pass an explicit verified account.
  async createQr(input: {bankAccountId?:string;mxnCents:string;concept:string;expiration:number;orderId:string}): Promise<{id:string;qrString:string}> {
    if (input.bankAccountId!==undefined && (typeof input.bankAccountId!=="string" || !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(input.bankAccountId)) || typeof input.mxnCents!=="string" || !/^\d{1,16}$/.test(input.mxnCents) || BigInt(input.mxnCents)<=0n || !text(input.concept,40) || !Number.isSafeInteger(input.expiration) || input.expiration<360 || !text(input.orderId,100)) throw new RampError("INVALID_CODI_QR","Revisa el monto, concepto y vigencia del cobro CoDi.");
    const amount=peyMxnAmount(input.mxnCents);
    const b=object(await this.request("/codi/qr",{amount,concept:input.concept,expiration:input.expiration,generateImage:false,...(input.bankAccountId===undefined?{}:{bankAccountId:input.bankAccountId}),metadata:{orderId:input.orderId}}));
    if (!text(b.id,128) || typeof b.qrString!=="string" || !b.qrString || Buffer.byteLength(b.qrString)>8192) throw new RampError("PEY_INVALID_RESPONSE","No pudimos verificar el QR de CoDi.",502);
    return {id:b.id as string,qrString:b.qrString};
  }
}
