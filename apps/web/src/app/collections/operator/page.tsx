import {headers} from "next/headers";
import {notFound} from "next/navigation";
import {CollectionOperator} from "@/components/collections/collection-operator";
export const dynamic="force-dynamic";
export const metadata={title:"Operador · COP By",robots:{index:false,follow:false}};
export default async function OperatorPage(){
 if(process.env.NODE_ENV!=="development"||process.env.NEXT_PUBLIC_CAVOS_NETWORK!=="testnet"||process.env.COLLECTION_PAYMENTS_TESTNET_ENABLED!=="true"||(await headers()).get("host")!=="localhost:3000")notFound();
 return <CollectionOperator address={process.env.COLLECTION_OPERATOR_CAVOS_WALLET??process.env.ESCROW_TESTNET_PAYER??""}/>;
}
