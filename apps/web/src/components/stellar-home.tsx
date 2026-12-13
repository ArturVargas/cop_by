"use client";

import { lazy, Suspense, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { takeCollectionReturn } from "@/lib/collections/auth-return";
import { CollectionClient } from "@/lib/collection-client";
import { Check, Copy, History, Eye, EyeOff, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  HomeTabPanel,
  HomeTabs,
  type HomeTab,
} from "@/components/home-tabs";
const StellarReceivePanel = lazy(() => import("@/components/stellar-receive").then((module) => ({ default: module.StellarReceivePanel })));
const StellarSpendPanel = lazy(() => import("@/components/stellar-spend").then((module) => ({ default: module.StellarSpendPanel })));
const SendUsdcPanel = lazy(() => import("@/components/send-usdc-panel").then((module) => ({ default: module.SendUsdcPanel })));
import { formatUsdcAmount } from "@/lib/format-usdc";
import { useStellarWallet } from "@/hooks/use-stellar-wallet";
import { CAVOS_NETWORK } from "@/lib/cavos-config";
import { formatShortStellarGAddress } from "@/lib/stellar-address";
import {
  hasSeenOnboarding,
  markOnboardingSeen,
  OnboardingScreen,
  OPEN_ONBOARDING_EVENT,
} from "@/components/onboarding-screen";

function formatUsdc(balance: string | null) {
  return balance === null ? "—" : formatUsdcAmount(balance);
}

export function StellarHome() {
  const router = useRouter();
  const {
    configured,
    status,
    address,
    usdc,
    usdcBalance,
    balanceError,
    trustlineReady,
    bootstrapping,
    bootstrapError,
    authError,
    openModal,
    login,
    approveDeviceWithPasskey,
    ensureAccountAndTrustline,
    refreshUsdcBalance,
  } = useStellarWallet();

  const tabsBaseId = `stellar-home-${useId().replace(/:/g, "")}`;
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "ok" | "fail">("idle");
  const [masked, setMasked] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState<HomeTab>("enviar");

  const [collectionAccess,setCollectionAccess]=useState<{address:string|null;enabled:boolean;merchant:boolean}>({address:null,enabled:false,merchant:false});
  const collectionsEnabled=collectionAccess.address===address&&collectionAccess.enabled;
  const collectEnabled=collectionsEnabled&&collectionAccess.merchant;
  useEffect(()=>{
    if(!address||status!=="ready")return;
    const client=new CollectionClient();let active=true;
    void client.capability().then(async value=>{
      const enabled=value.enabled&&value.network===CAVOS_NETWORK;
      const merchant=enabled&&await client.restore(address,CAVOS_NETWORK)?!!await client.merchant():false;
      if(active)setCollectionAccess({address,enabled,merchant});
    }).catch(()=>{if(active)setCollectionAccess({address,enabled:false,merchant:false});});
    return()=>{active=false;client.dispose();};
  },[address,status]);
  useEffect(()=>{if(address&&(status==="ready"||status==="undeployed")){const path=takeCollectionReturn(sessionStorage);if(path)router.replace(path);}},[address,status,router]);

  useEffect(() => { setCopyStatus("idle"); }, [address]);

  useEffect(() => {
    if (!hasSeenOnboarding()) setShowOnboarding(true);
    const open = () => setShowOnboarding(true);
    window.addEventListener(OPEN_ONBOARDING_EVENT, open);
    return () => window.removeEventListener(OPEN_ONBOARDING_EVENT, open);
  }, []);

  useEffect(() => {
    if (!bootstrapError && (status === "undeployed" || (status === "ready" && !trustlineReady && !balanceError))) {
      void ensureAccountAndTrustline().catch(() => undefined);
    }
  }, [balanceError, bootstrapError, ensureAccountAndTrustline, status, trustlineReady]);

  const copyAddress = async () => {
    if (!address) return;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("clipboard unavailable");
      }
      await navigator.clipboard.writeText(address);
      setCopyStatus("ok");
    } catch {
      setCopyStatus("fail");
    }
    window.setTimeout(() => setCopyStatus("idle"), 1600);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshUsdcBalance();
    } finally {
      setRefreshing(false);
    }
  };

  if (showOnboarding) {
    return (
      <OnboardingScreen
        onStart={() => {
          markOnboardingSeen();
          setShowOnboarding(false);
        }}
      />
    );
  }

  if (!configured) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-8 sm:max-w-lg">
        <h1 className="text-2xl font-bold text-wallet-ink">Falta configurar Cavos</h1>
        <p className="text-sm text-wallet-muted">
          Crea una app en el dashboard de Cavos, registra el origin local, y define
          `NEXT_PUBLIC_CAVOS_APP_ID` (y opcional `NEXT_PUBLIC_CAVOS_NETWORK=testnet|mainnet`).
        </p>
      </div>
    );
  }

  if (status === "loading") {
    return (
      <div className="mx-auto flex w-full max-w-md items-center justify-center px-4 py-16">
        <p className="text-sm text-wallet-muted" role="status">
          Preparando tu cuenta…
        </p>
      </div>
    );
  }

  if (status === "signed-out") {
    return (
      <div className="cash-intro cash-login">
        <h1>Tu cuenta en<br/><em>dólares digitales.</em></h1>
        <p>Entra con el mismo correo que usaste para crear tu cuenta.</p>
        <img src="/landing/barrio-copby.webp" width="1983" height="793" alt="" />
        {authError && (
          <p
            className="rounded-[8px] border border-wallet-negative-border bg-wallet-negative-soft px-3 py-2 text-sm text-wallet-negative"
            role="alert"
          >
            {authError}
          </p>
        )}
        <Button
          className="h-12 w-full rounded-[8px] bg-wallet-brand text-base font-semibold text-wallet-on-brand hover:bg-wallet-brand-hover"
          onClick={openModal}
        >
          Entrar con correo o Apple
        </Button>
        <Button variant="outline" className="w-full min-h-12" onClick={() => void login("google").catch(() => undefined)}>
          Continuar con Google
        </Button>
        <small>Piloto CoDi · Stellar Testnet · USDC de prueba</small>
      </div>
    );
  }

  if (status === "needs-device-approval" || status === "needs-relogin") {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-10 sm:max-w-lg">
        <h1 className="text-2xl font-bold text-wallet-ink">Confirma que eres tú</h1>
        <p className="text-sm text-wallet-muted">
          Para abrir tu cuenta en este dispositivo, vuelve a iniciar sesión.
        </p>
        {address && (
          <p
            className="rounded-[8px] border border-wallet-border bg-wallet-card px-3 py-2 font-mono text-xs text-wallet-ink"
            title={address}
          >
            {formatShortStellarGAddress(address)}
          </p>
        )}
        <Button
          className="h-12 w-full rounded-[8px] bg-wallet-brand text-base font-semibold text-wallet-on-brand hover:bg-wallet-brand-hover"
          onClick={openModal}
        >
          Entrar con correo o Apple
        </Button>
        <Button variant="outline" className="w-full min-h-12" onClick={() => void login("google").catch(() => undefined)}>
          Continuar con Google
        </Button>
        <small>Piloto CoDi · Stellar Testnet · USDC de prueba</small>
        {status === "needs-device-approval" && approveDeviceWithPasskey && (
          <Button
            variant="outline"
            className="h-12 w-full rounded-[8px]"
            onClick={() => void approveDeviceWithPasskey()}
          >
            Usar clave de acceso
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="cash-home">
      <section className="cash-summary" aria-label="Saldo de la cuenta">
        <div className="cash-balance">
          <svg className="cash-print" viewBox="0 0 220 200" fill="none" aria-hidden="true">
            {Array.from({length:32},(_,i)=><ellipse key={i} cx={179+i*1.4} cy={138-i*.6} rx={105} ry={46+i*1.6} transform={`rotate(${i*3-70} 179 138)`} stroke="currentColor" strokeWidth=".8"/>)}
          </svg>
          <div className="cash-line">
            <h1>{balanceError ? "Último saldo confirmado" : "Dólares digitales"}</h1>
            <button type="button" aria-label={masked ? "Mostrar saldo" : "Ocultar saldo"} onClick={()=>setMasked(!masked)}>
              {masked ? <EyeOff size={18}/> : <Eye size={18}/>}
            </button>
            <button className="ml-auto" type="button" aria-label={refreshing ? "Actualizando" : "Actualizar saldo"} onClick={()=>void onRefresh()} disabled={refreshing} aria-busy={refreshing}>
              <RefreshCw size={17} className={refreshing ? "motion-safe:animate-spin" : ""}/>
            </button>
          </div>
          <p className={`cash-amount ${!masked && formatUsdc(usdcBalance).length > 9 ? "cash-precise" : ""}`} aria-live="polite">
            <span>{masked ? "••••••" : formatUsdc(usdcBalance)}</span> <small>USDC</small>
          </p>
          <div className="cash-line cash-account">
            <button type="button" disabled={!address} onClick={()=>void copyAddress()} aria-label="Copiar dirección de cuenta" title={address ?? undefined}>
              {copyStatus==="ok" ? "Copiado" : copyStatus==="fail" ? "Reintentar" : address ? formatShortStellarGAddress(address) : "—"}
              {copyStatus==="ok" ? <Check size={15}/> : <Copy size={15}/>}
            </button>
            <span>Stellar {CAVOS_NETWORK==="testnet" ? "Testnet · Prueba" : "Mainnet"}</span>
          </div>
        </div>
        {balanceError && <p className="mt-3 text-sm text-wallet-negative" role="alert">{balanceError}{usdcBalance !== null ? " Mostramos el último saldo confirmado." : ""}</p>}
        <p className="sr-only" role="status" aria-live="polite">
          {copyStatus === "ok"
            ? "Direccion copiada"
            : copyStatus === "fail"
              ? "No se pudo copiar la direccion"
              : ""}
        </p>
        {!trustlineReady && (
          <>
            <p className="mt-2 text-xs text-wallet-muted" role="status">
              Preparando cuenta…
            </p>
            {bootstrapError && (
              <p
                className="mt-2 rounded-[8px] border border-wallet-negative-border bg-wallet-negative-soft px-3 py-2 text-xs text-wallet-negative"
                role="alert"
              >
                {bootstrapError}
              </p>
            )}
            <Button
              className="mt-3 h-11 w-full rounded-[8px] bg-wallet-brand text-sm font-semibold text-wallet-on-brand hover:bg-wallet-brand-hover"
              disabled={bootstrapping}
              onClick={() => void ensureAccountAndTrustline().catch(() => undefined)}
            >
              {bootstrapping ? "Preparando…" : "Preparar cuenta"}
            </Button>
          </>
        )}
      </section>
      <div className="cash-tools">
        <HomeTabs active={tab} onChange={setTab} id={tabsBaseId} collectEnabled={status === "ready" && collectEnabled} />
        {status === "ready" && <Link className="cash-history" href="/activity"><History size={20} aria-hidden="true"/>Actividad</Link>}
      </div>
      {status === "ready" && collectionsEnabled && !collectEnabled && (
        <Button asChild variant="outline" className="mb-4 min-h-12 w-full self-start whitespace-normal text-center">
          <Link href="/collections/merchant">Quiero cobrar con COP By en mi negocio</Link>
        </Button>
      )}
      <HomeTabPanel tab="recibir" active={tab} baseId={tabsBaseId}>
        {address && <Suspense fallback={<p className="text-sm text-wallet-muted" role="status">Cargando tu cuenta para recibir…</p>}><StellarReceivePanel key={address} address={address} trustlineReady={trustlineReady} copyStatus={copyStatus} onCopy={() => void copyAddress()} /></Suspense>}
      </HomeTabPanel>

      <HomeTabPanel tab="enviar" active={tab} baseId={tabsBaseId}>
        <Suspense fallback={<p className="text-sm text-wallet-muted" role="status">Cargando formulario de envío…</p>}><SendUsdcPanel key={address} /></Suspense>
      </HomeTabPanel>

      <HomeTabPanel tab="gastar" active={tab} baseId={tabsBaseId}>
        <Suspense fallback={<p className="text-sm text-wallet-muted" role="status">Cargando pagos bancarios…</p>}><StellarSpendPanel key={address} collectionsEnabled={collectionsEnabled} /></Suspense>
      </HomeTabPanel>
    </div>
  );
}
