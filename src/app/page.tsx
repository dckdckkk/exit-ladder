import { ExitLadderApp } from "@/components/plan/ExitLadderApp";

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-10 sm:py-14">
      <header className="max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Exit Ladder</h1>
        <p className="mt-3 text-muted">
          Selling a thin Solana token all at once can wipe out a big part of what it&apos;s worth. Exit Ladder reads the token&apos;s real liquidity and
          volume, shows what a dump would cost, and splits the sale into smaller sells at the busiest hours. You sign each one in your own wallet.
        </p>
      </header>
      <div className="mt-10">
        <ExitLadderApp />
      </div>
    </div>
  );
}
