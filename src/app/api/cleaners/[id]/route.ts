/**
 * DEPRECATED — replaced by /api/cleaner-assignments/[id]
 * Returns 410 Gone for all requests.
 */
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ error: "This endpoint has been replaced by /api/cleaner-assignments/[id]" }, { status: 410 });
}

export async function PATCH() {
  return NextResponse.json({ error: "This endpoint has been replaced by /api/cleaner-assignments/[id]" }, { status: 410 });
}
