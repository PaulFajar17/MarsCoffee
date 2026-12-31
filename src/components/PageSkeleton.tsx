export function PageSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Memuat halaman">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="h-3.5 w-44 rounded-full skeleton-block" />
          <div className="h-8 w-56 rounded-xl skeleton-block" />
        </div>
        <div className="h-9 w-32 rounded-2xl skeleton-block" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="glass-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="h-5 w-36 rounded-lg skeleton-block" />
              <div className="h-8 w-8 rounded-xl skeleton-block" />
            </div>
            <div className="h-12 w-24 rounded-xl skeleton-block" />
            <div className="space-y-2">
              <div className="h-3 w-full rounded-full skeleton-block" />
              <div className="h-3 w-3/4 rounded-full skeleton-block" />
            </div>
            <div className="h-10 w-full rounded-2xl skeleton-block" />
          </div>
        ))}
      </div>

      <div className="glass-card p-5 space-y-3">
        <div className="h-5 w-40 rounded-lg skeleton-block" />
        <div className="space-y-2">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="h-9 w-full rounded-xl skeleton-block" />
          ))}
        </div>
      </div>
    </div>
  );
}
