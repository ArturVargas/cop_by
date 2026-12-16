import { Check,Clock3,RotateCcw,AlertCircle } from "lucide-react";
import { bankPaymentTitle,type BankPayment } from "@/lib/bank-payment-history";
import { formatTucopAmount } from "@/lib/tucop-pay-limits";
import { formatPesoAmountFromString } from "@/lib/format-peso";
import { formatUsdcAmount } from "@/lib/format-usdc";

export type ShareableReceiptData = {
  amountLabel: string;
  completedAt?: string;
  copmBalance?: string;
  receivedCopm: string;
  recipientAddress?: string;
  recipientAlias?: string;
  title: string;
  txHash: string;
  variant: "swap" | "transfer";
};

export type StellarReceiptData = {
  variant: "stellar-transfer";
  bankPayment?: Pick<BankPayment,"state"|"currency"|"fiatAmount"|"commission"|"total"|"recipientName"|"keyMasked">;
  direction?: "sent" | "received";
  delivery?: "claimable";
  amount: string;
  completedAt: string;
  network: "mainnet" | "testnet";
  senderAddress: string;
  recipientAddress: string;
  recipientAlias?: string;
  memo?: string;
  txHash: string;
};

function formatAddressPreview(address: string) {
  if (address.length <= 14) return address;
  return `${address.slice(0, 7)}...${address.slice(-4)}`;
}

export function ShareableReceipt({ data }: { data: ShareableReceiptData | StellarReceiptData }) {
  const stellar = data.variant === "stellar-transfer";
  const bank=stellar?data.bankPayment:undefined;
  const { icon: ReceiptIcon, text, background } =
    bank?.state === "refunded"
      ? { icon: RotateCcw, text: "text-wallet-purple", background: "bg-[#f0eafb]" }
      : bank?.state === "failed" || bank?.state === "expired"
        ? { icon: AlertCircle, text: "text-wallet-negative", background: "bg-wallet-negative-soft" }
        : (bank && bank.state !== "paid") || (stellar && data.delivery === "claimable")
          ? { icon: Clock3, text: "text-[#865005]", background: "bg-wallet-warning-soft" }
          : { icon: Check, text: "text-[#086844]", background: "bg-[#def4e9]" };
  const formattedDate = data.completedAt
    ? new Intl.DateTimeFormat("es-CO", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(data.completedAt))
    : null;
  const amount = bank?formatTucopAmount(bank.fiatAmount,bank.currency).replace(/\s(?:COP|BRL|MXN)$/u,""):stellar
    ? formatUsdcAmount(data.amount)
    : formatPesoAmountFromString(data.receivedCopm);
  const title = bank?bankPaymentTitle(bank.state):stellar ? (data.delivery === "claimable" ? "Saldo reclamable creado" : data.direction === "received" ? "Dinero recibido" : "Envío completado") : data.title;
  const amountLabel = bank?(bank.state==="paid"?"Recibió el destinatario":"Monto del pago"):stellar ? (data.delivery === "claimable" ? "Monto reservado" : data.direction === "received" ? "Recibiste" : "Enviaste") : data.amountLabel;
  const destination = data.recipientAddress
    ? stellar ? data.recipientAddress : data.recipientAlias
      ? `${data.recipientAlias} (${formatAddressPreview(data.recipientAddress)})`
      : formatAddressPreview(data.recipientAddress)
    : "Mi wallet";

  return (
    <div
      data-receipt={bank?"bank":"transfer"}
      className="w-full max-w-[360px] overflow-hidden rounded-[12px] border border-wallet-border bg-wallet-card"
      style={{ fontFamily: "system-ui, sans-serif" }}
    >
      <div className="bg-wallet-purple px-6 py-5 text-wallet-on-brand">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-[8px] bg-wallet-card text-xs font-bold text-wallet-purple">
            COP
          </div>
          <div>
            <p className="text-lg font-bold leading-none">COP By</p>
            <p className="mt-1 text-xs text-wallet-on-brand/80">Comprobante de operación</p>
          </div>
        </div>
      </div>

      <div className="px-6 py-5">
        <div className={`mb-4 flex items-center gap-2 ${text}`}>
          <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${background}`}>
            <ReceiptIcon className="h-5 w-5" aria-hidden="true"/>
          </span>
          <h2 className="text-lg font-bold leading-tight">{title}</h2>
        </div>
        <p className="text-sm text-wallet-muted">{amountLabel}</p>
        <p className={`mt-2 break-words text-4xl font-bold leading-none tabular-nums ${text}`}>
          {amount} <span className="text-lg font-semibold">{bank?bank.currency:stellar ? "USDC" : "pesos"}</span>
        </p>
        <p className="mt-2 text-xs text-wallet-muted">
          {stellar && bank ? (data.network === "testnet" ? "Dólares digitales · Fondos de prueba" : "Dólares digitales") : stellar ? `Stellar ${data.network === "testnet" ? "Testnet · Fondos de prueba" : "Mainnet"}` : "Equivalente en COPm onchain"}
        </p>
        {stellar && data.delivery === "claimable" && <p className="mt-3 text-sm text-wallet-muted">La operación reservó estos fondos para su reclamación. Verifica la transacción para consultar su estado.</p>}

        {bank&&stellar&&<dl className="mt-5 space-y-3 border-t border-dashed border-wallet-border pt-4 text-sm [overflow-wrap:anywhere]">
          <div className="flex justify-between gap-4 font-semibold text-wallet-ink"><dt>Pago</dt><dd className="text-right tabular-nums">{formatUsdcAmount(data.amount)} USD</dd></div>
          <div className="flex justify-between gap-4 text-xs text-wallet-muted"><dt>Comisión COP By</dt><dd className="text-right tabular-nums">{formatUsdcAmount(bank.commission)} USD</dd></div>
          <div className="flex justify-between gap-3 rounded-[8px] bg-[#f2edfb] px-3 py-3 font-bold text-wallet-purple"><dt>Total enviado</dt><dd className="text-right tabular-nums">{formatUsdcAmount(bank.total)} USD</dd></div>
        </dl>}
        <div className="mt-5 space-y-3 rounded-[8px] bg-wallet-surface p-4 text-sm">
          {stellar && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-wallet-muted">De</p>
              <p className="mt-1 break-all font-mono text-xs text-wallet-ink">{data.senderAddress}</p>
            </div>
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-wallet-muted">
              {stellar || data.variant === "transfer" ? "Destinatario" : "Destino"}
            </p>
            {stellar && (bank?.recipientName||data.recipientAlias) && <p className="mt-1 break-words font-semibold text-wallet-ink">{bank?.recipientName??data.recipientAlias}</p>}
            <p className={stellar ? "mt-1 break-all font-mono text-xs text-wallet-ink" : "mt-1 font-semibold text-wallet-ink"}>{bank?.keyMasked??destination}</p>
          </div>
          {formattedDate && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-wallet-muted">
                Fecha
              </p>
              <p className="mt-1 font-semibold text-wallet-ink">{formattedDate}</p>
            </div>
          )}
          {data.variant === "swap" && data.copmBalance && data.copmBalance !== "No disponible" && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-wallet-muted">
                Balance final
              </p>
              <p className="mt-1 font-semibold text-wallet-ink">
                {formatPesoAmountFromString(data.copmBalance)} pesos
              </p>
            </div>
          )}
          {stellar && data.memo && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-wallet-muted">Referencia</p>
              <p className="mt-1 break-words text-sm text-wallet-ink">{data.memo}</p>
            </div>
          )}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-wallet-muted">
              {stellar ? "ID de la operación" : "Transacción"}
            </p>
            <p className="mt-1 break-all font-mono text-xs text-wallet-muted">
              {stellar ? data.txHash : formatAddressPreview(data.txHash)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
