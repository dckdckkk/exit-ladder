/** A token the user picked to sell. */
export interface SelectedToken {
  mint: string;
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  /** Wallet balance in token units, when known. */
  balance: number | null;
  priceUsd: number | null;
  decimals: number | null;
}

export interface WalletHolding {
  mint: string;
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  amount: number;
  decimals: number;
  priceUsd: number | null;
  valueUsd: number | null;
}
