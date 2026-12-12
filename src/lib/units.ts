/**
 * Token amount (decimals applied) → raw smallest units, as a string.
 * Rounds down so a tranche never asks for more than the wallet holds.
 */
export function toRawAmount(amount: number, decimals: number): string {
  if (!(amount > 0) || !Number.isInteger(decimals) || decimals < 0) return "0";
  const [whole, frac = ""] = amount.toFixed(Math.min(decimals + 2, 100)).split(".");
  const raw = BigInt(whole + frac.slice(0, decimals).padEnd(decimals, "0"));
  return raw.toString();
}

/** Raw units → token amount (may lose precision past 2^53, fine for display). */
export function fromRawAmount(raw: string, decimals: number): number {
  if (!/^\d+$/.test(raw)) return 0;
  const s = raw.padStart(decimals + 1, "0");
  return Number(`${s.slice(0, s.length - decimals)}.${s.slice(s.length - decimals) || "0"}`);
}
