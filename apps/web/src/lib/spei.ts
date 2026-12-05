export const SPEI_MONTHLY_LIMIT="35000";
export type SpeiQuota={month:string;limit:string;used:string;reserved:string;remaining:string};

export function normalizeClabe(value:string):string{return value.replace(/\s/g,"");}
export function isValidClabe(value:string):boolean {
 const clabe=normalizeClabe(value);if(!/^\d{18}$/.test(clabe))return false;
 const weights=[3,7,1];let sum=0;for(let i=0;i<17;i++)sum+=(Number(clabe[i])*weights[i%3])%10;
 return (10-sum%10)%10===Number(clabe[17]);
}
