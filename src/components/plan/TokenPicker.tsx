"use client";

import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { formatAmount, formatUsd } from "@/lib/format";
import type { SelectedToken, WalletHolding } from "./types";

type Mode = "wallet" | "paste" | "mint";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

type Result = { owner: string; holdings?: WalletHolding[]; error?: string };

export function TokenPicker({
  selected,
  onSelect,
  initialWallet,
}: {
  selected: SelectedToken | null;
  onSelect: (token: SelectedToken) => void;
  /** Open in read-only mode on this wallet (used by "Try a demo"). */
  initialWallet?: string | null;
}) {
  const { publicKey } = useWallet();
  const [mode, setMode] = useState<Mode>(initialWallet ? "paste" : "wallet");
  const [pasted, setPasted] = useState(initialWallet ?? "");
  const [pastedOwner, setPastedOwner] = useState<string | null>(initialWallet ?? null);
  const [mint, setMint] = useState("");
  const [result, setResult] = useState<Result | null>(null);

  const connected = publicKey?.toBase58() ?? null;
  const owner = mode === "wallet" ? connected : mode === "paste" ? pastedOwner : null;

  useEffect(() => {
    if (!owner) return;
    let cancelled = false;
    fetch(`/api/holdings?owner=${encodeURIComponent(owner)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
        if (!cancelled) setResult({ owner, holdings: json.holdings });
      })
      .catch((err) => {
        if (!cancelled) setResult({ owner, error: err instanceof Error ? err.message : "Something went wrong" });
      });
    return () => {
      cancelled = true;
    };
  }, [owner]);

  const load: { kind: "idle" } | { kind: "loading" } | { kind: "error"; message: string } | { kind: "done"; holdings: WalletHolding[] } = !owner
    ? { kind: "idle" }
    : result?.owner !== owner
      ? { kind: "loading" }
      : result.error
        ? { kind: "error", message: result.error }
        : { kind: "done", holdings: result.holdings ?? [] };

  const tabs: { id: Mode; label: string }[] = [
    { id: "wallet", label: "Connect wallet" },
    { id: "paste", label: "Paste a wallet" },
    { id: "mint", label: "Paste a token" },
  ];

  return (
    <section className="rounded-2xl border border-line bg-panel p-5">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => {
              setMode(t.id);
            }}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${mode === t.id ? "bg-accent text-black" : "border border-line text-muted hover:text-foreground"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {mode === "wallet" && (
          <div className="flex flex-wrap items-center gap-3">
            <WalletMultiButton />
            <p className="text-xs text-muted">Phantom, Solflare and other Solana wallets. Nothing is signed until you sell.</p>
          </div>
        )}
        {mode === "paste" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (BASE58.test(pasted.trim())) setPastedOwner(pasted.trim());
            }}
            className="flex gap-2"
          >
            <input
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder="Any Solana wallet address (read-only)"
              className="flex-1 rounded-lg border border-line bg-background px-3 py-2.5 text-sm outline-none focus:border-accent"
              spellCheck={false}
            />
            <button type="submit" disabled={!BASE58.test(pasted.trim())} className="rounded-lg bg-accent px-4 text-sm font-medium text-black disabled:opacity-40">
              Load
            </button>
          </form>
        )}
        {mode === "mint" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const m = mint.trim();
              if (BASE58.test(m)) onSelect({ mint: m, symbol: null, name: null, imageUrl: null, balance: null, priceUsd: null, decimals: null });
            }}
            className="flex gap-2"
          >
            <input
              value={mint}
              onChange={(e) => setMint(e.target.value)}
              placeholder="Token mint address"
              className="flex-1 rounded-lg border border-line bg-background px-3 py-2.5 text-sm outline-none focus:border-accent"
              spellCheck={false}
            />
            <button type="submit" disabled={!BASE58.test(mint.trim())} className="rounded-lg bg-accent px-4 text-sm font-medium text-black disabled:opacity-40">
              Use token
            </button>
          </form>
        )}
      </div>

      {mode !== "mint" && (
        <div className="mt-4">
          {load.kind === "loading" && <p className="text-sm text-muted">Reading the wallet…</p>}
          {load.kind === "error" && <p className="text-sm text-red-400">{load.message}</p>}
          {load.kind === "done" &&
            (load.holdings.length === 0 ? (
              <p className="text-sm text-muted">No SPL tokens in this wallet.</p>
            ) : (
              <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                {load.holdings.map((h) => {
                  const active = selected?.mint === h.mint;
                  return (
                    <li key={h.mint}>
                      <button
                        onClick={() =>
                          onSelect({
                            mint: h.mint,
                            symbol: h.symbol,
                            name: h.name,
                            imageUrl: h.imageUrl,
                            balance: h.amount,
                            priceUsd: h.priceUsd,
                            decimals: h.decimals,
                          })
                        }
                        className={`flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-background ${active ? "bg-background" : ""}`}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          {h.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={h.imageUrl} alt="" className="h-7 w-7 rounded-full" />
                          ) : (
                            <span className="h-7 w-7 rounded-full bg-line" />
                          )}
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium">{h.symbol ?? h.mint.slice(0, 6) + "…"}</span>
                            <span className="block truncate text-xs text-muted">{h.name ?? h.mint}</span>
                          </span>
                        </span>
                        <span className="text-right">
                          <span className="block text-sm">{h.valueUsd !== null ? formatUsd(h.valueUsd) : "no price"}</span>
                          <span className="block text-xs text-muted">{formatAmount(h.amount)}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ))}
        </div>
      )}
    </section>
  );
}
