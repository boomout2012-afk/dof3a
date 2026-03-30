export default function GuidesLoading() {
  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full animate-pulse">
      {/* Page title */}
      <div className="flex items-center gap-2 mb-6">
        <div className="h-6 w-6 bg-bg-raised rounded" />
        <div className="h-6 w-32 bg-bg-raised rounded-lg" />
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-6 p-1 bg-bg-card rounded-xl border border-border w-fit">
        <div className="h-9 w-32 bg-bg-raised rounded-lg" />
        <div className="h-9 w-24 bg-bg-raised rounded-lg" />
      </div>

      {/* Subject selection card */}
      <div className="bg-bg-raised rounded-2xl p-8">
        <div className="h-6 w-40 bg-bg-card rounded-lg mb-6" />
        {/* 2×2 subject grid */}
        <div className="grid grid-cols-2 gap-3 mb-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="p-4 rounded-xl border-2 border-border bg-bg-card text-center">
              <div className="h-8 w-8 bg-bg-raised rounded-lg mx-auto mb-2" />
              <div className="h-4 w-16 bg-bg-raised rounded-lg mx-auto" />
            </div>
          ))}
        </div>
        {/* Topic input placeholder */}
        <div className="h-4 w-24 bg-bg-card rounded-lg mb-2" />
        <div className="h-12 w-full bg-bg-card rounded-xl mb-6" />
        <div className="h-12 w-full bg-bg-card rounded-xl" />
      </div>
    </div>
  );
}
