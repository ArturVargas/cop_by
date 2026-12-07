export type PixCode={merchantName:string;amount:string|null;reference:string|null};
export type PixInput={key:string;code:PixCode|null;error:string|null};
function fields(value:string):Map<string,string> {
 const result=new Map<string,string>();
 for(let offset=0;offset<value.length;){
  const header=value.slice(offset,offset+4);
  if(!/^\d{4}$/.test(header))throw new Error();
  const id=header.slice(0,2),length=Number(header.slice(2)),end=offset+4+length;
  if(!length||end>value.length||result.has(id))throw new Error();
  result.set(id,value.slice(offset+4,end));offset=end;
 }
 return result;
}
function checksum(value:string):string {
 let crc=0xffff;
 for(const byte of new TextEncoder().encode(value)){
  crc^=byte<<8;
  for(let bit=0;bit<8;bit++)crc=((crc&0x8000)?(crc<<1)^0x1021:crc<<1)&0xffff;
 }
 return crc.toString(16).padStart(4,"0").toUpperCase();
}
export function parsePixInput(value:string):PixInput {
 const input=value.trim();
 const plainEmail=/^[^\s@]+@[^\s@]+\.[a-z]{2,63}$/i.test(input);
 if(plainEmail||!input.includes("br.gov.bcb.pix")&&(!input.startsWith("000201")||/^\d{11}(?:\d{3})?$/.test(input)))return {key:input,code:null,error:null};
 const invalid=(error="El código PIX está incompleto o dañado. Vuelve a copiarlo o usa la llave PIX."):PixInput=>({key:"",code:null,error});
 try{
  if(input.length>2048||/[\x00-\x1f\x7f]/.test(input))return invalid();
  const data=fields(input),crc=data.get("63");
  if(!/6304[0-9a-f]{4}$/i.test(input)||!crc||checksum(input.slice(0,-4))!==crc.toUpperCase())return invalid();
  if(data.get("00")!=="01"||data.get("53")!=="986"||data.get("58")!=="BR")return invalid("Este código no corresponde a un pago PIX en BRL. Usa la llave PIX del destinatario.");
  const accounts=[...data].filter(([id])=>Number(id)>=26&&Number(id)<=51).map(([,value])=>fields(value)).filter(account=>account.get("00")==="br.gov.bcb.pix");
  if(accounts.length!==1)return invalid();
  const account=accounts[0],key=account.get("01"),merchantName=data.get("59"),city=data.get("60");
  if(data.get("01")==="12"||account.has("25"))return invalid("Este código PIX es dinámico. Solicita la llave PIX del destinatario para pagar aquí.");
  if(account.has("03")||[...data.keys()].some(id=>Number(id)>=80)||["55","56","57"].some(id=>data.has(id)))return invalid("Este código incluye condiciones que no podemos procesar. Solicita una llave PIX para un pago simple.");
  if(!key||key.length>77||key.trim()!==key||!merchantName||merchantName.length>25||!city||city.length>15||!/^[0-9]{4}$/.test(data.get("52")??""))return invalid();
  const amount=data.get("54")??null;
  if(amount!==null&&(!/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/.test(amount)||!/[1-9]/.test(amount)))return invalid("El monto del código PIX no es válido. Solicita un código nuevo.");
  const reference=fields(data.get("62")??"").get("05");
  if(!reference||reference!=="***"&&!/^[a-zA-Z0-9]{1,25}$/.test(reference))return invalid();
  return {key,code:{merchantName,amount,reference:reference==="***"?null:reference},error:null};
 }catch{return invalid();}
}
