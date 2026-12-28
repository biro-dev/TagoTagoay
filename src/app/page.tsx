"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function HomePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [mode, setMode] = useState<"create" | "join">("create");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Enter your name to continue.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "create") {
        const res = await fetch("/api/rooms", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: trimmedName }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not create room.");

        localStorage.setItem(
          `tagotagoay_player_${data.room.code}`,
          data.playerId
        );
        localStorage.setItem("tagotagoay_name", trimmedName);
        router.push(`/room/${data.room.code}`);
      } else {
        const code = roomCode.trim().toUpperCase();
        if (!code) {
          throw new Error("Enter the 5-letter room code.");
        }
        const res = await fetch(`/api/rooms/${code}/join`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: trimmedName }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not join room.");

        localStorage.setItem(
          `tagotagoay_player_${data.room.code}`,
          data.playerId
        );
        localStorage.setItem("tagotagoay_name", trimmedName);
        router.push(`/room/${data.room.code}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection failed. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col bg-[#FFFFFF]">
      {/* Upper Signal Red Field */}
      <section className="relative flex flex-1 flex-col justify-between overflow-hidden bg-[#E11D1D] px-6 pt-8 pb-10 text-white">
        {/* Minimal off-center field-zone rings */}
        <svg
          aria-hidden="true"
          viewBox="0 0 260 260"
          className="pointer-events-none absolute -top-12 -right-16 h-64 w-64 text-white"
          fill="none"
        >
          <circle
            cx="130"
            cy="130"
            r="118"
            stroke="currentColor"
            strokeOpacity="0.18"
            strokeWidth="1"
          />
          <circle
            cx="130"
            cy="130"
            r="84"
            stroke="currentColor"
            strokeOpacity="0.28"
            strokeWidth="1"
            className="beacon-ring"
          />
          <circle
            cx="130"
            cy="130"
            r="48"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="1.25"
          />
          <circle cx="130" cy="130" r="5" fill="currentColor" />
        </svg>

        <div className="relative z-10 flex items-center justify-between text-xs font-medium text-white/80">
          <span>Browser hide &amp; seek</span>
          <span className="font-mono-num">v1.0</span>
        </div>

        <div className="relative z-10 mt-14">
          <h1 className="text-[3.5rem] leading-[0.88] font-bold tracking-[-0.05em] text-white">
            Tago
            <br />
            Tagoay
          </h1>
          <p className="mt-5 max-w-[26ch] text-base leading-snug font-normal text-white/90">
            One hunter. Five minutes to hide. Snap a live photo to turn the rest.
          </p>
        </div>
      </section>

      {/* Lower Stark White Action Plane */}
      <section className="flex flex-col bg-[#FFFFFF] px-6 pt-7 pb-8 text-[#0D0D0D]">
        {/* Architectural underline tabs */}
        <div
          role="tablist"
          aria-label="Room mode"
          className="mb-7 flex gap-7 border-b border-[#E5E5E5]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "create"}
            onClick={() => {
              setMode("create");
              setError(null);
            }}
            className={`relative pb-3 text-sm font-semibold transition-colors ${
              mode === "create"
                ? "text-[#0D0D0D]"
                : "text-[#737373] hover:text-[#0D0D0D]"
            }`}
          >
            New room
            {mode === "create" && (
              <span className="absolute right-0 bottom-[-1px] left-0 h-[2px] bg-[#E11D1D]" />
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "join"}
            onClick={() => {
              setMode("join");
              setError(null);
            }}
            className={`relative pb-3 text-sm font-semibold transition-colors ${
              mode === "join"
                ? "text-[#0D0D0D]"
                : "text-[#737373] hover:text-[#0D0D0D]"
            }`}
          >
            Join with code
            {mode === "join" && (
              <span className="absolute right-0 bottom-[-1px] left-0 h-[2px] bg-[#E11D1D]" />
            )}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label
              htmlFor="playerName"
              className="block text-xs font-medium text-[#737373]"
            >
              Your name
            </label>
            <input
              id="playerName"
              type="text"
              maxLength={20}
              autoComplete="nickname"
              placeholder="Alex"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full border-b-2 border-[#0D0D0D] bg-transparent py-2.5 text-xl font-semibold tracking-tight text-[#0D0D0D] placeholder-[#BDBDBD] outline-none focus:border-[#E11D1D]"
            />
          </div>

          {mode === "join" && (
            <div>
              <label
                htmlFor="roomCode"
                className="block text-xs font-medium text-[#737373]"
              >
                Room code
              </label>
              <input
                id="roomCode"
                type="text"
                maxLength={6}
                placeholder="ABC12"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                className="font-mono-num mt-1 w-full border-b-2 border-[#0D0D0D] bg-transparent py-2.5 text-2xl font-bold tracking-[0.22em] text-[#0D0D0D] uppercase placeholder-[#BDBDBD] outline-none focus:border-[#E11D1D]"
              />
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="border-l-2 border-[#E11D1D] pl-3 text-xs font-medium text-[#E11D1D]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#0D0D0D] py-4 text-sm font-semibold tracking-tight text-white transition-colors hover:bg-[#E11D1D] active:bg-[#B51212] disabled:opacity-40"
          >
            {loading
              ? "Opening room..."
              : mode === "create"
              ? "Create room"
              : "Join room"}
          </button>
        </form>

        {/* Quiet hairline rules — no icon cards */}
        <dl className="mt-8 grid grid-cols-3 border-t border-[#E5E5E5] pt-4 text-xs">
          <div>
            <dt className="text-[#737373]">Verify</dt>
            <dd className="mt-0.5 font-semibold text-[#0D0D0D]">Photo + GPS</dd>
          </div>
          <div>
            <dt className="text-[#737373]">Zone</dt>
            <dd className="mt-0.5 font-semibold text-[#0D0D0D]">Shrinking</dd>
          </div>
          <div>
            <dt className="text-[#737373]">Fallback</dt>
            <dd className="mt-0.5 font-semibold text-[#0D0D0D]">4-digit PIN</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
