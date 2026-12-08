import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-[1120px] flex-col items-start justify-center px-6 py-24">
      <p className="eyebrow">404 / no signal</p>
      <h1 className="mt-4 max-w-[16ch] font-display text-[clamp(2.6rem,5.5vw,4rem)] leading-[1.02] tracking-[-0.045em]">
        Nothing under watch here.
      </h1>
      <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-muted">
        The token or incident does not exist in this database. It may have been reset from the demo lab.
      </p>
      <Link href="/" className="btn-primary mt-8">
        Return to the watchlist
      </Link>
    </div>
  );
}
