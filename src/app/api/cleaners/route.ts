/**
 * DEPRECATED — replaced by /api/cleaner-assignments
 * Returns 410 Gone for all requests.
 */
import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ error: "This endpoint has been replaced by /api/cleaner-assignments" }, { status: 410 });
}

export async function POST() {
  return NextResponse.json({ error: "This endpoint has been replaced by /api/cleaner-assignments" }, { status: 410 });
}
