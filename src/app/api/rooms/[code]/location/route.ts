import { NextRequest, NextResponse } from "next/server";
import { updatePlayerLocation } from "@/lib/store";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = await req.json();
    const playerId = String(body?.playerId ?? "");
    const lat = Number(body?.lat);
    const lon = Number(body?.lon);
    const accuracy = Number(body?.accuracy ?? 15);

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return NextResponse.json(
        { error: "Invalid coordinates." },
        { status: 400 }
      );
    }

    const result = await updatePlayerLocation(code, playerId, { lat, lon, accuracy });
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Could not update location." },
      { status: 400 }
    );
  }
}
