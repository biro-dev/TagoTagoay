import { NextRequest, NextResponse } from "next/server";
import { buildSnapshot, getRoom, submitTag } from "@/lib/store";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = await req.json();

    const hunterId = String(body?.hunterId ?? "");
    const targetId = String(body?.targetId ?? "");
    const photoDataUrl = String(body?.photoDataUrl ?? "");
    const backupPin = body?.backupPin ? String(body.backupPin) : undefined;
    const hunterLocation =
      body?.hunterLocation &&
      Number.isFinite(Number(body.hunterLocation.lat)) &&
      Number.isFinite(Number(body.hunterLocation.lon))
        ? {
            lat: Number(body.hunterLocation.lat),
            lon: Number(body.hunterLocation.lon),
            accuracy: Number(body.hunterLocation.accuracy ?? 15),
          }
        : undefined;

    const result = await submitTag({
      code,
      hunterId,
      targetId,
      photoDataUrl,
      hunterLocation,
      backupPin,
    });

    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      message: result.message,
      tag: result.tag,
      room: buildSnapshot(result.room, hunterId),
    });
  } catch {
    return NextResponse.json(
      { error: "Could not submit tag." },
      { status: 400 }
    );
  }
}
