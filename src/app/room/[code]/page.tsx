"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Camera,
  Check,
  Copy,
  Crosshair,
  EyeOff,
  KeyRound,
  MapPin,
  Radar,
  RefreshCw,
  ShieldAlert,
  Trophy,
  Users,
  X,
} from "lucide-react";
import type { PublicRoomSnapshot } from "@/lib/types";

function formatMMSS(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = String(params.code ?? "").toUpperCase();

  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<PublicRoomSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Join prompt if arriving directly via link
  const [joinName, setJoinName] = useState("");
  const [joining, setJoining] = useState(false);

  // Host settings
  const [headStartMin, setHeadStartMin] = useState(5);
  const [shrinkMin, setShrinkMin] = useState(5);
  const [zoneRadius, setZoneRadius] = useState(300);
  const [tagRadius, setTagRadius] = useState(25);

  // Tag modal state
  const [showTagModal, setShowTagModal] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState("");
  const [backupPin, setBackupPin] = useState("");
  const [tagMode, setTagMode] = useState<"photo" | "pin">("photo");
  const [submittingTag, setSubmittingTag] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Clock tick for smooth countdowns
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [gpsStatus, setGpsStatus] = useState<string>("Waiting for GPS");

  useEffect(() => {
    const savedId = localStorage.getItem(`tagotagoay_player_${code}`);
    const savedName = localStorage.getItem("tagotagoay_name") ?? "";
    if (savedId) setPlayerId(savedId);
    if (savedName) setJoinName(savedName);
  }, [code]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }, []);

  const fetchRoom = useCallback(async () => {
    try {
      const qs = playerId ? `?playerId=${encodeURIComponent(playerId)}` : "";
      const res = await fetch(`/api/rooms/${code}${qs}`, { cache: "no-store" });
      if (res.status === 404) {
        setError("Room not found. It may have expired.");
        return;
      }
      const data = await res.json();
      if (data.room) {
        setRoom(data.room);
        setError(null);
      }
    } catch {
      // Keep last known state on transient mobile drops
    }
  }, [code, playerId]);

  useEffect(() => {
    fetchRoom();
    const interval = setInterval(fetchRoom, 2000);
    return () => clearInterval(interval);
  }, [fetchRoom]);

  // Periodic GPS heartbeat while in HEAD_START or ACTIVE
  useEffect(() => {
    if (!playerId || !room) return;
    if (room.phase !== "HEAD_START" && room.phase !== "ACTIVE") return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("GPS unavailable on this device");
      return;
    }

    const sendPosition = () => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          setGpsStatus(
            `GPS active (±${Math.round(pos.coords.accuracy)}m)`
          );
          try {
            await fetch(`/api/rooms/${code}/location`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                playerId,
                lat: pos.coords.latitude,
                lon: pos.coords.longitude,
                accuracy: pos.coords.accuracy,
              }),
            });
          } catch {
            // ignore transient failure
          }
        },
        () => setGpsStatus("Location permission denied"),
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 10000 }
      );
    };

    sendPosition();
    const interval = setInterval(sendPosition, 12000);
    return () => clearInterval(interval);
  }, [code, playerId, room?.phase]);

  async function handleJoinViaLink(e: React.FormEvent) {
    e.preventDefault();
    if (!joinName.trim()) return;
    setJoining(true);
    try {
      const res = await fetch(`/api/rooms/${code}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: joinName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not join room.");
      localStorage.setItem(`tagotagoay_player_${code}`, data.playerId);
      localStorage.setItem("tagotagoay_name", joinName.trim());
      setPlayerId(data.playerId);
      setRoom(data.room);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join.");
    } finally {
      setJoining(false);
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      showToast("Room link copied!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast(`Share code: ${code}`);
    }
  }

  async function handleStartGame() {
    if (!playerId) return;
    let hostLocation: { lat: number; lon: number } | undefined;
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      hostLocation = await new Promise((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) =>
            resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
          () => resolve(undefined),
          { enableHighAccuracy: true, timeout: 5000 }
        );
      });
    }

    const res = await fetch(`/api/rooms/${code}/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        playerId,
        hostLocation,
        settings: {
          headStartSeconds: headStartMin * 60,
          shrinkIntervalSeconds: shrinkMin * 60,
          initialZoneRadiusMeters: zoneRadius,
          tagRadiusMeters: tagRadius,
        },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Could not start game.");
      return;
    }
    setRoom(data.room);
    showToast("Match started! Roles assigned.");
  }

  function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    // Compress slightly so mobile uploads are instant
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxSide = 720;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          const scale = maxSide / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, width, height);
        setPhotoDataUrl(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitTag(e: React.FormEvent) {
    e.preventDefault();
    if (!playerId || !targetId) {
      showToast("Pick a player to tag.");
      return;
    }
    if (tagMode === "photo" && !photoDataUrl) {
      showToast("Take a live camera photo first.");
      return;
    }
    if (tagMode === "pin" && backupPin.trim().length !== 4) {
      showToast("Enter the player's 4-digit PIN.");
      return;
    }

    setSubmittingTag(true);
    try {
      let hunterLocation:
        | { lat: number; lon: number; accuracy: number }
        | undefined;
      if (
        tagMode === "photo" &&
        typeof navigator !== "undefined" &&
        navigator.geolocation
      ) {
        hunterLocation = await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) =>
              resolve({
                lat: pos.coords.latitude,
                lon: pos.coords.longitude,
                accuracy: pos.coords.accuracy,
              }),
            () => resolve(undefined),
            { enableHighAccuracy: true, timeout: 5000 }
          );
        });
      }

      const res = await fetch(`/api/rooms/${code}/tag`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          hunterId: playerId,
          targetId,
          photoDataUrl: tagMode === "photo" ? photoDataUrl : "",
          hunterLocation,
          backupPin: tagMode === "pin" ? backupPin.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Tag failed.");
        return;
      }

      if (data.room) setRoom(data.room);
      showToast(data.message || "Tag submitted!");
      setShowTagModal(false);
      setPhotoDataUrl("");
      setBackupPin("");
      setTargetId("");
    } finally {
      setSubmittingTag(false);
    }
  }

  async function handleRespondToTag(
    tagId: string,
    decision: "CONFIRM" | "DISPUTE"
  ) {
    if (!playerId) return;
    const res = await fetch(`/api/rooms/${code}/respond`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tagId, playerId, decision }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Could not respond.");
      return;
    }
    setRoom(data.room);
    showToast(
      decision === "CONFIRM"
        ? "You joined the Hunters! Start chasing!"
        : "Tag disputed."
    );
  }

  if (error && !room) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 text-center">
        <p className="mb-4 text-sm text-red-300">{error}</p>
        <button
          onClick={() => router.push("/")}
          className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-[#070b0a]"
        >
          Back to Home
        </button>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center px-5 text-sm text-[#8ea59e]">
        Loading room {code}...
      </main>
    );
  }

  // If opened via invite link without joining yet
  if (!room.me) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-8">
        <div className="rounded-3xl border border-[#223530] bg-[#0f1715] p-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Join TagoTagoay Room
          </p>
          <h1 className="mt-1 font-mono text-3xl font-black tracking-widest text-white">
            {room.code}
          </h1>
          <p className="mt-2 text-sm text-[#8ea59e]">
            {room.players.length} player{room.players.length === 1 ? "" : "s"}{" "}
            in lobby. Enter your name to jump in.
          </p>
          <form onSubmit={handleJoinViaLink} className="mt-5 space-y-3">
            <input
              type="text"
              maxLength={20}
              placeholder="Your Name"
              value={joinName}
              onChange={(e) => setJoinName(e.target.value)}
              className="w-full rounded-xl border border-[#223530] bg-[#070b0a] px-4 py-3 text-white outline-none focus:border-emerald-400"
            />
            {error && <p className="text-xs text-red-300">{error}</p>}
            <button
              type="submit"
              disabled={joining}
              className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-bold text-[#070b0a] hover:bg-emerald-400"
            >
              {joining ? "Joining..." : "Join Room"}
            </button>
          </form>
        </div>
      </main>
    );
  }

  const me = room.me;
  const hiders = room.players.filter((p) => p.role === "HIDER");
  const hunters = room.players.filter((p) => p.role === "HUNTER");
  const headStartRemaining = room.huntStartsAt
    ? Math.max(0, Math.ceil((room.huntStartsAt - nowMs) / 1000))
    : 0;
  const autoConfirmRemaining = room.pendingTagForMe
    ? Math.max(0, Math.ceil((room.pendingTagForMe.expiresAt - nowMs) / 1000))
    : 0;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-4 py-5 pb-28">
      {/* Top Bar */}
      <header className="mb-4 flex items-center justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#8ea59e]">
            Room Code
          </p>
          <div className="flex items-center gap-2">
            <span className="font-mono text-2xl font-black tracking-widest text-white">
              {room.code}
            </span>
            <button
              onClick={handleCopyLink}
              className="flex items-center gap-1 rounded-lg border border-[#223530] bg-[#0f1715] px-2.5 py-1 text-xs font-medium text-[#8ea59e] hover:text-white"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied" : "Invite"}
            </button>
          </div>
        </div>
        <div className="text-right">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
              room.phase === "LOBBY"
                ? "bg-white/10 text-white"
                : me.role === "HUNTER"
                ? "bg-red-500/20 text-red-300"
                : "bg-emerald-500/20 text-emerald-300"
            }`}
          >
            {room.phase === "LOBBY" ? (
              <>
                <Users className="h-3.5 w-3.5" /> Lobby
              </>
            ) : me.role === "HUNTER" ? (
              <>
                <Crosshair className="h-3.5 w-3.5" /> HUNTER
              </>
            ) : (
              <>
                <EyeOff className="h-3.5 w-3.5" /> HIDER
              </>
            )}
          </span>
          <p className="mt-1 text-[10px] text-[#6d857d]">{gpsStatus}</p>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div className="fixed top-4 left-1/2 z-50 w-[90%] max-w-sm -translate-x-1/2 rounded-2xl border border-emerald-400/30 bg-[#13221d] px-4 py-3 text-center text-xs font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}

      {/* LOBBY PHASE */}
      {room.phase === "LOBBY" && (
        <div className="space-y-4">
          <section className="rounded-3xl border border-[#223530] bg-[#0f1715] p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">
                Players ({room.players.length})
              </h2>
              <span className="text-xs text-[#8ea59e]">Min 2 to start</span>
            </div>
            <ul className="space-y-2">
              {room.players.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-[#223530] bg-[#070b0a] px-3.5 py-2.5"
                >
                  <span className="text-sm font-semibold text-white">
                    {p.name}{" "}
                    {p.id === me.id && (
                      <span className="text-xs font-normal text-emerald-400">
                        (you)
                      </span>
                    )}
                  </span>
                  {p.isHost && (
                    <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                      Host
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {me.isHost ? (
            <section className="space-y-3 rounded-3xl border border-[#223530] bg-[#0f1715] p-5">
              <h2 className="text-sm font-bold text-white">Match Settings</h2>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1 text-[#8ea59e]">
                  <span>Head Start (min)</span>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={headStartMin}
                    onChange={(e) => setHeadStartMin(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#223530] bg-[#070b0a] px-3 py-2 text-white"
                  />
                </label>
                <label className="space-y-1 text-[#8ea59e]">
                  <span>Shrink Every (min)</span>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={shrinkMin}
                    onChange={(e) => setShrinkMin(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#223530] bg-[#070b0a] px-3 py-2 text-white"
                  />
                </label>
                <label className="space-y-1 text-[#8ea59e]">
                  <span>Play Zone (m)</span>
                  <input
                    type="number"
                    min={80}
                    max={1500}
                    step={20}
                    value={zoneRadius}
                    onChange={(e) => setZoneRadius(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#223530] bg-[#070b0a] px-3 py-2 text-white"
                  />
                </label>
                <label className="space-y-1 text-[#8ea59e]">
                  <span>Tag Radius (m)</span>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    step={5}
                    value={tagRadius}
                    onChange={(e) => setTagRadius(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#223530] bg-[#070b0a] px-3 py-2 text-white"
                  />
                </label>
              </div>
              <button
                onClick={handleStartGame}
                disabled={room.players.length < 2}
                className="mt-2 w-full rounded-xl bg-emerald-500 py-3.5 text-sm font-bold text-[#070b0a] transition hover:bg-emerald-400 disabled:opacity-40"
              >
                {room.players.length < 2
                  ? "Waiting for more players..."
                  : "Start Match (Pick Random Hunter)"}
              </button>
            </section>
          ) : (
            <div className="rounded-2xl border border-[#223530] bg-[#0f1715] p-4 text-center text-xs text-[#8ea59e]">
              Waiting for the host to start the match...
            </div>
          )}
        </div>
      )}

      {/* HEAD START & ACTIVE PHASES */}
      {(room.phase === "HEAD_START" || room.phase === "ACTIVE") && (
        <div className="space-y-4">
          {/* Role Banner */}
          <section
            className={`rounded-3xl border p-5 text-center ${
              me.role === "HUNTER"
                ? "border-red-500/40 bg-red-500/10"
                : "border-emerald-500/40 bg-emerald-500/10"
            }`}
          >
            <p className="text-xs font-bold uppercase tracking-widest text-white/70">
              {room.phase === "HEAD_START" ? "HEAD START" : "HUNT IN PROGRESS"}
            </p>
            <h2
              className={`mt-1 text-3xl font-black ${
                me.role === "HUNTER" ? "text-red-300" : "text-emerald-300"
              }`}
            >
              {me.role === "HUNTER" ? "YOU ARE A HUNTER" : "YOU ARE HIDING"}
            </h2>

            {room.phase === "HEAD_START" ? (
              <div className="mt-3">
                <p className="font-mono text-4xl font-black text-white">
                  {formatMMSS(headStartRemaining)}
                </p>
                <p className="mt-1 text-xs text-white/80">
                  {me.role === "HUNTER"
                    ? "Wait here until the countdown ends!"
                    : "Run and hide before the timer hits zero!"}
                </p>
              </div>
            ) : (
              <p className="mt-2 text-xs text-white/80">
                {me.role === "HUNTER"
                  ? "Spot a hider, snap a live photo, and turn them into a Hunter!"
                  : "Stay inside the safe zone and don't get snapped!"}
              </p>
            )}
          </section>

          {/* Shrinking Play Zone Card */}
          <section
            className={`flex items-center justify-between rounded-2xl border p-4 ${
              room.zoneShrinkingSoon || me.outOfBounds
                ? "border-amber-400/50 bg-amber-500/10"
                : "border-[#223530] bg-[#0f1715]"
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-black/30">
                <Radar
                  className={`h-5 w-5 ${
                    room.zoneShrinkingSoon
                      ? "animate-pulse text-amber-400"
                      : "text-emerald-400"
                  }`}
                />
              </div>
              <div>
                <p className="text-xs font-bold text-white">
                  Safe Zone: {room.currentZoneRadiusMeters}m radius
                </p>
                <p className="text-[11px] text-[#8ea59e]">
                  {room.nextShrinkInSeconds > 0
                    ? `Next shrink in ${formatMMSS(room.nextShrinkInSeconds)}`
                    : "Minimum zone reached"}
                </p>
              </div>
            </div>
            {me.outOfBounds && (
              <span className="flex items-center gap-1 rounded-full bg-red-500/20 px-2.5 py-1 text-[10px] font-bold text-red-300">
                <ShieldAlert className="h-3.5 w-3.5" /> OUT
              </span>
            )}
          </section>

          {/* Hider Backup PIN */}
          {me.role === "HIDER" && (
            <section className="flex items-center justify-between rounded-2xl border border-[#223530] bg-[#0f1715] px-4 py-3">
              <div className="flex items-center gap-2 text-xs text-[#8ea59e]">
                <KeyRound className="h-4 w-4 text-emerald-400" />
                <span>Your Backup Tag PIN (if caught)</span>
              </div>
              <span className="font-mono text-lg font-black tracking-widest text-white">
                {me.backupPin}
              </span>
            </section>
          )}

          {/* Pending Tag By Me */}
          {room.pendingTagByMe && (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 text-center text-xs text-amber-200">
              Waiting for <strong>{room.pendingTagByMe.targetName}</strong> to
              confirm your tag...
            </div>
          )}

          {/* Scoreboard / Roster */}
          <section className="rounded-3xl border border-[#223530] bg-[#0f1715] p-4">
            <div className="mb-3 flex justify-between text-xs font-bold">
              <span className="text-emerald-400">
                {hiders.length} Hiding
              </span>
              <span className="text-red-400">{hunters.length} Hunting</span>
            </div>
            <ul className="space-y-2">
              {room.players.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-[#223530] bg-[#070b0a] px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        p.role === "HUNTER" ? "bg-red-400" : "bg-emerald-400"
                      }`}
                    />
                    <span className="text-sm font-medium text-white">
                      {p.name}
                    </span>
                    {p.outOfBounds && (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                        OUT OF ZONE
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#8ea59e]">
                    {p.hasLocation && (
                      <MapPin className="h-3 w-3 text-emerald-400/70" />
                    )}
                    <span className="uppercase">{p.role}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Hunter Floating Action Button */}
          {me.role === "HUNTER" && room.phase === "ACTIVE" && (
            <div className="fixed right-0 bottom-0 left-0 mx-auto max-w-md bg-gradient-to-t from-[#070b0a] via-[#070b0a]/95 to-transparent px-4 pt-6 pb-5">
              <button
                onClick={() => {
                  setTargetId(hiders[0]?.id ?? "");
                  setShowTagModal(true);
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-red-500 py-4 text-base font-black text-white shadow-lg shadow-red-500/25 transition hover:bg-red-400"
              >
                <Camera className="h-5 w-5" />
                SNAP &amp; TAG
              </button>
            </div>
          )}
        </div>
      )}

      {/* FINISHED PHASE */}
      {room.phase === "FINISHED" && (
        <div className="space-y-4">
          <section className="rounded-3xl border border-amber-400/40 bg-amber-500/10 p-6 text-center">
            <Trophy className="mx-auto mb-2 h-10 w-10 text-amber-400" />
            <h2 className="text-2xl font-black text-white">Game Over!</h2>
            <p className="mt-1 text-sm text-amber-200">
              All hiders were caught! Hunters win.
            </p>
            {room.longestSurvivorName && (
              <p className="mt-3 inline-block rounded-full bg-black/30 px-4 py-1 text-xs font-bold text-white">
                Longest Survivor: {room.longestSurvivorName}
              </p>
            )}
          </section>

          {/* Photo Recap Gallery */}
          {room.confirmedTags.length > 0 && (
            <section className="rounded-3xl border border-[#223530] bg-[#0f1715] p-4">
              <h3 className="mb-3 text-sm font-bold text-white">
                Caught! Recap ({room.confirmedTags.length})
              </h3>
              <div className="space-y-3">
                {room.confirmedTags.map((tag) => (
                  <div
                    key={tag.id}
                    className="overflow-hidden rounded-2xl border border-[#223530] bg-[#070b0a]"
                  >
                    {tag.photoDataUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={tag.photoDataUrl}
                        alt={`${tag.hunterName} caught ${tag.targetName}`}
                        className="max-h-60 w-full object-cover"
                      />
                    )}
                    <div className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                      <span className="font-semibold text-white">
                        {tag.hunterName} caught {tag.targetName}
                      </span>
                      <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        {tag.method === "PIN"
                          ? "PIN Verified"
                          : tag.proximityVerified
                          ? `GPS ~${tag.distanceMeters}m`
                          : "Photo Verified"}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {me.isHost && (
            <button
              onClick={handleStartGame}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3.5 text-sm font-bold text-[#070b0a] hover:bg-emerald-400"
            >
              <RefreshCw className="h-4 w-4" />
              Play Again
            </button>
          )}
        </div>
      )}

      {/* HUNTER SNAP & TAG MODAL */}
      {showTagModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-3 sm:items-center">
          <div className="w-full max-w-md rounded-3xl border border-[#223530] bg-[#0f1715] p-5">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-black text-white">
                Tag a Hider
              </h3>
              <button
                onClick={() => setShowTagModal(false)}
                className="rounded-lg p-1 text-[#8ea59e] hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 grid grid-cols-2 rounded-xl border border-[#223530] bg-[#070b0a] p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setTagMode("photo")}
                className={`rounded-lg py-2 ${
                  tagMode === "photo"
                    ? "bg-red-500 text-white"
                    : "text-[#8ea59e]"
                }`}
              >
                Live Photo + GPS
              </button>
              <button
                type="button"
                onClick={() => setTagMode("pin")}
                className={`rounded-lg py-2 ${
                  tagMode === "pin"
                    ? "bg-emerald-500 text-[#070b0a]"
                    : "text-[#8ea59e]"
                }`}
              >
                4-Digit PIN
              </button>
            </div>

            <form onSubmit={handleSubmitTag} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[#8ea59e]">
                  Who did you catch?
                </label>
                <select
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="w-full rounded-xl border border-[#223530] bg-[#070b0a] px-3.5 py-3 text-sm text-white outline-none focus:border-emerald-400"
                >
                  {hiders.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </select>
              </div>

              {tagMode === "photo" ? (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoSelected}
                    className="hidden"
                  />
                  {photoDataUrl ? (
                    <div className="relative overflow-hidden rounded-2xl border border-[#223530]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoDataUrl}
                        alt="Tag preview"
                        className="max-h-56 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="absolute right-2 bottom-2 rounded-lg bg-black/75 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Retake
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[#36544b] bg-[#070b0a] py-8 text-sm font-semibold text-[#8ea59e] hover:border-emerald-400 hover:text-white"
                    >
                      <Camera className="h-7 w-7 text-red-400" />
                      Open Live Camera
                    </button>
                  )}
                </div>
              ) : (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#8ea59e]">
                    Enter {hiders.find((h) => h.id === targetId)?.name ?? "Hider"}
                    &apos;s 4-Digit PIN
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="1234"
                    value={backupPin}
                    onChange={(e) =>
                      setBackupPin(e.target.value.replace(/\D/g, ""))
                    }
                    className="w-full rounded-xl border border-[#223530] bg-[#070b0a] px-4 py-3 text-center font-mono text-2xl font-black tracking-[0.4em] text-white outline-none focus:border-emerald-400"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submittingTag}
                className="w-full rounded-xl bg-red-500 py-3.5 text-sm font-black text-white hover:bg-red-400 disabled:opacity-50"
              >
                {submittingTag ? "Verifying..." : "Submit Tag"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* HIDER CONFIRM / DISPUTE MODAL */}
      {room.pendingTagForMe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4">
          <div className="w-full max-w-sm rounded-3xl border border-red-500/40 bg-[#0f1715] p-5 text-center">
            <p className="text-xs font-bold uppercase tracking-widest text-red-400">
              You Were Spotted!
            </p>
            <h3 className="mt-1 text-xl font-black text-white">
              {room.pendingTagForMe.hunterName} tagged you!
            </h3>
            {room.pendingTagForMe.proximityVerified && (
              <p className="mt-1 text-xs font-semibold text-emerald-300">
                GPS Verified Nearby (~{room.pendingTagForMe.distanceMeters}m)
              </p>
            )}
            {room.pendingTagForMe.photoDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={room.pendingTagForMe.photoDataUrl}
                alt="Tag proof"
                className="mt-3 max-h-56 w-full rounded-2xl border border-[#223530] object-cover"
              />
            )}
            <p className="mt-3 text-xs text-[#8ea59e]">
              Auto-confirms in{" "}
              <strong className="text-white">{autoConfirmRemaining}s</strong>
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button
                onClick={() =>
                  handleRespondToTag(room.pendingTagForMe!.id, "DISPUTE")
                }
                className="rounded-xl border border-[#223530] bg-[#070b0a] py-3 text-xs font-bold text-[#8ea59e] hover:text-white"
              >
                Dispute
              </button>
              <button
                onClick={() =>
                  handleRespondToTag(room.pendingTagForMe!.id, "CONFIRM")
                }
                className="rounded-xl bg-red-500 py-3 text-xs font-bold text-white hover:bg-red-400"
              >
                Confirm Caught
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
