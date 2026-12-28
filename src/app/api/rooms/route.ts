import { NextRequest, NextResponse } from "next/server";
import { buildSnapshot, createRoom } from "@/lib/store";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const hostName = String(body?.name ?? "").trim();
    if (!hostName) {
      return NextResponse.json(
        { error: "Please enter your name." },
        { status: 400 }
      );
    }

    const { room, player } = await createRoom(hostName, body?.settings);
    return NextResponse.json({
      room: buildSnapshot(room, player.id),
      playerId: player.id,
    });
  } catch {
    return NextResponse.json(
      { error: "Could not create room." },
      { status: 400 }
    );
  }
}
