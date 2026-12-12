import { HoldingsLookup } from "@/components/HoldingsLookup";

export default function Home() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Exit Ladder</h1>
      <p className="mt-3 text-muted">
        Sell a thin Solana token without crashing its price. Paste a wallet to see what it holds.
      </p>
      <div className="mt-10">
        <HoldingsLookup />
      </div>
    </div>
  );
}
