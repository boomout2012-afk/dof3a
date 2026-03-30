export default function DashboardLoading() {
  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto w-full animate-pulse">
      {/* Heading placeholder */}
      <div className="mb-6 sm:mb-8">
        <div className="h-7 w-40 bg-bg-raised rounded-lg mb-2" />
        <div className="h-5 w-56 bg-bg-raised rounded-lg" />
      </div>

      {/* 2×2 quick-action card grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-6 sm:mb-8">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-bg-raised rounded-2xl p-4 sm:p-6">
            <div className="h-10 w-10 sm:h-12 sm:w-12 bg-bg-card rounded-xl mb-3 sm:mb-4" />
            <div className="h-5 w-28 bg-bg-card rounded-lg mb-2" />
            <div className="h-4 w-40 bg-bg-card rounded-lg" />
          </div>
        ))}
      </div>

      {/* Tip card placeholder */}
      <div className="bg-bg-raised rounded-2xl p-4 sm:p-6">
        <div className="h-5 w-24 bg-bg-card rounded-lg mb-3" />
        <div className="h-4 w-full bg-bg-card rounded-lg mb-2" />
        <div className="h-4 w-3/4 bg-bg-card rounded-lg" />
      </div>
    </div>
  );
}
