import { amountToUnits, unitsToAmount } from "./ramp/amounts";

export function paymentBalance(balance: string | null, total?: string) {
  if (balance === null) return { blocked: true, missing: null };
  try {
    const available = amountToUnits(balance, 7);
    const due = total === undefined ? 0n : amountToUnits(total, 7);
    return {
      blocked: available === 0n || available < due,
      missing: available < due ? unitsToAmount(due - available, 7) : null,
    };
  } catch {
    return { blocked: true, missing: null };
  }
}
