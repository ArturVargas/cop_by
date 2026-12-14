import {grossCollection} from "./escrow-terms";
import {amountToUnits,unitsToAmount} from "../ramp/domain";

export const MARKET_MAX_AGE_MS=120_000;
export const PREVIEW_LIFETIME_MS=60_000;
const MAX_UNITS=9_223_372_036_854_775_807n;
export type MarketReference={source:"coingecko";pair:"USDC/MXN";mxnPerUsdc:string;observedAt:number;fetchedAt:number;expiresAt:number};
export type CollectionPreview={kind:"reference_only";merchantMxn:string;merchantUsdc:string;externalFeesUsdc:string;copbyFeeUsdc:"0";totalUsdc:string;expiresAt:number;rate:MarketReference};

/** CoinGecko request must use precision=8 and include_last_updated_at=true. */
export function parseMarketReference(body:unknown,now:number):MarketReference{
 const coin=(body as {"usd-coin"?:{mxn?:unknown;last_updated_at?:unknown}}|null)?.["usd-coin"];
 if(!Number.isSafeInteger(now)||!coin||typeof coin.mxn!=="number"||!Number.isFinite(coin.mxn)||typeof coin.last_updated_at!=="number"||!Number.isSafeInteger(coin.last_updated_at))throw new Error("Invalid market reference");
 const mxnPerUsdc=coin.mxn.toString(),observedAt=coin.last_updated_at*1000;
 if(amountToUnits(mxnPerUsdc,8)<=0n||observedAt>now+5000||observedAt<=now-MARKET_MAX_AGE_MS)throw new Error("Unavailable or stale market reference");
 return {source:"coingecko",pair:"USDC/MXN",mxnPerUsdc,observedAt,fetchedAt:now,expiresAt:Math.min(now+PREVIEW_LIFETIME_MS,observedAt+MARKET_MAX_AGE_MS)};
}

/** Internal reference preview only. Actual accepted settlement quotes stay server-owned. */
export function previewCollection(input:{mxnAmount:string;rate:MarketReference;feesUsdc:string[]},now:number):CollectionPreview{
 const {rate}=input;
 if(!rate||rate.source!=="coingecko"||rate.pair!=="USDC/MXN"||!Number.isSafeInteger(now)||![rate.observedAt,rate.fetchedAt,rate.expiresAt].every(Number.isSafeInteger)||rate.fetchedAt>now+5000||rate.observedAt>rate.fetchedAt+5000||rate.observedAt<=now-MARKET_MAX_AGE_MS||rate.expiresAt!==Math.min(rate.fetchedAt+PREVIEW_LIFETIME_MS,rate.observedAt+MARKET_MAX_AGE_MS)||now>=rate.expiresAt)throw new Error("Expired or invalid market reference");
 const centavos=amountToUnits(input.mxnAmount,2),rateUnits=amountToUnits(rate.mxnPerUsdc,8);
 if(centavos<=0n||rateUnits<=0n||!Array.isArray(input.feesUsdc)||input.feesUsdc.length>32)throw new Error("Invalid collection amount or fees");
 const numerator=centavos*10_000_000n*100_000_000n,denominator=100n*rateUnits;
 const merchantUnits=(numerator+denominator-1n)/denominator;
 const feeUnits=input.feesUsdc.reduce((sum,value)=>sum+amountToUnits(value,7),0n),total=merchantUnits+feeUnits;
 if(total>MAX_UNITS)throw new Error("Collection total exceeds supported precision");
 return {kind:"reference_only",merchantMxn:unitsToAmount(centavos,2),merchantUsdc:unitsToAmount(merchantUnits,7),externalFeesUsdc:unitsToAmount(feeUnits,7),copbyFeeUsdc:"0",totalUsdc:unitsToAmount(total,7),expiresAt:rate.expiresAt,rate:{...rate}};
}

export function collectionAmounts(mxnCents:string,rate:MarketReference,operatorFeeBps:number,now:number){
  const preview=previewCollection({mxnAmount:unitsToAmount(BigInt(mxnCents),2),rate,feesUsdc:[]},now);
  const principal=amountToUnits(preview.merchantUsdc,7);
  const bankFee=principal*BigInt(operatorFeeBps)/10000n;
  return {principal,bankFee,charge:grossCollection(principal+bankFee)};
}
