import { NextRequest, NextResponse } from "next/server";
import { buildSnapshot, respondToTag } from "@/lib/store";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = await req.json();

    const tagId = String(body?.tagId ?? "");
    const playerId = String(body?.playerId ?? "");
    const decision = body?.decision === "DISPUTE" ? "DISPUTE" : "CONFIRM";

    const result = await respondToTag(code, tagId, playerId, decision);
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      room: buildSnapshot(result.room, playerId),
    });
  } catch {
    return NextResponse.json(
      { error: "Could not respond to tag." },
      { status: 400 }
    );
  }
}
