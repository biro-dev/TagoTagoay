"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  MapPin,
  Radar,
  ShieldCheck,
  Users,
  ArrowRight,
  Crosshair,
} from "lucide-react";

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
      setError("Enter your name first.");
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
          throw new Error("Enter the room code.");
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
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-between px-5 py-8">
      <div>
        {/* Brand Header */}
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="relative mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-400/30 bg-emerald-500/10">
            <div className="animate-pulse-ring absolute inset-0 rounded-2xl border border-emerald-400/40" />
            <Crosshair className="h-8 w-8 text-emerald-400" />
          </div>
          <h1 className="text-4xl font-black tracking-tight text-white">
            Tago<span className="text-emerald-400">Tagoay</span>
          </h1>
          <p className="mt-2 text-sm text-[#8ea59e]">
            Real-world Hide &amp; Seek Infection. Open in Chrome, share the
            code, and play anywhere—no install needed.
          </p>
        </div>

        {/* Mode Switch */}
        <div className="mb-4 grid grid-cols-2 rounded-2xl border border-[#223530] bg-[#0f1715] p-1">
          <button
            type="button"
            onClick={() => {
              setMode("create");
              setError(null);
            }}
            className={`rounded-xl py-2.5 text-sm font-semibold transition ${
              mode === "create"
                ? "bg-emerald-500 text-[#070b0a]"
                : "text-[#8ea59e] hover:text-white"
            }`}
          >
            Create Room
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("join");
              setError(null);
            }}
            className={`rounded-xl py-2.5 text-sm font-semibold transition ${
              mode === "join"
                ? "bg-emerald-500 text-[#070b0a]"
                : "text-[#8ea59e] hover:text-white"
            }`}
          >
            Join Room
          </button>
        </div>

        {/* Form Card */}
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-3xl border border-[#223530] bg-[#0f1715] p-5"
        >
          <div>
            <label
              htmlFor="playerName"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#8ea59e]"
            >
              Your Name
            </label>
            <input
              id="playerName"
              type="text"
              maxLength={20}
              placeholder="e.g. Alex"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-[#223530] bg-[#070b0a] px-4 py-3 text-base text-white placeholder-[#51665f] outline-none focus:border-emerald-400"
            />
          </div>

          {mode === "join" && (
            <div>
              <label
                htmlFor="roomCode"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#8ea59e]"
              >
                Room Code
              </label>
              <input
                id="roomCode"
                type="text"
                maxLength={6}
                placeholder="ABC12"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                className="w-full rounded-xl border border-[#223530] bg-[#070b0a] px-4 py-3 font-mono text-lg font-bold tracking-widest text-white uppercase placeholder-[#51665f] outline-none focus:border-emerald-400"
              />
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3.5 text-sm font-bold text-[#070b0a] transition hover:bg-emerald-400 disabled:opacity-60"
          >
            {loading
              ? "Please wait..."
              : mode === "create"
              ? "Create New Room"
              : "Join Match"}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        {/* Feature Highlights */}
        <div className="mt-6 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[#223530] bg-[#0f1715]/80 p-3.5">
            <Camera className="mb-1.5 h-5 w-5 text-emerald-400" />
            <p className="text-xs font-bold text-white">Live Snap &amp; Tag</p>
            <p className="mt-0.5 text-[11px] text-[#8ea59e]">
              Hunters snap a live photo; caught players join the hunt.
            </p>
          </div>
          <div className="rounded-2xl border border-[#223530] bg-[#0f1715]/80 p-3.5">
            <MapPin className="mb-1.5 h-5 w-5 text-emerald-400" />
            <p className="text-xs font-bold text-white">GPS Proximity</p>
            <p className="mt-0.5 text-[11px] text-[#8ea59e]">
              Server verifies distance privately—no map stalking.
            </p>
          </div>
          <div className="rounded-2xl border border-[#223530] bg-[#0f1715]/80 p-3.5">
            <Radar className="mb-1.5 h-5 w-5 text-amber-400" />
            <p className="text-xs font-bold text-white">Shrinking Zone</p>
            <p className="mt-0.5 text-[11px] text-[#8ea59e]">
              Play area tightens every few minutes to force chases.
            </p>
          </div>
          <div className="rounded-2xl border border-[#223530] bg-[#0f1715]/80 p-3.5">
            <ShieldCheck className="mb-1.5 h-5 w-5 text-emerald-400" />
            <p className="text-xs font-bold text-white">4-Digit Backup PIN</p>
            <p className="mt-0.5 text-[11px] text-[#8ea59e]">
              Zero-dispute tag verification indoors or in malls.
            </p>
          </div>
        </div>
      </div>

      <footer className="mt-8 flex items-center justify-center gap-1.5 text-[11px] text-[#6d857d]">
        <Users className="h-3.5 w-3.5" />
        Works over Wi-Fi or cellular data • No app install required
      </footer>
    </main>
  );
}
