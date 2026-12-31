"use client";
import { useWalletClient } from "./wallet-client";

import { lazy, Suspense, useEffect, useId, useState } from "react";
import Link from "next/link";
import { History, Eye, EyeOff, RefreshCw } from "lucide-react";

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
  const {
    configured,
    status,
    address,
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
  const client = useWalletClient();
  const [tab, setTab] = useState<HomeTab>(!client || client.send ? "enviar" : client.receive ? "recibir" : "gastar");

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
        <h1 className="text-2xl font-bold text-wallet-ink">La cuenta no está disponible</h1>
        <p className="text-sm text-wallet-muted">
          Intenta entrar de nuevo más tarde.</p>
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
        <p>Usa tu correo electrónico para crear tu cuenta o volver a entrar.</p>
        <img src="/landing/barrio-copby.webp" width="1983" height="793" alt="" />
        {authError && (
          <p
            className="rounded-[8px] border border-wallet-negative-border bg-wallet-negative-soft px-3 py-2 text-sm text-wallet-negative"
            role="alert"
          >
            No pudimos iniciar sesión. Vuelve a intentarlo.
          </p>
        )}
        <Button
          className="h-12 w-full rounded-[8px] bg-wallet-brand text-base font-semibold text-wallet-on-brand hover:bg-wallet-brand-hover"
          onClick={openModal}
        >
          {client ? "Volver a entrar con mi correo" : "Continuar con correo o Apple"}
        </Button>
        {!client && <><Button variant="outline" className="w-full min-h-12" onClick={() => void login("google").catch(() => undefined)}>
          Continuar con Google
        </Button>
        <a href="https://copby.money/empezar">Cambiar de cuenta</a></>}
        {CAVOS_NETWORK === "testnet" && <small>Fondos de prueba</small>}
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
          {client ? "Volver a entrar con mi correo" : "Continuar con correo o Apple"}
        </Button>
        {!client && <><Button variant="outline" className="w-full min-h-12" onClick={() => void login("google").catch(() => undefined)}>
          Continuar con Google
        </Button>
        <a href="https://copby.money/empezar">Cambiar de cuenta</a></>}
        {CAVOS_NETWORK === "testnet" && <small>Fondos de prueba</small>}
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
            <h1>{balanceError ? "Último saldo confirmado" : "Saldo disponible"}</h1>
            <button type="button" aria-label={masked ? "Mostrar saldo" : "Ocultar saldo"} onClick={()=>setMasked(!masked)}>
              {masked ? <EyeOff size={18}/> : <Eye size={18}/>}
            </button>
            <button className="ml-auto" type="button" aria-label={refreshing ? "Actualizando" : "Actualizar saldo"} onClick={()=>void onRefresh()} disabled={refreshing} aria-busy={refreshing}>
              <RefreshCw size={17} className={refreshing ? "motion-safe:animate-spin" : ""}/>
            </button>
          </div>
          <p className={`cash-amount ${!masked && formatUsdc(usdcBalance).length > 9 ? "cash-precise" : ""}`} aria-live="polite">
            <span>{masked ? "••••••" : usdcBalance === null ? "—" : "$ " + formatUsdc(usdcBalance)}</span> <small>USD</small>
          </p>
          <div className="cash-line cash-account">
            <span>Dólares digitales</span>
            {CAVOS_NETWORK === "testnet" && <span>Fondos de prueba</span>}
          </div>
        </div>
        {balanceError && <p className="mt-3 text-sm text-wallet-negative" role="alert">{balanceError}{usdcBalance !== null ? " Mostramos el último saldo confirmado." : ""}</p>}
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
        <HomeTabs active={tab} onChange={setTab} id={tabsBaseId} />
        {status === "ready" && <Link className="cash-history" href="/activity"><History size={20} aria-hidden="true"/>Actividad</Link>}
      </div>
      {(!client || client.receive) && <HomeTabPanel tab="recibir" active={tab} baseId={tabsBaseId}>
        {address && <Suspense fallback={<p className="text-sm text-wallet-muted" role="status">Cargando tu cuenta para recibir…</p>}><StellarReceivePanel key={address} address={address} copyStatus={copyStatus} onCopy={() => void copyAddress()} /></Suspense>}
      </HomeTabPanel>}

      {(!client || client.send) && <HomeTabPanel tab="enviar" active={tab} baseId={tabsBaseId}>
        <Suspense fallback={<p className="text-sm text-wallet-muted" role="status">Cargando formulario de envío…</p>}><SendUsdcPanel key={address} /></Suspense>
      </HomeTabPanel>}

      {(!client || client.currencies.length > 0) && <HomeTabPanel tab="gastar" active={tab} baseId={tabsBaseId}>
        <Suspense fallback={<p className="text-sm text-wallet-muted" role="status">Cargando pagos bancarios…</p>}><StellarSpendPanel key={address} masked={masked} refreshing={refreshing} onReceive={()=>setTab("recibir")} /></Suspense>
      </HomeTabPanel>}
    </div>
  );
}
