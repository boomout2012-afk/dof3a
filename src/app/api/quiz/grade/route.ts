import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({ error: "endpoint_retired", message: "Submit an owned generated quiz through /api/quiz/submit." }, { status: 410 });
}
