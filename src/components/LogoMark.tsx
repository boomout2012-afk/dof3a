import Image from "next/image";

/** Decorative mark; the surrounding link or heading supplies its accessible name. */
export default function LogoMark({
  size = 48,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <Image
      src="/brand/dof3a-mark.png"
      alt=""
      width={size}
      height={size}
      className={className}
      unoptimized
    />
  );
}
