"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Camera, Check, Copy, X } from "lucide-react";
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

  const [joinName, setJoinName] = useState("");
  const [joining, setJoining] = useState(false);

  const [headStartMin, setHeadStartMin] = useState(5);
  const [shrinkMin, setShrinkMin] = useState(5);
  const [zoneRadius, setZoneRadius] = useState(300);
  const [tagRadius, setTagRadius] = useState(25);

  const [showTagModal, setShowTagModal] = useState(false);
  const [targetId, setTargetId] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState("");
  const [backupPin, setBackupPin] = useState("");
  const [tagMode, setTagMode] = useState<"photo" | "pin">("photo");
  const [submittingTag, setSubmittingTag] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [gpsStatus, setGpsStatus] = useState<string>("GPS standby");
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const fetchRoom = useCallback(async () => {
    try {
      const qs = playerId ? `?playerId=${encodeURIComponent(playerId)}` : "";
      const res = await fetch(`/api/rooms/${code}${qs}`, { cache: "no-store" });
      if (res.status === 404) {
        setError("Room not found. Start a new room to play.");
        return;
      }
      const data = await res.json();
      if (data.room) {
        setRoom(data.room);
        if (typeof data.room.serverNow === "number") {
          setClockOffsetMs(data.room.serverNow - Date.now());
        }
        setError(null);
      }
    } catch {
      // Keep last known state on brief network drop
    }
  }, [code, playerId]);

  useEffect(() => {
    fetchRoom();
    const interval = setInterval(fetchRoom, 2000);
    return () => clearInterval(interval);
  }, [fetchRoom]);

  useEffect(() => {
    if (!playerId || !room) return;
    if (room.phase !== "HEAD_START" && room.phase !== "ACTIVE") return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatus("No GPS");
      return;
    }

    const sendPosition = () => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          setGpsStatus(`GPS ±${Math.round(pos.coords.accuracy)}m`);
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
            // ignore transient drop
          }
        },
        () => setGpsStatus("GPS blocked"),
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
      showToast("Invite link copied.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast(`Room code: ${code}`);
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
          headStartSeconds: Math.max(1, headStartMin || 5) * 60,
          shrinkIntervalSeconds: Math.max(1, shrinkMin || 5) * 60,
          initialZoneRadiusMeters: Math.max(80, zoneRadius || 300),
          tagRadiusMeters: Math.max(10, tagRadius || 25),
        },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Could not start match.");
      return;
    }
    setRoom(data.room);
    showToast("Match started.");
  }

  function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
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
    const resolvedTargetId =
      room?.players.some((p) => p.id === targetId && p.role === "HIDER")
        ? targetId
        : room?.players.find((p) => p.role === "HIDER")?.id ?? "";

    if (!playerId || !resolvedTargetId) {
      showToast("Pick a hider first.");
      return;
    }
    if (tagMode === "photo" && !photoDataUrl) {
      showToast("Take a live photo first.");
      return;
    }
    if (tagMode === "pin" && backupPin.trim().length !== 4) {
      showToast("Enter the 4-digit PIN.");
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
          targetId: resolvedTargetId,
          photoDataUrl: tagMode === "photo" ? photoDataUrl : "",
          hunterLocation,
          backupPin: tagMode === "pin" ? backupPin.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Tag rejected.");
        return;
      }

      if (data.room) setRoom(data.room);
      showToast(data.message || "Tag sent.");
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
      showToast(data.error || "Action failed.");
      return;
    }
    setRoom(data.room);
    showToast(
      decision === "CONFIRM"
        ? "Catch confirmed. You are now hunting."
        : "Tag disputed."
    );
  }

  if (error && !room) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-between bg-[#FFFFFF] px-6 py-10">
        <div>
          <p className="font-mono-num text-xs text-[#737373]">Room {code}</p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#0D0D0D]">
            {error}
          </h1>
        </div>
        <button
          onClick={() => router.push("/")}
          className="w-full bg-[#E11D1D] py-4 text-sm font-semibold text-white hover:bg-[#B51212]"
        >
          Back to start
        </button>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center bg-[#FFFFFF] px-6 text-sm text-[#737373]">
        Loading room <span className="font-mono-num ml-1.5 font-semibold text-[#0D0D0D]">{code}</span>
      </main>
    );
  }

  // Invite landing when visiting /room/[code] directly
  if (!room.me) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col bg-[#FFFFFF]">
        <section className="bg-[#E11D1D] px-6 pt-10 pb-9 text-white">
          <p className="text-xs font-medium text-white/80">Room invite</p>
          <h1 className="font-mono-num mt-1 text-5xl font-bold tracking-[0.14em]">
            {room.code}
          </h1>
          <p className="mt-3 text-sm text-white/90">
            {room.players.length}{" "}
            {room.players.length === 1 ? "player" : "players"} waiting in lobby.
          </p>
        </section>

        <form onSubmit={handleJoinViaLink} className="space-y-6 px-6 py-8">
          <div>
            <label
              htmlFor="joinName"
              className="block text-xs font-medium text-[#737373]"
            >
              Your name
            </label>
            <input
              id="joinName"
              type="text"
              maxLength={20}
              placeholder="Sam"
              value={joinName}
              onChange={(e) => setJoinName(e.target.value)}
              className="mt-1 w-full border-b-2 border-[#0D0D0D] bg-transparent py-2.5 text-xl font-semibold text-[#0D0D0D] placeholder-[#BDBDBD] outline-none focus:border-[#E11D1D]"
            />
          </div>
          {error && (
            <p className="border-l-2 border-[#E11D1D] pl-3 text-xs font-medium text-[#E11D1D]">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={joining}
            className="w-full bg-[#0D0D0D] py-4 text-sm font-semibold text-white hover:bg-[#E11D1D] disabled:opacity-40"
          >
            {joining ? "Joining..." : "Join room"}
          </button>
        </form>
      </main>
    );
  }

  const me = room.me;
  const hiders = room.players.filter((p) => p.role === "HIDER");
  const hunters = room.players.filter((p) => p.role === "HUNTER");
  const syncedNow = nowMs + clockOffsetMs;
  const headStartRemaining = room.huntStartsAt
    ? Math.max(0, Math.ceil((room.huntStartsAt - syncedNow) / 1000))
    : 0;
  const autoConfirmRemaining = room.pendingTagForMe
    ? Math.max(0, Math.ceil((room.pendingTagForMe.expiresAt - syncedNow) / 1000))
    : 0;

  // Keep selected tag target valid if another hunter catches them
  const activeTargetId = hiders.some((h) => h.id === targetId)
    ? targetId
    : hiders[0]?.id ?? "";

  const isInMatch = room.phase === "HEAD_START" || room.phase === "ACTIVE";
  const isHunterScreen = isInMatch && me.role === "HUNTER";
  const isHiderScreen = isInMatch && me.role === "HIDER";

  // Full-bleed screen theme by state
  const shellBg = isHunterScreen
    ? "bg-[#E11D1D] text-white"
    : isHiderScreen
    ? "bg-[#0D0D0D] text-white"
    : "bg-[#FFFFFF] text-[#0D0D0D]";

  const zoneProgressPct = Math.max(
    10,
    Math.min(
      100,
      Math.round(
        (room.currentZoneRadiusMeters /
          Math.max(1, room.settings.initialZoneRadiusMeters)) *
          100
      )
    )
  );

  return (
    <main className={`mx-auto flex min-h-dvh max-w-md flex-col pb-24 ${shellBg}`}>
      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          className="fixed top-4 left-1/2 z-50 w-[90%] max-w-sm -translate-x-1/2 bg-[#0D0D0D] px-4 py-3 text-center text-xs font-semibold text-white ring-1 ring-white/20"
        >
          {toast}
        </div>
      )}

      {/* LOBBY PHASE */}
      {room.phase === "LOBBY" && (
        <>
          <header className="bg-[#E11D1D] px-6 pt-7 pb-8 text-white">
            <div className="flex items-center justify-between text-xs text-white/80">
              <span>Lobby</span>
              <span className="font-mono-num">{gpsStatus}</span>
            </div>
            <div className="mt-4 flex items-end justify-between gap-4">
              <div>
                <p className="text-xs text-white/80">Room code</p>
                <h1 className="font-mono-num text-5xl leading-none font-bold tracking-[0.12em]">
                  {room.code}
                </h1>
              </div>
              <button
                onClick={handleCopyLink}
                className="flex items-center gap-1.5 border border-white/50 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white hover:text-[#E11D1D]"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          </header>

          <div className="flex-1 px-6 py-7">
            <div className="flex items-baseline justify-between border-b border-[#0D0D0D] pb-2">
              <h2 className="text-sm font-bold text-[#0D0D0D]">
                Players ({room.players.length})
              </h2>
              <span className="text-xs text-[#737373]">Minimum 2</span>
            </div>

            <ul className="divide-y divide-[#E5E5E5]">
              {room.players.map((p, idx) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between py-3.5 text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono-num text-xs text-[#737373]">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="font-semibold text-[#0D0D0D]">
                      {p.name}
                    </span>
                    {p.id === me.id && (
                      <span className="text-xs text-[#E11D1D]">you</span>
                    )}
                  </div>
                  {p.isHost && (
                    <span className="text-xs font-semibold text-[#737373]">
                      Host
                    </span>
                  )}
                </li>
              ))}
            </ul>

            {me.isHost ? (
              <section className="mt-8">
                <h2 className="border-b border-[#0D0D0D] pb-2 text-sm font-bold text-[#0D0D0D]">
                  Match rules
                </h2>
                <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4">
                  <label className="block">
                    <span className="block text-xs text-[#737373]">
                      Head start (min)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={headStartMin}
                      onChange={(e) => setHeadStartMin(Number(e.target.value))}
                      className="font-mono-num mt-1 w-full border-b border-[#0D0D0D] bg-transparent py-1.5 text-lg font-bold text-[#0D0D0D] outline-none focus:border-[#E11D1D]"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-[#737373]">
                      Shrink every (min)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={15}
                      value={shrinkMin}
                      onChange={(e) => setShrinkMin(Number(e.target.value))}
                      className="font-mono-num mt-1 w-full border-b border-[#0D0D0D] bg-transparent py-1.5 text-lg font-bold text-[#0D0D0D] outline-none focus:border-[#E11D1D]"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-[#737373]">
                      Play zone (m)
                    </span>
                    <input
                      type="number"
                      min={80}
                      max={1500}
                      step={20}
                      value={zoneRadius}
                      onChange={(e) => setZoneRadius(Number(e.target.value))}
                      className="font-mono-num mt-1 w-full border-b border-[#0D0D0D] bg-transparent py-1.5 text-lg font-bold text-[#0D0D0D] outline-none focus:border-[#E11D1D]"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-[#737373]">
                      Tag radius (m)
                    </span>
                    <input
                      type="number"
                      min={10}
                      max={100}
                      step={5}
                      value={tagRadius}
                      onChange={(e) => setTagRadius(Number(e.target.value))}
                      className="font-mono-num mt-1 w-full border-b border-[#0D0D0D] bg-transparent py-1.5 text-lg font-bold text-[#0D0D0D] outline-none focus:border-[#E11D1D]"
                    />
                  </label>
                </div>

                <button
                  onClick={handleStartGame}
                  disabled={room.players.length < 2}
                  className="mt-8 w-full bg-[#0D0D0D] py-4 text-sm font-semibold text-white transition-colors hover:bg-[#E11D1D] disabled:opacity-35"
                >
                  {room.players.length < 2
                    ? "Waiting for another player"
                    : "Start match"}
                </button>
              </section>
            ) : (
              <p className="mt-8 border-t border-[#E5E5E5] pt-4 text-xs text-[#737373]">
                Waiting for the host to start the match.
              </p>
            )}
          </div>
        </>
      )}

      {/* ACTIVE & HEAD START PHASES */}
      {isInMatch && (
        <div className="flex flex-1 flex-col px-6 pt-6">
          {/* Minimal top bar */}
          <header className="flex items-center justify-between text-xs opacity-80">
            <span className="font-mono-num font-semibold">{room.code}</span>
            <span className="font-mono-num">{gpsStatus}</span>
          </header>

          {/* Hero Role Statement */}
          <section className="mt-8 border-b border-white/25 pb-7">
            <p className="text-sm font-medium text-white/80">
              {room.phase === "HEAD_START"
                ? me.role === "HUNTER"
                  ? "Hold position until the timer ends"
                  : "Move now and find cover"
                : me.role === "HUNTER"
                ? "Spot a hider and snap a live photo"
                : "Stay inside the zone"}
            </p>
            <div className="mt-2 flex items-baseline justify-between gap-4">
              <h1 className="text-5xl leading-none font-bold tracking-[-0.04em] text-white">
                {me.role === "HUNTER" ? "Hunter" : "Hider"}
              </h1>
              {room.phase === "HEAD_START" && (
                <span className="font-mono-num text-4xl font-bold text-white">
                  {formatMMSS(headStartRemaining)}
                </span>
              )}
            </div>
          </section>

          {/* Shrinking Play Zone Gauge */}
          <section className="border-b border-white/20 py-5">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-white/75">Safe zone radius</span>
              <span className="font-mono-num text-xl font-bold text-white">
                {room.currentZoneRadiusMeters}m
              </span>
            </div>
            <div className="mt-2.5 h-1.5 w-full bg-white/20">
              <div
                className={`h-full transition-all duration-500 ${
                  isHiderScreen ? "bg-[#E11D1D]" : "bg-white"
                }`}
                style={{ width: `${zoneProgressPct}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-xs text-white/80">
              <span className="font-mono-num">
                {room.nextShrinkInSeconds > 0
                  ? `Shrinks in ${formatMMSS(room.nextShrinkInSeconds)}`
                  : "Minimum zone active"}
              </span>
              {me.outOfBounds && (
                <span className="bg-white px-2 py-0.5 text-[11px] font-bold text-[#E11D1D]">
                  Outside zone
                </span>
              )}
            </div>
          </section>

          {/* Hider Backup PIN */}
          {me.role === "HIDER" && (
            <section className="flex items-center justify-between border-b border-white/20 py-5">
              <div>
                <p className="text-xs text-white/70">Backup catch PIN</p>
                <p className="mt-0.5 text-xs text-white/50">
                  Give this only if caught indoors
                </p>
              </div>
              <span className="font-mono-num text-2xl font-bold tracking-[0.2em] text-[#E11D1D]">
                {me.backupPin}
              </span>
            </section>
          )}

          {/* Pending Tag Notice */}
          {room.pendingTagByMe && (
            <div className="mt-5 border-l-2 border-white pl-3 text-xs text-white">
              Waiting for <strong>{room.pendingTagByMe.targetName}</strong> to
              confirm your catch.
            </div>
          )}

          {/* Hairline Roster */}
          <section className="mt-6">
            <div className="flex items-baseline justify-between border-b border-white/25 pb-2 text-xs font-semibold">
              <span>
                {hiders.length} hiding / {hunters.length} hunting
              </span>
              <span className="text-white/60">Live</span>
            </div>
            <ul className="divide-y divide-white/15">
              {room.players.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between py-3 text-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`h-2 w-2 ${
                        p.role === "HUNTER"
                          ? isHunterScreen
                            ? "bg-white"
                            : "bg-[#E11D1D]"
                          : "border border-white/70"
                      }`}
                    />
                    <span className="font-medium text-white">{p.name}</span>
                    {p.outOfBounds && (
                      <span className="text-[11px] font-semibold text-white/80 underline">
                        Out
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-white/70">
                    {p.role === "HUNTER" ? "Hunter" : "Hider"}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Hunter Full-Width Shutter Bar */}
          {me.role === "HUNTER" && room.phase === "ACTIVE" && (
            <div className="fixed right-0 bottom-0 left-0 mx-auto max-w-md bg-[#E11D1D] px-6 pt-3 pb-5">
              <button
                onClick={() => {
                  setTargetId(hiders[0]?.id ?? "");
                  setShowTagModal(true);
                }}
                className="flex w-full items-center justify-center gap-2.5 bg-[#0D0D0D] py-4 text-sm font-bold text-white transition-colors hover:bg-white hover:text-[#0D0D0D]"
              >
                <Camera className="h-4 w-4" />
                Snap photo to tag
              </button>
            </div>
          )}
        </div>
      )}

      {/* FINISHED PHASE */}
      {room.phase === "FINISHED" && (
        <>
          <header className="bg-[#E11D1D] px-6 pt-10 pb-9 text-white">
            <p className="text-xs text-white/80">Match complete</p>
            <h1 className="mt-1 text-5xl leading-none font-bold tracking-[-0.04em]">
              All caught.
            </h1>
            {room.longestSurvivorName && (
              <p className="mt-4 text-sm text-white/95">
                Longest survivor:{" "}
                <strong className="font-bold">
                  {room.longestSurvivorName}
                </strong>
              </p>
            )}
          </header>

          <div className="px-6 py-7">
            {room.confirmedTags.length > 0 && (
              <section>
                <h2 className="border-b border-[#0D0D0D] pb-2 text-sm font-bold text-[#0D0D0D]">
                  Catch log ({room.confirmedTags.length})
                </h2>
                <div className="mt-4 space-y-6">
                  {room.confirmedTags.map((tag) => (
                    <article
                      key={tag.id}
                      className="border-b border-[#E5E5E5] pb-5"
                    >
                      {tag.photoDataUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={tag.photoDataUrl}
                          alt={`${tag.hunterName} caught ${tag.targetName}`}
                          className="max-h-72 w-full object-cover"
                        />
                      )}
                      <div className="mt-2.5 flex items-baseline justify-between text-xs">
                        <span className="font-semibold text-[#0D0D0D]">
                          {tag.hunterName} caught {tag.targetName}
                        </span>
                        <span className="font-mono-num text-[#E11D1D]">
                          {tag.method === "PIN"
                            ? "PIN"
                            : tag.proximityVerified
                            ? `~${tag.distanceMeters}m`
                            : "Photo"}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {me.isHost && (
              <button
                onClick={handleStartGame}
                className="mt-6 w-full bg-[#0D0D0D] py-4 text-sm font-semibold text-white hover:bg-[#E11D1D]"
              >
                Play another round
              </button>
            )}
          </div>
        </>
      )}

      {/* HUNTER TAG SHEET */}
      {showTagModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center">
          <div className="w-full max-w-md bg-[#FFFFFF] p-6 text-[#0D0D0D]">
            <div className="flex items-center justify-between border-b border-[#0D0D0D] pb-3">
              <h3 className="text-base font-bold">Tag a hider</h3>
              <button
                onClick={() => setShowTagModal(false)}
                aria-label="Close"
                className="p-1 text-[#737373] hover:text-[#0D0D0D]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex gap-6 border-b border-[#E5E5E5]">
              <button
                type="button"
                onClick={() => setTagMode("photo")}
                className={`relative pb-2.5 text-xs font-semibold ${
                  tagMode === "photo" ? "text-[#0D0D0D]" : "text-[#737373]"
                }`}
              >
                Live photo + GPS
                {tagMode === "photo" && (
                  <span className="absolute right-0 bottom-[-1px] left-0 h-[2px] bg-[#E11D1D]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setTagMode("pin")}
                className={`relative pb-2.5 text-xs font-semibold ${
                  tagMode === "pin" ? "text-[#0D0D0D]" : "text-[#737373]"
                }`}
              >
                4-digit PIN
                {tagMode === "pin" && (
                  <span className="absolute right-0 bottom-[-1px] left-0 h-[2px] bg-[#E11D1D]" />
                )}
              </button>
            </div>

            <form onSubmit={handleSubmitTag} className="mt-5 space-y-5">
              <div>
                <label className="block text-xs text-[#737373]">
                  Caught player
                </label>
                <select
                  value={activeTargetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="mt-1 w-full border-b-2 border-[#0D0D0D] bg-transparent py-2.5 text-base font-semibold text-[#0D0D0D] outline-none focus:border-[#E11D1D]"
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
                    <div className="relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photoDataUrl}
                        alt="Tag preview"
                        className="max-h-56 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="absolute right-2 bottom-2 bg-[#0D0D0D] px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        Retake
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex w-full items-center justify-center gap-2 border-2 border-dashed border-[#0D0D0D] py-8 text-sm font-semibold text-[#0D0D0D] hover:border-[#E11D1D] hover:text-[#E11D1D]"
                    >
                      <Camera className="h-5 w-5" />
                      Open camera
                    </button>
                  )}
                </div>
              ) : (
                <div>
                  <label className="block text-xs text-[#737373]">
                    {hiders.find((h) => h.id === targetId)?.name ?? "Hider"}
                    &apos;s 4-digit PIN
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
                    className="font-mono-num mt-1 w-full border-b-2 border-[#0D0D0D] bg-transparent py-2.5 text-center text-3xl font-bold tracking-[0.35em] text-[#0D0D0D] outline-none focus:border-[#E11D1D]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submittingTag}
                className="w-full bg-[#E11D1D] py-4 text-sm font-bold text-white hover:bg-[#B51212] disabled:opacity-40"
              >
                {submittingTag ? "Checking..." : "Send tag"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* HIDER CONFIRMATION SHEET */}
      {room.pendingTagForMe && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 sm:items-center">
          <div className="w-full max-w-md bg-[#FFFFFF] p-6 text-[#0D0D0D]">
            <div className="flex items-baseline justify-between border-b border-[#E11D1D] pb-3">
              <h3 className="text-lg font-bold text-[#0D0D0D]">
                {room.pendingTagForMe.hunterName} tagged you
              </h3>
              <span className="font-mono-num text-xs font-semibold text-[#E11D1D]">
                {autoConfirmRemaining}s
              </span>
            </div>

            {room.pendingTagForMe.proximityVerified && (
              <p className="font-mono-num mt-2 text-xs text-[#737373]">
                GPS verified (~{room.pendingTagForMe.distanceMeters}m)
              </p>
            )}

            {room.pendingTagForMe.photoDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={room.pendingTagForMe.photoDataUrl}
                alt="Catch photo"
                className="mt-3 max-h-60 w-full object-cover"
              />
            )}

            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                onClick={() =>
                  handleRespondToTag(room.pendingTagForMe!.id, "DISPUTE")
                }
                className="border border-[#0D0D0D] py-3.5 text-xs font-bold text-[#0D0D0D] hover:bg-[#F5F5F5]"
              >
                Dispute
              </button>
              <button
                onClick={() =>
                  handleRespondToTag(room.pendingTagForMe!.id, "CONFIRM")
                }
                className="bg-[#E11D1D] py-3.5 text-xs font-bold text-white hover:bg-[#B51212]"
              >
                Confirm catch
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
