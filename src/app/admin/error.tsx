"use client";
export default function AdminError({reset}:{reset:()=>void}){return <div dir="rtl" className="p-8 space-y-4"><h1 className="text-xl font-bold">تعذّر فتح مساحة الإدارة</h1><p className="text-text-secondary">تعذّر التحقق من صلاحيات الحساب أو الاتصال بالخدمة. حاول مجدداً.</p><button className="primary-button" onClick={reset}>إعادة المحاولة</button></div>;}
