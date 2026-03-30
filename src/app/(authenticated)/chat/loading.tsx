export default function ChatLoading() {
  return (
    <div className="flex h-full animate-pulse">
      <div className="flex flex-col flex-1 min-w-0">
        {/* Sub-header bar */}
        <div className="shrink-0 border-b border-border px-4 py-3 flex items-center justify-between">
          <div className="h-6 w-24 bg-bg-raised rounded-lg" />
          <div className="flex items-center gap-2">
            <div className="h-9 w-24 bg-bg-raised rounded-xl" />
            <div className="h-9 w-28 bg-bg-raised rounded-xl" />
          </div>
        </div>

        {/* Empty message area with centered placeholder */}
        <div className="flex-1 overflow-hidden flex items-center justify-center px-4 py-6">
          <div className="text-center">
            <div className="h-16 w-16 sm:h-20 sm:w-20 bg-bg-raised rounded-2xl mx-auto mb-5" />
            <div className="h-6 w-36 bg-bg-raised rounded-lg mx-auto mb-2" />
            <div className="h-4 w-64 bg-bg-raised rounded-lg mx-auto mb-8" />
            <div className="flex gap-2 justify-center">
              <div className="h-9 w-44 bg-bg-raised rounded-full" />
              <div className="h-9 w-36 bg-bg-raised rounded-full" />
              <div className="h-9 w-48 bg-bg-raised rounded-full hidden sm:block" />
            </div>
          </div>
        </div>

        {/* Input bar */}
        <div className="shrink-0 border-t border-border px-3 py-2 sm:px-4 sm:py-3">
          <div className="flex gap-2">
            <div className="flex-1 h-12 bg-bg-raised rounded-xl" />
            <div className="h-12 w-14 bg-bg-raised rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}
