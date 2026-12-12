/** Required on every screen that shows CoinGecko data. */
export function Attribution({ className = "" }: { className?: string }) {
  return (
    <p className={`text-xs text-muted ${className}`}>
      Data by{" "}
      <a
        href="https://www.coingecko.com/en/api"
        target="_blank"
        rel="noopener noreferrer"
        className="underline decoration-line underline-offset-2 hover:text-foreground"
      >
        CoinGecko API
      </a>
    </p>
  );
}
