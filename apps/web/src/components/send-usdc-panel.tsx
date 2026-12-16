"use client";

import { lazy, Suspense, FormEvent, useEffect, useId, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
const StellarReceipt = lazy(() => import("@/components/stellar-receipt").then((module) => ({ default: module.StellarReceipt })));
import type { StellarReceiptData } from "@/components/shareable-receipt";
import { useStellarWallet } from "@/hooks/use-stellar-wallet";
import { formatUsdcAmount, formatUsdcInputAmount, normalizeUsdcInput, displayUsdcInput, groupSpace, parseUsdcPaste } from "@/lib/format-usdc";
import { CAVOS_NETWORK } from "@/lib/cavos-config";
import {
  getSavedRecipients,
  removeSavedRecipient,
  saveSavedRecipient,
  type SavedRecipient,
} from "@/lib/saved-recipients";
import {
  MEMO_TEXT_MAX_BYTES,
  normalizeMemoText,
  sendUsdc,
  prepareUsdcSend,
  usdcToStroops,
  type PreparedUsdcSend,
} from "@/lib/send-usdc";
import {
  formatShortStellarGAddress,
  isStellarGAddress,
  normalizeStellarGAddress,
} from "@/lib/stellar-address";

type SendStep = "form" | "preparing" | "confirm" | "sending" | "done" | "error";

function humanizeSendError(message: string) {
  const lower = message.toLowerCase();
  if (lower.includes("quote_expired") || lower.includes("path_moved") || lower.includes("re-quote")) return "El costo cambió o venció. Pulsa Continuar para revisarlo antes de confirmar.";
  if (lower.includes("trustline") || lower.includes("op_no_trust")) return "El destinatario necesita habilitar USDC en su cuenta. Pídele que lo revise antes de reintentar.";
  if (lower.includes("underfunded") || lower.includes("balance")) return "No tienes saldo suficiente para cubrir el envío y su costo.";
  if (lower.includes("reject") || lower.includes("denied")) return "No se autorizó la firma. Puedes revisar el envío e intentarlo de nuevo.";
  if (lower.includes("no_path") || lower.includes("path")) return "No pudimos calcular el costo del envío. Reintenta más tarde.";
  if (lower.includes("bootstrap_busy")) return "La red está ocupada preparando cuentas. Reintenta en unos segundos.";
  if (/^(No pudimos|Saldo insuficiente|Revisa la cuenta|La cuenta cambió|El monto|Usa un monto|Con memo|El memo)/.test(message)) return message;
  return "No pudimos confirmar el resultado. Revisa tu historial antes de intentar otro envío.";
}

export function SendUsdcPanel() {
  const {
    status,
    address,
    usdcBalance,
    balanceError,
    trustlineReady,
    wallet,
    refreshUsdcBalance,
  } = useStellarWallet();

  const formId = useId().replace(/:/g, "");
  const amountId = `${formId}-amount`;
  const destId = `${formId}-dest`;
  const aliasId = `${formId}-alias`;
  const memoId = `${formId}-memo`;
  const amountErrorId = `${formId}-amount-error`;
  const destErrorId = `${formId}-dest-error`;
  const memoHintId = `${formId}-memo-hint`;
  const memoErrorId = `${formId}-memo-error`;
  const formErrorId = `${formId}-form-error`;

  const [destination, setDestination] = useState("");
  const [alias, setAlias] = useState("");
  const [amount, setAmount] = useState("");
  const [pasteError, setPasteError] = useState(false);
  const displayedAmount = displayUsdcInput(amount);

  function updateAmount(input: HTMLInputElement, next: string, position: number) {
    setPasteError(false);
    setError(null);
    setAmount(next);
    // Keep the caret next to the edited digit when grouping changes.
    const display = displayUsdcInput(next);
    let caret = 0;
    for (let remaining = position; remaining > 0 && caret < display.length; caret++) {
      if (display[caret] !== groupSpace) remaining--;
    }
    queueMicrotask(() => {
      if (input.value === display) input.setSelectionRange(caret, caret);
    });
  }
  const [memo, setMemo] = useState("");
  const [step, setStep] = useState<SendStep>("form");
  const [plan, setPlan] = useState<PreparedUsdcSend | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<StellarReceiptData | null>(null);
  const [recipients, setRecipients] = useState<SavedRecipient[]>([]);
  const [amountTouched, setAmountTouched] = useState(false);
  const [destTouched, setDestTouched] = useState(false);
  const [memoTouched, setMemoTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    setRecipients(getSavedRecipients());
  }, []);

  const normalizedDest = useMemo(
    () => (destination ? normalizeStellarGAddress(destination) : ""),
    [destination]
  );


  const balanceNumber = usdcBalance === null ? NaN : Number(usdcBalance);
  const amountError = (() => {
    if (pasteError) return "Revisa el monto. Escribe los miles sin separador, por ejemplo 1000 o 1000,50.";
    if (!amount.trim()) return "Ingresa un monto.";
    const amountNumber = Number(amount);
    if (!/^\d+(?:\.\d{1,7})?$/.test(amount) || !Number.isFinite(amountNumber) || amountNumber <= 0) {
      return "Ingresa un monto mayor a 0, con hasta 7 decimales.";
    }
    if (Number.isFinite(balanceNumber) && amountNumber > balanceNumber) {
      return "Te faltan dólares digitales para este envío.";
    }
    return null;
  })();

  const destError = (() => {
    if (!destination.trim()) return "Ingresa una cuenta G…";
    if (!isStellarGAddress(normalizedDest)) return "La cuenta Stellar no es válida. Revisa la dirección copiada.";
    if (address && normalizedDest === address) {
      return "No puedes enviarte a ti mismo.";
    }
    return null;
  })();

  const normalizedMemo = useMemo(() => normalizeMemoText(memo), [memo]);
  const memoError = (() => {
    if (!memo.trim()) return null;
    const bytes = new TextEncoder().encode(memo.trim()).length;
    if (bytes > MEMO_TEXT_MAX_BYTES) {
      return "El memo es demasiado largo. Acórtalo; algunos símbolos ocupan más espacio.";
    }
    return null;
  })();

  const showAmountError = (pasteError || amountTouched || submitted) && !!amountError;
  const showDestError = (destTouched || submitted) && !!destError;
  const showMemoError = (memoTouched || submitted) && !!memoError;

  const canSend =
    status === "ready" &&
    trustlineReady &&
    !balanceError &&
    usdcBalance !== null &&
    !!wallet &&
    !amountError &&
    !destError &&
    !memoError;

  const onPickRecipient = (item: SavedRecipient) => {
    setDestination(item.address);
    setAlias(item.alias);
    setDestTouched(true);
    setError(null);
  };

  const onConfirmSend = async () => {
    if (!wallet || wallet.chain !== "stellar" || !canSend || !plan) return;

    setStep("sending");
    setError(null);
    setReceipt(null);

    try {
      const balance = await refreshUsdcBalance();
      if (balance === null) throw new Error("No pudimos verificar tu saldo. Reintenta antes de enviar.");
      if (usdcToStroops(balance) < usdcToStroops(plan.maxTotal)) throw new Error("Saldo insuficiente para cubrir el monto y el costo máximo.");
      const result = await sendUsdc({ wallet, plan });

      setReceipt({
        variant: "stellar-transfer",
        amount: plan.amount,
        senderAddress: wallet.address,
        recipientAddress: plan.destination,
        recipientAlias: alias.trim() || undefined,
        memo: plan.memo || undefined,
        network: CAVOS_NETWORK,
        completedAt: new Date().toISOString(),
        txHash: result.hash,
        delivery: result.delivery === "claimable" ? "claimable" : undefined,
      });
      setStep("done");
    } catch (err) {
      const raw = err instanceof Error ? err.message : "Error al enviar USDC";
      setError(humanizeSendError(raw));
      setStep("error");
      return;
    }
    try {
      saveSavedRecipient({ address: normalizedDest, alias });
      setRecipients(getSavedRecipients());
    } catch {
      // Local recipient storage must not turn a confirmed transfer into a failure.
    }
    void refreshUsdcBalance().catch(() => undefined);
  };

  const onFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);
    setError(null);
    if (amountError || destError || memoError || !wallet || !canSend || step === "preparing") return;
    setStep("preparing");
    try {
      const prepared = await prepareUsdcSend({ source: wallet.address, destination: normalizedDest, amount, memo: normalizedMemo });
      if (usdcBalance === null || usdcToStroops(usdcBalance) < usdcToStroops(prepared.maxTotal)) throw new Error("Saldo insuficiente para cubrir el monto y el costo máximo.");
      setPlan(prepared);
      setStep("confirm");
    } catch (error) {
      setPlan(null);
      setError(humanizeSendError(error instanceof Error ? error.message : "No pudimos preparar el envío. Intenta de nuevo."));
      setStep("error");
    }
  };

  if (status !== "ready") {
    return (
      <p className="text-sm text-wallet-muted" role="status">
        Entra y prepara tu cuenta para enviar USDC.
      </p>
    );
  }

  if (step === "done" && receipt) {
    return (
      <Suspense fallback={<p className="text-sm text-wallet-muted" role="status">Cargando comprobante…</p>}><StellarReceipt
          data={receipt}
          doneLabel="Enviar otro"
          onDone={() => {
            setStep("form");
            setPasteError(false);
            setAmount("");
            setMemo("");
            setReceipt(null);
            setError(null);
            setSubmitted(false);
            setAmountTouched(false);
            setMemoTouched(false);
          }}
      /></Suspense>
    );
  }

  if (balanceError || usdcBalance === null) {
    return <div className="space-y-3"><p className="text-sm text-wallet-muted" role="status">{balanceError ?? "Consultando tu saldo…"}</p>{balanceError && <Button type="button" variant="outline" onClick={() => void refreshUsdcBalance()}>Reintentar consulta</Button>}</div>;
  }

  if (!trustlineReady) {
    return (
      <p className="text-sm text-wallet-muted" role="status">
        Preparando tu cuenta…
      </p>
    );
  }

  if ((step === "confirm" || step === "sending") && plan) {
    return (
      <div className="flex flex-col gap-4" aria-busy={step === "sending"}>
        <div className="rounded-[8px] border border-wallet-border bg-wallet-card p-4">
          <p className="text-sm font-semibold text-wallet-muted">Revisa tu envío</p>
          <p className="text-sm font-semibold">USDC · Red Stellar{CAVOS_NETWORK === "testnet" && " Testnet · Fondos de prueba"}</p>
          <p className="mt-2 break-words text-2xl font-bold tabular-nums text-wallet-ink">
            {formatUsdcAmount(plan.amount)} <span className="text-base text-wallet-muted">USDC</span>
          </p>
          <p className="mt-3 text-xs font-semibold text-wallet-muted">A</p>
          <p
            className="mt-1 break-all font-mono text-xs text-wallet-ink"
            title={normalizedDest}
          >
            {normalizedDest}
          </p>
          {alias ? (
            <p className="mt-2 text-sm text-wallet-muted">Alias: {alias}</p>
          ) : null}
          {normalizedMemo ? (
            <>
              <p className="mt-3 text-xs font-semibold text-wallet-muted">Referencia o memo</p>
              <p className="mt-1 break-all font-mono text-xs text-wallet-ink">
                {normalizedMemo}
              </p>
            </>
          ) : null}
          <dl className="mt-4 space-y-2 text-sm text-wallet-ink">
            <div className="flex flex-wrap justify-between gap-3"><dt>Costo adicional máximo</dt><dd className="max-w-full break-words tabular-nums">{formatUsdcAmount(plan.maxFee)} USDC</dd></div>
            <div className="flex flex-wrap justify-between gap-3 font-semibold"><dt>Total máximo a descontar</dt><dd className="max-w-full break-words tabular-nums">{formatUsdcAmount(plan.maxTotal)} USDC</dd></div>
          </dl>
          <p className="mt-3 text-sm text-wallet-muted">
            {plan.delivery === "claimable"
              ? "El destinatario aún no puede recibir USDC. El dinero quedará reservado hasta que lo reclame. Activar su cuenta podría tener un costo."
              : "El destinatario recibirá USDC en su cuenta. El costo de red está cubierto."}
          </p>
        </div>
        {step === "sending" ? (
          <p className="text-sm text-wallet-muted" role="status">
            Enviando USDC…
          </p>
        ) : null}
        <Button
          className="h-11 w-full rounded-[8px] bg-wallet-brand text-sm font-semibold text-wallet-on-brand hover:bg-wallet-brand-hover disabled:opacity-60"
          disabled={step === "sending"}
          onClick={() => void onConfirmSend()}
        >
          {step === "sending" ? "Enviando…" : "Confirmar envío"}
        </Button>
        <Button
          variant="outline"
          className="h-11 w-full rounded-[8px]"
          disabled={step === "sending"}
          onClick={() => setStep("form")}
        >
          Volver
        </Button>
      </div>
    );
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(event) => void onFormSubmit(event)} noValidate aria-busy={step === "preparing"}>
      <h2 className="text-xl font-semibold tracking-tight">Enviar dólares digitales</h2>
      <p className="text-sm font-semibold text-wallet-ink">
        {CAVOS_NETWORK === "testnet" ? "Solo USDC de prueba en Stellar Testnet." : "Envías USDC por la red Stellar. Confirma que la wallet de destino acepte USDC en esta red."}
      </p>
      <fieldset disabled={step === "preparing"} className="flex min-w-0 flex-col gap-4">
      <div>
        <div className="flex items-center justify-between gap-2">
        <label htmlFor={amountId} className="text-sm font-semibold text-wallet-muted">
          ¿Cuánto quieres enviar? (USDC) <span aria-hidden="true">*</span>
        </label>
        <button
          type="button"
          className="min-h-11 underline underline-offset-4 text-sm font-semibold text-wallet-brand"
          onClick={() => {
            if (usdcBalance && Number(usdcBalance) > 0) {
              setPasteError(false);
              setAmount(formatUsdcInputAmount(usdcBalance));
              setAmountTouched(true);
            }
          }}
        >
          Usar todo
        </button>
        </div>
        <input
          id={amountId}
          name="amount"
          maxLength={32}
          inputMode="decimal"
          enterKeyHint="next"
          required
          aria-invalid={showAmountError}
          aria-describedby={showAmountError ? amountErrorId : amountId + "-hint"}
          value={displayedAmount}
          onPaste={(event) => {
            event.preventDefault();
            const input = event.currentTarget;
            const pasted = parseUsdcPaste(event.clipboardData.getData("text/plain"));
            if (pasted === null || pasted.length > 32) {
              setPasteError(true);
              return;
            }
            const left = displayedAmount.slice(0, input.selectionStart ?? 0);
            const right = displayedAmount.slice(input.selectionEnd ?? displayedAmount.length);
            const prefix = normalizeUsdcInput(left + pasted);
            const next = normalizeUsdcInput(left + pasted + right);
            if (next.length > 32) {
              setPasteError(true);
              return;
            }
            updateAmount(input, next, prefix.length);
          }}
          onChange={(event) => {
            const input = event.currentTarget;
            const end = input.selectionStart ?? input.value.length;
            const next = normalizeUsdcInput(input.value);
            const position = normalizeUsdcInput(input.value.slice(0, end)).length;
            // A delete on an automatic separator should delete the adjacent digit.
            if (next === amount && displayedAmount.length === input.value.length + 1 && displayedAmount[end] === groupSpace) {
              const forward = (event.nativeEvent as InputEvent).inputType === "deleteContentForward";
              const index = forward ? position : position - 1;
              updateAmount(input, amount.slice(0, index) + amount.slice(index + 1), index);
              return;
            }
            updateAmount(input, next, position);
          }}
          onBlur={() => {
            setAmountTouched(true);
            if (/^\d+(?:\.\d{1,7})?$/.test(amount)) setAmount(formatUsdcInputAmount(amount));
          }}
          placeholder="0,00"
          className="mt-1 h-12 w-full rounded-[8px] border border-wallet-border bg-wallet-card px-3 text-base text-wallet-ink outline-none focus:border-wallet-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand aria-[invalid=true]:border-wallet-negative"
        />
        {!showAmountError && <p id={amountId + "-hint"} className="mt-1 text-xs text-wallet-muted">
          Para enviar mil, escribe 1000. Usa coma o punto para los decimales.
        </p>}
        {showAmountError ? (
          <p id={amountErrorId} className="mt-1 text-xs text-wallet-negative" role="alert">
            {amountError}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor={destId} className="text-sm font-semibold text-wallet-muted">
          Dirección de la wallet en Stellar <span aria-hidden="true">*</span>
        </label>
        <input
          id={destId}
          name="destination"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="next"
          required
          aria-invalid={showDestError}
          aria-describedby={showDestError ? destErrorId : undefined}
          value={destination}
          onChange={(e) => {
            setDestination(e.target.value);
            setError(null);
          }}
          onBlur={() => setDestTouched(true)}
          placeholder="G…"
          className="mt-1 h-12 w-full rounded-[8px] border border-wallet-border bg-wallet-card px-3 font-mono text-base text-wallet-ink outline-none focus:border-wallet-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand aria-[invalid=true]:border-wallet-negative"
        />
        {showDestError ? (
          <p id={destErrorId} className="mt-1 text-xs text-wallet-negative" role="alert">
            {destError}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor={aliasId} className="text-sm font-semibold text-wallet-muted">
          Alias (opcional)
        </label>
        <input
          id={aliasId}
          name="alias"
          value={alias}
          onChange={(e) => setAlias(e.target.value.slice(0, 24))}
          placeholder="Mamá, Juan…"
          enterKeyHint="next"
          className="mt-1 h-11 w-full rounded-[8px] border border-wallet-border bg-wallet-card px-3 text-base text-wallet-ink outline-none focus:border-wallet-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand"
        />
      </div>

      <div>
        <label htmlFor={memoId} className="text-sm font-semibold text-wallet-muted">
          Referencia o memo (opcional)
        </label>
        <input
          id={memoId}
          name="memo"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="done"
          maxLength={MEMO_TEXT_MAX_BYTES}
          aria-invalid={showMemoError}
          aria-describedby={[memoHintId, showMemoError ? memoErrorId : null].filter(Boolean).join(" ")}
          value={memo}
          onChange={(e) => {
            setMemo(e.target.value.slice(0, MEMO_TEXT_MAX_BYTES));
            setError(null);
          }}
          onBlur={() => setMemoTouched(true)}
          placeholder="Referencia del destinatario"
          className="mt-1 h-11 w-full rounded-[8px] border border-wallet-border bg-wallet-card px-3 font-mono text-base text-wallet-ink outline-none focus:border-wallet-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-wallet-brand aria-[invalid=true]:border-wallet-negative"
        />
        <p id={memoHintId} className="mt-1 text-xs text-wallet-muted">
          Añádelo solo si el destinatario te lo pide. Hasta {MEMO_TEXT_MAX_BYTES} caracteres simples; algunos símbolos ocupan más espacio. El destinatario debe tener USDC habilitado.
        </p>
        {showMemoError ? (
          <p id={memoErrorId} className="mt-1 text-xs text-wallet-negative" role="alert">
            {memoError}
          </p>
        ) : null}
      </div>

      {recipients.length > 0 && (
        <div className="rounded-[8px] border border-wallet-border bg-wallet-card p-3">
          <p className="text-sm font-semibold text-wallet-muted">Guardados</p>
          <ul className="mt-2 space-y-2">
            {recipients.map((item) => (
              <li key={item.address} className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => onPickRecipient(item)}
                  className="min-h-11 min-w-0 flex-1 text-left"
                >
                  <p className="text-sm font-semibold text-wallet-ink">
                    {item.alias || "Sin alias"}
                  </p>
                  <p
                    className="font-mono text-xs text-wallet-muted"
                    title={item.address}
                  >
                    {formatShortStellarGAddress(item.address)}
                  </p>
                </button>
                <button
                  type="button"
                  className="min-h-11 min-w-11 shrink-0 px-2 text-xs font-semibold text-wallet-negative"
                  onClick={() => {
                    removeSavedRecipient(item.address);
                    setRecipients(getSavedRecipients());
                  }}
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(step === "error" || error) && (
        <p
          id={formErrorId}
          className="rounded-[8px] border border-wallet-negative-border bg-wallet-negative-soft px-3 py-2 text-xs text-wallet-negative"
          role="alert"
        >
          {error}
        </p>
      )}

      <Button
        type="submit"
        className="h-12 w-full rounded-[8px] bg-wallet-brand text-base font-semibold text-wallet-on-brand hover:bg-wallet-brand-hover"
      >
        Continuar
      </Button>
    </fieldset>
    </form>
  );
}
