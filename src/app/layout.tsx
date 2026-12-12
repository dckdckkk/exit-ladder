import type { Metadata } from "next";
import { Attribution } from "@/components/Attribution";
import { Providers } from "@/components/Providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Exit Ladder — sell thin Solana tokens without crashing the price",
  description:
    "Liquidity-aware exit plans for Solana tokens: see what dumping costs, split it into safe tranches, and sell each one from your own wallet.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <Providers>
          <main className="flex-1">{children}</main>
        </Providers>
        <footer className="border-t border-line px-6 py-4 flex items-center justify-between gap-4">
          <span className="text-xs text-muted">Exit Ladder · built for the Long Tail hackathon</span>
          <Attribution />
        </footer>
      </body>
    </html>
  );
}
