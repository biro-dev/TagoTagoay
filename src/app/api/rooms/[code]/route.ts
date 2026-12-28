import { NextRequest, NextResponse } from "next/server";
import { buildSnapshot, getRoom } from "@/lib/store";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const playerId = req.nextUrl.searchParams.get("playerId");

  const room = await getRoom(code);
  if (!room) {
    return NextResponse.json(
      { error: "Room not found." },
      { status: 404 }
    );
  }

  return NextResponse.json({ room: buildSnapshot(room, playerId) });
}
