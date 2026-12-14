import {CollectionWorkspace} from "@/components/collections/collection-workspace";
export const dynamic="force-dynamic";
export const metadata={title:"Mi comercio · COP By",robots:{index:false,follow:false}};
export default function MerchantPage(){return <CollectionWorkspace guestEnabled={process.env.COLLECTION_GUEST_DEMO==="true"} kind="merchant"/>;}
