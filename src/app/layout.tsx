import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "دفعة | مساعد الدراسة الذكي",
  description: "مساعد دراسة ذكي لطلاب الشهادة السودانية - AI Study Helper",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ar" dir="rtl">
      <body className="font-body antialiased min-h-screen bg-bg text-text-primary">
        {children}
      </body>
    </html>
  );
}
