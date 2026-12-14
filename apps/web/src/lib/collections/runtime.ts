import { getCloudflareContext } from "@opennextjs/cloudflare";
import { RampCodec } from "../ramp/codec";
import { RampError } from "../ramp/errors";
import type { RampDatabase } from "../ramp/repository";
import { D1ChallengeStore, WalletSessions } from "../ramp/wallet-session";
import { D1CollectionRepository } from "./repository";
import { CollectionService } from "./service";
import { CollectionQrService } from "./qr";
import { PeyClient } from "./pey/client";
import { EscrowProbeRepository } from "./escrow-probe-repository";
import { EscrowProbeService } from "./escrow-probe-service";
import { CollectionPaymentRepository } from "./payment-repository";
import { CollectionPayments, collectionPaymentConfig, collectionMarketReference } from "./payment-service";
import { probeConfig } from "./escrow-probe";
import { recordPeyPayment } from "./pey/webhook";

export type CollectionRuntime = { sessions: WalletSessions; service: CollectionService; qr:CollectionQrService; probe?:()=>EscrowProbeService; payments?:()=>CollectionPayments; recordPeyPayment?:(event:Parameters<typeof recordPeyPayment>[0])=>Promise<void> };
export async function createCollectionRuntime(env: Record<string,string|undefined>, database?: RampDatabase): Promise<CollectionRuntime> {
  if (!database) {
    try { const context = await getCloudflareContext({ async: true }); database = (context.env as unknown as { RAMP_DB?: RampDatabase }).RAMP_DB; } catch { /* Explicit local binding required outside Cloudflare. */ }
  }
  if (!database || !env.RAMP_ENCRYPTION_KEY || !env.NEXT_PUBLIC_CAVOS_APP_ID || !env.NEXT_PUBLIC_CAVOS_ENVIRONMENT) throw new RampError("COLLECTIONS_NOT_CONFIGURED", "Falta configurar el backend de cobros.", 503);
  const codec = new RampCodec(env.RAMP_ENCRYPTION_KEY);
  const origin = new URL(env.RAMP_WEB_ORIGIN ?? env.NEXT_PUBLIC_CAVOS_REDIRECT_URI ?? "http://localhost:3000/").origin;
  const sessions = new WalletSessions(new D1ChallengeStore(database,codec),codec,{ origin, network: "testnet", appId: env.NEXT_PUBLIC_CAVOS_APP_ID, environment: env.NEXT_PUBLIC_CAVOS_ENVIRONMENT });
  const repository=new D1CollectionRepository(database,codec), service=new CollectionService(repository,codec,Date.now,env.COLLECTION_AUTO_MXN_TESTNET_ENABLED==="true");
  const pey=new PeyClient({enabled:env.PEY_COLLECTIONS_ENABLED==="true",apiKey:env.PEY_API_KEY});
  const qr=new CollectionQrService(repository,service,codec,pey);
  const payments=new CollectionPaymentRepository(database,codec,repository);
  return { sessions, service, qr, recordPeyPayment:event=>recordPeyPayment(event,payments,repository),payments:()=>new CollectionPayments(payments,repository,qr,collectionPaymentConfig(env,origin),()=>collectionMarketReference(env.COIN_GECKO_API_KEY)), probe:()=>new EscrowProbeService(new EscrowProbeRepository(database!,codec),probeConfig(env,origin)) };
}
