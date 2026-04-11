import Link from "next/link";

export default function NotFound() {
  return (
    <div
      className="min-h-screen bg-bg flex items-center justify-center px-4"
      dir="rtl"
      lang="ar"
    >
      <div className="text-center max-w-md">
        <div className="text-8xl font-display font-bold text-primary-400 mb-4">
          404
        </div>
        <h1 className="text-2xl font-display font-bold text-text-primary mb-2">
          الصفحة غير موجودة
        </h1>
        <p className="text-text-secondary mb-2">
          Page not found
        </p>
        <p className="text-text-secondary mb-8">
          الصفحة اللي بتدور عليها ما موجودة أو تم نقلها.
        </p>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-primary-500/10 text-primary-400 hover:bg-primary-500/20 transition-colors font-medium"
        >
          ← الصفحة الرئيسية
        </Link>
      </div>
    </div>
  );
}
