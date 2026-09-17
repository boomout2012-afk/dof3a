export default function AdminLoading() {
  return (
    <div
      className="admin-page space-y-6"
      role="status"
      aria-label="جارٍ تحميل القسم"
    >
      <div className="h-36 rounded-3xl bg-bg-raised animate-pulse" />
      <div className="h-64 rounded-3xl bg-bg-raised animate-pulse" />
      <span className="sr-only">جارٍ تحميل القسم…</span>
    </div>
  );
}
