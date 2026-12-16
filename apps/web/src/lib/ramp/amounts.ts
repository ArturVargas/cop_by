import { RampError } from "./errors";

export function amountToUnits(value: string, decimals: number): bigint {
  if (typeof value !== "string" || value.length > 48 || !new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`).test(value)) throw new RampError("INVALID_AMOUNT", "Monto inválido o con demasiados decimales.");
  const [whole, fraction = ""] = value.split(".");
  const units = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0"));
  if (units > 9_223_372_036_854_775_807n) throw new RampError("INVALID_AMOUNT", "El monto supera el límite permitido.");
  return units;
}
export function unitsToAmount(value: bigint, decimals: number): string {
  const scale = 10n ** BigInt(decimals);
  const fraction = (value % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${value / scale}${fraction ? `.${fraction}` : ""}`;
}
