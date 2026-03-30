export default function ExamsLoading() {
  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full animate-pulse">
      {/* Page title */}
      <div className="flex items-center gap-2 mb-6">
        <div className="h-6 w-6 bg-bg-raised rounded" />
        <div className="h-6 w-48 bg-bg-raised rounded-lg" />
      </div>

      {/* Stats line */}
      <div className="h-4 w-56 bg-bg-raised rounded-lg mb-4" />

      {/* Subject filter pills */}
      <div className="flex gap-2 pb-4 mb-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-9 w-20 bg-bg-raised rounded-full shrink-0" />
        ))}
      </div>

      {/* Year filter buttons */}
      <div className="flex gap-2 mb-6">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-8 w-16 bg-bg-raised rounded-lg" />
        ))}
      </div>

      {/* Year group heading */}
      <div className="flex items-center gap-2 mb-3">
        <div className="h-5 w-5 bg-bg-raised rounded" />
        <div className="h-5 w-28 bg-bg-raised rounded-lg" />
      </div>

      {/* Paper list */}
      <div className="space-y-2 mb-8">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-bg-raised rounded-xl p-4 flex items-center justify-between">
            <div>
              <div className="h-5 w-44 bg-bg-card rounded-lg mb-2" />
              <div className="h-3 w-32 bg-bg-card rounded-lg" />
            </div>
            <div className="h-5 w-5 bg-bg-card rounded" />
          </div>
        ))}
      </div>

      {/* Second year group */}
      <div className="flex items-center gap-2 mb-3">
        <div className="h-5 w-5 bg-bg-raised rounded" />
        <div className="h-5 w-28 bg-bg-raised rounded-lg" />
      </div>
      <div className="space-y-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="bg-bg-raised rounded-xl p-4 flex items-center justify-between">
            <div>
              <div className="h-5 w-44 bg-bg-card rounded-lg mb-2" />
              <div className="h-3 w-32 bg-bg-card rounded-lg" />
            </div>
            <div className="h-5 w-5 bg-bg-card rounded" />
          </div>
        ))}
      </div>
    </div>
  );
}
