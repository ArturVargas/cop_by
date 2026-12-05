import { SPEI_MONTHLY_LIMIT } from "./spei";
import type { FiatCurrency } from "./ramp/types";
export type TucopPayLimits={currency:FiatCurrency;minimum:string;maximum?:string};
function minorUnits(value:string):bigint|null {
 const amount=value.replace(",",".");if(amount.length>48||!/^\d+(?:\.\d{1,2})?$/.test(amount))return null;
 const [whole,fraction=""]=amount.split(".");const units=BigInt(whole)*100n+BigInt(fraction.padEnd(2,"0"));return units<=9223372036854775807n?units:null;
}
export function formatTucopAmount(value:string,currency:FiatCurrency):string {
 const [whole,fraction=""]=value.split(".");return `${BigInt(whole).toLocaleString("es-CO")}${currency==="COP"&&!/[1-9]/.test(fraction)?"":","+fraction.padEnd(2,"0")} ${currency}`;
}
export function tucopAmountError(value:string,currency:FiatCurrency,limits:TucopPayLimits|null):string|null {
 const amount=minorUnits(value);if(amount===null||amount<=0n)return "Indica un monto mayor a cero, con hasta dos decimales.";
 if(currency==="COP"&&amount%100n!==0n)return "Usa pesos colombianos enteros.";
 if(!limits||limits.currency!==currency)return "Consulta los límites de pago antes de continuar.";
 const minimum=minorUnits(limits.minimum),maximum=limits.maximum===undefined?null:minorUnits(limits.maximum);
 if(minimum===null||minimum<=0n||limits.maximum!==undefined&&maximum===null)return "No pudimos validar los límites del pago. Reintenta la consulta.";
 if(amount<minimum)return `El mínimo para ${currency==="COP"?"Bre-B":currency==="BRL"?"PIX":"SPEI"} es ${formatTucopAmount(limits.minimum,currency)}.`;
 if(currency==="MXN"&&amount>minorUnits(SPEI_MONTHLY_LIMIT)!)return `El máximo para SPEI es ${formatTucopAmount(SPEI_MONTHLY_LIMIT,currency)} al mes.`;
 if(maximum!==null&&amount>maximum)return `El máximo por pago es ${formatTucopAmount(limits.maximum!,currency)}.`;
 return null;
}
