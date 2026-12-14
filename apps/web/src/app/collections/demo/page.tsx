import {notFound} from "next/navigation";
import {GuestCheckout} from "@/components/collections/guest-checkout";

export const dynamic="force-dynamic";
export const metadata={title:"Probar un cobro · COP By",robots:{index:false,follow:false}};

export default function GuestPage(){
  if(process.env.NEXT_PUBLIC_CAVOS_NETWORK!=="testnet"||process.env.COLLECTION_GUEST_DEMO!=="true")notFound();
  return <GuestCheckout/>;
}
