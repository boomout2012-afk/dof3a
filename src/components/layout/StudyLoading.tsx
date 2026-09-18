export default function StudyLoading() {
  return (
    <div role="status" aria-label="جارِ تجهيز مساحة المذاكرة" className="mx-auto w-full max-w-4xl space-y-6 p-6">
      <span className="sr-only">جارِ تجهيز مساحة المذاكرة</span>
      <div aria-hidden="true" className="animate-pulse space-y-6">
        <div className="h-8 w-48 rounded-lg bg-bg-raised" />
        <div className="h-5 w-64 max-w-full rounded-lg bg-bg-raised" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-36 rounded-2xl bg-bg-raised" />
          <div className="h-36 rounded-2xl bg-bg-raised" />
        </div>
      </div>
    </div>
  );
}
