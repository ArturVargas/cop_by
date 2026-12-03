import { WalletRampClient, type RampSigningWallet, type WalletRampOperation } from "./wallet-ramp-client";
import type { FundingAttempt, RampNetwork } from "./ramp/types";

export type PodsCapability={enabled:boolean;paymentsEnabled:boolean;network:RampNetwork;environment:"production"|"sandbox";reason?:string|null};
export type PodsProfile={kycUserId:string;status:"created"|"provider_pending"|"approved"|"rejected"|"rejected_retryable"|"blocked";brlaEnabled:boolean;verificationLink:string|null;verificationLinkExpiresAt:string|null;sandbox:boolean};
export type PodsLimits={provider:string;currency:"BRL";blocked:boolean;offramp:{remaining:string;remainingGlobalUsd:string}};
export class PodsWalletClient {
 private readonly wallet=new WalletRampClient();
 authenticate(wallet:RampSigningWallet,network:RampNetwork){return this.wallet.authenticate(wallet,network);}
 capability(){return this.wallet.request<PodsCapability>("pods/capabilities");}
 createSession(body:{cpf:string;email:string}){return this.wallet.request<PodsProfile>("pods/kyc/session",body);}
 status(){return this.wallet.request<PodsProfile>("pods/kyc/status");}
 reset(){return this.wallet.request<PodsProfile>("pods/kyc/reset",{});}
 limits(){return this.wallet.request<PodsLimits>("pods/limits");}
 quote(body:{amount:string;pixKey:string;thirdParty:boolean},key:string){return this.wallet.request<WalletRampOperation>("pods/quotes",body,key);}
 findQuote(key:string){return this.wallet.request<WalletRampOperation>("pods/quotes/"+encodeURIComponent(key));}
 operation(id:string){return this.wallet.request<WalletRampOperation>(`pods/operations/${encodeURIComponent(id)}`);}
 accept(id:string){return this.wallet.request<WalletRampOperation>(`pods/operations/${encodeURIComponent(id)}/accept`,{});}
 prepare(op:WalletRampOperation){return this.wallet.request<{transaction:FundingAttempt;operation:WalletRampOperation}>(`pods/operations/${encodeURIComponent(op.id)}/prepare`,{reviewRevision:op.quote!.reviewRevision});}
 report(id:string,hash:string){return this.wallet.request<WalletRampOperation>(`pods/operations/${encodeURIComponent(id)}/funding`,{txHash:hash});}
 reconcile(id:string){return this.wallet.request<WalletRampOperation>(`pods/operations/${encodeURIComponent(id)}/reconcile`,{});}
}
