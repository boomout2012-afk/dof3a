"use client";

import { useEffect, useState } from "react";

/** Shown once on the home page after a student deletes their account. */
export function AccountDeletedNotice() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("account") !== "deleted") return;
    setShow(true);
    params.delete("account");
    const query = params.toString();
    window.history.replaceState(null, "", window.location.pathname + (query ? `?${query}` : "") + window.location.hash);
  }, []);

  if (!show) return null;
  return (
    <div role="status" className="study-container mt-4">
      <p className="rounded-xl border border-success/30 bg-success/10 px-4 py-3 text-sm text-success">
        تم حذف حسابك وبياناتك. نتمنى لك التوفيق في امتحاناتك.
      </p>
    </div>
  );
}
