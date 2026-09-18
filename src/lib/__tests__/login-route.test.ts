import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const mocks = vi.hoisted(() => ({ signIn: vi.fn(), getUser: vi.fn(), client: vi.fn(), role: vi.fn(), service: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabaseClient: mocks.client }));
vi.mock("@/lib/admin/roles", () => ({ getAdminRole: mocks.role }));
vi.mock("@/lib/payments/server", async () => {
  class PaymentError extends Error { constructor(public code: string, public status = 400) { super(code); } }
  return { PaymentError, createPaymentServiceClient: mocks.service, assertSameOrigin: (req: NextRequest) => {
    if (req.headers.get("origin") !== req.nextUrl.origin) throw new PaymentError("invalid_origin", 403);
  } };
});
import { POST } from "@/app/api/auth/login/route";
const origin = "https://dof3a.example";
const body = { email: "student@example.com", password: "short" };
function request(value: unknown = body, headers: Record<string,string> = {}) {
  return new NextRequest(`${origin}/api/auth/login`, { method:"POST", headers:{ "content-type":"application/json",origin,...headers }, body:JSON.stringify(value) });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.client.mockResolvedValue({ auth:{ signInWithPassword:mocks.signIn, getUser:mocks.getUser } });
  mocks.signIn.mockResolvedValue({ data:{ user:{id:"trusted-user"},session:{access_token:"never-return-this"} },error:null });
  mocks.role.mockResolvedValue(null);
  mocks.service.mockReturnValue({ serverOnly:true });
});

describe("single-request password login", () => {
  it("uses the password exchange's trusted user with no redundant verification", async () => {
    const response = await POST(request({ ...body,email:" student@example.com " }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ destination:"/dashboard" });
    expect(mocks.signIn).toHaveBeenCalledWith(body);
    expect(mocks.role).toHaveBeenCalledWith({serverOnly:true},"trusted-user");
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("keeps authorized admin sections and excludes tokens from JSON", async () => {
    mocks.role.mockResolvedValue("owner");
    const response=await POST(request({...body,next:"/admin/payments",section:"settings"}));
    expect(await response.json()).toEqual({destination:"/admin/payments?section=settings"});
  });
  it.each([undefined,"https://evil.example"])("rejects absent/cross-site origins before password exchange", async originHeader => {
    const req=request(); if(originHeader) req.headers.set("origin",originHeader); else req.headers.delete("origin");
    expect((await POST(req)).status).toBe(403);
    expect(mocks.client).not.toHaveBeenCalled();
  });
  it.each([null,{}, {...body,password:""}, {...body,email:"bad"}, {...body,password:"x".repeat(1025)}, {...body,userId:"victim"}, {...body,role:"owner"}])("rejects invalid or forged credentials before auth: %j", async value => {
    expect((await POST(request(value))).status).toBe(400);
    expect(mocks.signIn).not.toHaveBeenCalled();
  });
  it("caps a body without Content-Length", async () => {
    const req=request({...body,password:"x".repeat(9000)});
    expect(req.headers.has("content-length")).toBe(false);
    expect((await POST(req)).status).toBe(413);
    expect(mocks.signIn).not.toHaveBeenCalled();
  });
  it("rejects invalid JSON and form content types", async () => {
    expect((await POST(new NextRequest(`${origin}/api/auth/login`,{method:"POST",headers:{origin,"content-type":"application/json"},body:"{"}))).status).toBe(400);
    expect((await POST(request(body,{"content-type":"text/plain"}))).status).toBe(400);
  });
  it.each([[400,401],[429,429],[503,503]])("returns a safe error for provider status %s", async (providerStatus,status) => {
    mocks.signIn.mockResolvedValue({data:{user:null,session:null},error:{status:providerStatus,message:"secret-provider-response"}});
    const response=await POST(request());
    expect(response.status).toBe(status);
    expect(await response.text()).not.toContain("secret-provider-response");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.role).not.toHaveBeenCalled();
  });
  it.each([{user:null,session:{}},{user:{id:"unconfirmed"},session:null}])("rejects incomplete authentication %j", async data => {
    mocks.signIn.mockResolvedValue({data,error:null});
    expect((await POST(request())).status).toBe(503);
    expect(mocks.role).not.toHaveBeenCalled();
  });
  it("recovers from auth and membership errors without inventing a destination", async () => {
    mocks.signIn.mockRejectedValueOnce(new Error("network secret"));
    expect((await POST(request())).status).toBe(503);
    mocks.role.mockRejectedValueOnce(new Error("database secret"));
    const response=await POST(request());
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("secret");
  });
});
