import {headers} from "next/headers";
import {notFound} from "next/navigation";
import {CollectionOperator} from "@/components/collections/collection-operator";
import {collectionPaymentConfig} from "@/lib/collections/payment-service";
export const dynamic="force-dynamic";
export const metadata={title:"Operador · COP By",robots:{index:false,follow:false}};
export default async function OperatorPage(){
 const host=(await headers()).get("host");
 const origin=host==="localhost:3000"?`http://${host}`:`https://${host}`;
 let address:string;
 try{address=collectionPaymentConfig(process.env,origin).operatorAccount;}catch{notFound();}
 return <CollectionOperator address={address}/>;
}
