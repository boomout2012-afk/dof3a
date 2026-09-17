import Link from "next/link";
import LogoMark from "@/components/LogoMark";

export default function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="brand" aria-label="دفعة — الرئيسية">
      <LogoMark className="brand-mark" />
      <span className="font-display text-3xl font-black tracking-tight">
        دفعة<span className="text-accent-500">.</span>
      </span>
    </Link>
  );
}
