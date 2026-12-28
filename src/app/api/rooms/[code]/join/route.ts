import { NextRequest, NextResponse } from "next/server";
import { buildSnapshot, joinRoom } from "@/lib/store";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = await req.json();
    const playerName = String(body?.name ?? "").trim();

    if (!playerName) {
      return NextResponse.json(
        { error: "Please enter your name." },
        { status: 400 }
      );
    }

    const result = await joinRoom(code, playerName);
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      room: buildSnapshot(result.room, result.player.id),
      playerId: result.player.id,
    });
  } catch {
    return NextResponse.json(
      { error: "Could not join room." },
      { status: 400 }
    );
  }
}
