import { redirect } from "next/navigation";

// Keep old bookmarks usable after removing daily quotas.
export default function LimitReachedPage({
  searchParams,
}: {
  searchParams: { feature?: string };
}) {
  const destinations = new Map([
    ["chat", "/chat"],
    ["quiz", "/quiz"],
    ["guide", "/guides"],
  ]);
  redirect(destinations.get(searchParams.feature ?? "") ?? "/dashboard");
}
