import { SPEI_MONTHLY_LIMIT, type SpeiQuota } from "@/lib/spei";
import { amountToUnits, unitsToAmount } from "./domain";
import { RampError } from "./errors";
import type { QuoteRequest, RampOperation, RampRepository } from "./types";

export const SPEI_LIMIT_CENTS=amountToUnits(SPEI_MONTHLY_LIMIT,2);
export function speiMonth(at=Date.now()):string{return new Date(at).toISOString().slice(0,7);}
export function isSpei(request:QuoteRequest){return request.provider==="tucop"&&request.currency==="MXN";}
export function speiBudget(operation:RampOperation):{cents:string;month:string|null;reserved:0|1}{
  if(!isSpei(operation.request))return {cents:"0",month:null,reserved:0};
  const reserved=!["failed","expired","refunded"].includes(operation.state)&&(!!operation.fundingAttempt||["funding_reported","processing","paid"].includes(operation.state));
  return {cents:amountToUnits(operation.request.amount,2).toString(),month:speiMonth(Date.parse(operation.acceptedAt??operation.createdAt)),reserved:reserved?1:0};
}
export function speiQuotaFromCents(month:string,used:bigint,reserved:bigint):SpeiQuota {
  const remaining=SPEI_LIMIT_CENTS-used-reserved;
  return {month,limit:SPEI_MONTHLY_LIMIT,used:unitsToAmount(used,2),reserved:unitsToAmount(reserved,2),remaining:unitsToAmount(remaining>0n?remaining:0n,2)};
}
export function speiLimitError(remaining:string){return new RampError("SPEI_MONTHLY_LIMIT",`El límite mensual SPEI es ${SPEI_MONTHLY_LIMIT} MXN. Disponible: ${remaining} MXN.`,422);}
export async function assertSpeiQuota(repository:RampRepository,customer:string,request:QuoteRequest,at=Date.now()):Promise<void>{
  if(!isSpei(request))return;
  const quota=await repository.speiQuota(customer,at);
  if(amountToUnits(request.amount,2)>amountToUnits(quota.remaining,2))throw speiLimitError(quota.remaining);
}
