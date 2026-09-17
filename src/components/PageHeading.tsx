import type { ReactNode } from "react";

export default function PageHeading({
  eyebrow,
  title,
  description,
  children,
  tone = "mint",
}: {
  eyebrow: string;
  title: string;
  description: string;
  children?: ReactNode;
  tone?: "mint" | "peach" | "blue" | "yellow";
}) {
  return (
    <header className={`page-heading tone-${tone}`}>
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </header>
  );
}
