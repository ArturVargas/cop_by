import type { RampNetwork,RampState } from "./ramp/types";
export type BankPayment = {id:string;network:RampNetwork;state:RampState;txHash:string;innerHash:string;from:string;to:string;commissionWallet?:string;amount:string;commission:string;total:string;currency:"COP"|"BRL"|"MXN";fiatAmount:string;recipientName?:string;keyMasked?:string;destinationId:string;createdAt:string;memo?:string};
export type BankRecipient = {id:string;currency:"COP"|"BRL"|"MXN";name:string;keyMasked?:string;lastUsedAt:string};
export type BankPaymentHistory = {address:string;network:RampNetwork;payments:BankPayment[];recipients:BankRecipient[]};
