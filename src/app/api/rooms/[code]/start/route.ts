import { NextRequest, NextResponse } from "next/server";
import { buildSnapshot, startGame } from "@/lib/store";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = await req.json();
    const playerId = String(body?.playerId ?? "");

    const result = await startGame(code, playerId, body?.settings, body?.hostLocation);
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      room: buildSnapshot(result.room, playerId),
    });
  } catch {
    return NextResponse.json(
      { error: "Could not start game." },
      { status: 400 }
    );
  }
}
