import "server-only";
import { env } from "./env";
import { cached } from "./cache";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function isSolanaAddress(value: string): boolean {
  return BASE58.test(value.trim());
}

export interface RawHolding {
  mint: string;
  amount: number; // UI amount (decimals applied)
  rawAmount: string; // smallest units
  decimals: number;
  program: "token" | "token-2022";
}

interface ParsedAccount {
  account: {
    data: {
      parsed: {
        info: {
          mint: string;
          tokenAmount: { amount: string; decimals: number; uiAmount: number | null; uiAmountString: string };
        };
      };
    };
  };
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(env.solanaRpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  if (!res.ok) {
    const hint =
      res.status === 403 || res.status === 429
        ? " The public Solana RPC limits cloud servers; set SOLANA_RPC_URL to a dedicated RPC (for example a free Helius key)."
        : "";
    throw new Error(`Solana RPC ${res.status} on ${method}.${hint}`);
  }
  const json = (await res.json()) as { result?: T; error?: { message: string } };
  if (json.error) throw new Error(`Solana RPC error on ${method}: ${json.error.message}`);
  return json.result as T;
}

async function accountsFor(owner: string, programId: string, program: RawHolding["program"]): Promise<RawHolding[]> {
  const result = await rpc<{ value: ParsedAccount[] }>("getParsedTokenAccountsByOwner", [
    owner,
    { programId },
    { encoding: "jsonParsed", commitment: "confirmed" },
  ]);
  return (result.value ?? []).map((a) => {
    const info = a.account.data.parsed.info;
    return {
      mint: info.mint,
      amount: Number(info.tokenAmount.uiAmountString ?? info.tokenAmount.uiAmount ?? 0),
      rawAmount: info.tokenAmount.amount,
      decimals: info.tokenAmount.decimals,
      program,
    };
  });
}

/** All non-zero SPL token balances (Token + Token-2022), merged per mint. */
export function getTokenHoldings(owner: string): Promise<RawHolding[]> {
  return cached(`holdings:${owner}`, 30_000, async () => {
    const [classic, t22] = await Promise.all([
      accountsFor(owner, TOKEN_PROGRAM, "token"),
      accountsFor(owner, TOKEN_2022_PROGRAM, "token-2022"),
    ]);
    const byMint = new Map<string, RawHolding>();
    for (const h of [...classic, ...t22]) {
      if (!(h.amount > 0)) continue;
      const prev = byMint.get(h.mint);
      if (prev) {
        prev.amount += h.amount;
        prev.rawAmount = (BigInt(prev.rawAmount) + BigInt(h.rawAmount)).toString();
      } else {
        byMint.set(h.mint, { ...h });
      }
    }
    return [...byMint.values()];
  });
}
