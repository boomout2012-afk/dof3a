"use client";

import { createContext, useContext, type ReactNode } from "react";

const InitialData = createContext<{ key: string; data: unknown } | null>(null);

// Scoped to the current server-rendered page, never shared between accounts.
export function AdminInitialData({
  dataKey, data, children,
}: { dataKey: string; data: unknown; children: ReactNode }) {
  return <InitialData.Provider value={{ key: dataKey, data }}>{children}</InitialData.Provider>;
}

export function useAdminInitialData<T>(key: string): T | undefined {
  const initial = useContext(InitialData);
  return initial?.key === key ? initial.data as T : undefined;
}
