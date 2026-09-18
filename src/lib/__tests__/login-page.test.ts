import React, { type FormEvent, type ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ state: vi.fn(), replace: vi.fn(), fetch: vi.fn() }));
vi.mock("react", async importOriginal => ({ ...await importOriginal<typeof import("react")>(), useState: mocks.state, useEffect: () => {} }));
vi.mock("next/link", () => ({ default: () => null }));
vi.mock("@/components/AuthShell", () => ({ default: () => null }));
import LoginPage from "@/app/auth/login/page";

let setters: ReturnType<typeof vi.fn>[];
function submit() {
  const tree = LoginPage() as ReactElement<{children:ReactElement<{onSubmit:(event:FormEvent)=>Promise<void>}>}>;
  return tree.props.children.props.onSubmit({preventDefault:vi.fn()} as unknown as FormEvent);
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  setters = Array.from({length:6},() => vi.fn());
  const values = ["student@example.com","short","",false,false,false];
  let next = 0;
  mocks.state.mockImplementation(() => { const index=next++; return [values[index],setters[index]]; });
  mocks.fetch.mockResolvedValue(Response.json({destination:"/dashboard"}));
  vi.stubGlobal("fetch",mocks.fetch);
  vi.stubGlobal("React",React);
  vi.stubGlobal("window",{location:{search:"?next=%2Fadmin%2Fpayments&section=settings",replace:mocks.replace},setTimeout:globalThis.setTimeout,clearTimeout:globalThis.clearTimeout});
});
afterEach(() => {vi.useRealTimers();vi.unstubAllGlobals();});

describe("login form recovery", () => {
  it("makes one password POST and replaces history with its safe destination", async () => {
    mocks.fetch.mockResolvedValue(Response.json({destination:"/admin/payments?section=settings"}));
    await submit();
    expect(mocks.fetch).toHaveBeenCalledOnce();
    const [url,request] = mocks.fetch.mock.calls[0];
    expect(url).toBe("/api/auth/login");
    expect(request.method).toBe("POST");
    expect(JSON.parse(request.body)).toEqual({email:"student@example.com",password:"short",next:"/admin/payments",section:"settings"});
    expect(mocks.replace).toHaveBeenCalledWith("/admin/payments?section=settings");
    expect(setters[4]).toHaveBeenLastCalledWith(true);
    expect(setters[3].mock.calls).toEqual([[true],[false]]);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("clears loading and preserves the server's safe error after rejected credentials", async () => {
    mocks.fetch.mockResolvedValue(Response.json({message:"البريد الإلكتروني أو كلمة المرور غير صحيحة."},{status:401}));
    await submit();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(setters[2]).toHaveBeenLastCalledWith("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
    expect(setters[3]).toHaveBeenLastCalledWith(false);
  });
  it("clears loading after a network failure", async () => {
    mocks.fetch.mockRejectedValue(new TypeError("fetch failed"));
    await submit();
    expect(setters[2]).toHaveBeenLastCalledWith(expect.stringContaining("الاتصال"));
    expect(setters[3]).toHaveBeenLastCalledWith(false);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("aborts a stalled request at20seconds and permits another attempt", async () => {
    mocks.fetch.mockImplementation((_url,options) => new Promise((_resolve,reject) => options.signal.addEventListener("abort",() => reject(new DOMException("Aborted","AbortError")),{once:true})));
    const pending=submit();
    await vi.advanceTimersByTimeAsync(19999);
    expect(setters[3]).not.toHaveBeenLastCalledWith(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(setters[2]).toHaveBeenLastCalledWith(expect.stringContaining("وقتاً طويلاً"));
    expect(setters[3]).toHaveBeenLastCalledWith(false);
    expect(mocks.replace).not.toHaveBeenCalled();
  });
  it.each(["https://evil.example","javascript:alert(1)"])("does not navigate to an unsafe destination %s", async destination => {
    mocks.fetch.mockResolvedValue(Response.json({destination}));
    await submit();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(setters[3]).toHaveBeenLastCalledWith(false);
  });
  it("recovers when a proxy returns a non-JSON error page", async () => {
    mocks.fetch.mockResolvedValue(new Response("unavailable",{status:502}));
    await submit();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(setters[3]).toHaveBeenLastCalledWith(false);
  });
});
