import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { EscrowTestnet } from "@/components/collections/escrow-testnet";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Prueba escrow Testnet · COP By",robots:{index:false,follow:false}};
export default async function EscrowTestnetPage(){
 if(process.env.NODE_ENV!=="development"||process.env.NEXT_PUBLIC_CAVOS_NETWORK!=="testnet"||process.env.ESCROW_TESTNET_ENABLED!=="true"||(await headers()).get("host")!=="localhost:3000")notFound();
 return <EscrowTestnet payer={process.env.ESCROW_TESTNET_PAYER??""} operator={process.env.ESCROW_TESTNET_OPERATOR??""}/>;
}
