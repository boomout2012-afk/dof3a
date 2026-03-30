export default function ProgressLoading() {
  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full animate-pulse">
      {/* Page title */}
      <div className="flex items-center gap-2 mb-6">
        <div className="h-6 w-6 bg-bg-raised rounded" />
        <div className="h-6 w-32 bg-bg-raised rounded-lg" />
      </div>

      {/* 3-column stat cards */}
      <div className="grid grid-cols-3 gap-3 mb-8">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="bg-bg-raised rounded-xl p-4 text-center">
            <div className="h-9 w-9 bg-bg-card rounded-lg mx-auto mb-2" />
            <div className="h-7 w-10 bg-bg-card rounded-lg mx-auto mb-1" />
            <div className="h-3 w-12 bg-bg-card rounded-lg mx-auto" />
          </div>
        ))}
      </div>

      {/* Subject progress heading */}
      <div className="flex items-center gap-2 mb-4">
        <div className="h-5 w-5 bg-bg-raised rounded" />
        <div className="h-5 w-36 bg-bg-raised rounded-lg" />
      </div>

      {/* Subject progress cards */}
      <div className="space-y-3 mb-8">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="bg-bg-raised rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="h-5 w-28 bg-bg-card rounded-lg" />
              <div className="h-6 w-12 bg-bg-card rounded-lg" />
            </div>
            <div className="flex gap-4">
              <div className="h-4 w-16 bg-bg-card rounded-lg" />
              <div className="h-4 w-20 bg-bg-card rounded-lg" />
              <div className="h-4 w-16 bg-bg-card rounded-lg" />
            </div>
          </div>
        ))}
      </div>

      {/* Recent activity heading */}
      <div className="flex items-center gap-2 mb-4">
        <div className="h-5 w-5 bg-bg-raised rounded" />
        <div className="h-5 w-28 bg-bg-raised rounded-lg" />
      </div>

      {/* Activity list */}
      <div className="space-y-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-bg-raised rounded-xl p-3 flex items-center gap-3">
            <div className="h-8 w-8 bg-bg-card rounded-lg shrink-0" />
            <div className="flex-1">
              <div className="h-4 w-36 bg-bg-card rounded-lg mb-1" />
              <div className="h-3 w-20 bg-bg-card rounded-lg" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
