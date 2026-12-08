export default function Loading() {
  return (
    <div className="mx-auto max-w-[1120px] space-y-4 px-6 py-12">
      <div className="h-3 w-28 animate-pulse rounded bg-line" />
      <div className="h-12 w-2/3 animate-pulse rounded bg-line/80" />
      <div className="h-64 w-full animate-pulse rounded-[14px] border border-line bg-surface" />
    </div>
  );
}
