/** Format Stellar's decimal amount string without losing precision to a float. */
export function formatUsdcAmount(amount: string) {
  const [whole, fraction = ""] = amount.split(".");
  const decimals = fraction.replace(/0+$/, "").padEnd(2, "0");
  return `${BigInt(whole).toLocaleString("es-CO")},${decimals}`;
}

/** Compact balance label only; transfer values retain their ledger precision. */
export function formatUsdcAmountLabel(amount: string) {
  const [whole, fraction = ""] = amount.split(".");
  const cents = BigInt(whole) * 100n + (BigInt(fraction.padEnd(3, "0").slice(0, 3)) + 5n) / 10n;
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}

/** Editable amount: at least two decimals, without discarding nonzero precision. */
export function formatUsdcInputAmount(amount: string) {
  const [whole, fraction = ""] = amount.split(".");
  return `${whole}.${fraction.replace(/0+$/, "").padEnd(2, "0")}`;
}

/** Keep grouping distinct from both decimal keys on mobile keyboards. */
export const groupSpace = "\u202f";

export function displayUsdcInput(amount: string) {
  if (!/^\d+(?:\.\d*)?$/.test(amount)) return amount;
  const [whole, fraction] = amount.split(".");
  const groups = whole.replace(/\B(?=(\d{3})+(?!\d))/g, groupSpace);
  return fraction === undefined ? groups : groups + "," + fraction;
}

/** Preserve invalid input for the form validator instead of silently changing its value. */
export function normalizeUsdcInput(value: string) {
  const text = value.replace(/\u202f/g, "");
  return text.replace(/^([.,])/, "0$1").replace(/,/g, ".");
}

/** A single separator followed by three digits can mean either thousands or decimals. */
export function parseUsdcPaste(value: string): string | null {
  const text = value.trim().replace(/\s+USDC$/i, "");
  if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(text)) return null;
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text) && !/^0,/.test(text)) {
    return text.replace(/,/g, "");
  }
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(text) && !/^0\./.test(text)) {
    return text.replace(/\./g, "").replace(",", ".");
  }
  if (/^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?$/.test(text)) {
    return text.replace(/[ \u00a0\u202f]/g, "").replace(",", ".");
  }
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return null;
  return normalizeUsdcInput(text);
}
