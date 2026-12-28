import { computeZoneState, haversineMeters, verifyProximity } from "./geo";
import {
  GeoPoint,
  Player,
  PublicRoomSnapshot,
  Room,
  RoomSettings,
  TagAttempt,
} from "./types";

const globalForStore = globalThis as unknown as {
  __tagotagoayRooms?: Map<string, Room>;
};

const memoryRooms = globalForStore.__tagotagoayRooms ?? new Map<string, Room>();
globalForStore.__tagotagoayRooms = memoryRooms;

const DEFAULT_SETTINGS: RoomSettings = {
  headStartSeconds: 300,
  shrinkIntervalSeconds: 300,
  initialZoneRadiusMeters: 300,
  minZoneRadiusMeters: 60,
  tagRadiusMeters: 25,
  autoConfirmSeconds: 20,
};

const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_PHOTO_DATA_URL_LEN = 700_000;

function supabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ""), key };
}

async function loadRoomRaw(code: string): Promise<Room | undefined> {
  const norm = normalizeCode(code);
  const cfg = supabaseConfig();
  if (!cfg) return memoryRooms.get(norm);

  const res = await fetch(
    `${cfg.url}/rest/v1/rooms?code=eq.${encodeURIComponent(norm)}&select=state`,
    {
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
      },
      cache: "no-store",
    }
  );
  if (!res.ok) return undefined;
  const rows = (await res.json()) as Array<{ state: Room }>;
  return rows[0]?.state;
}

async function saveRoomRaw(room: Room): Promise<void> {
  const cfg = supabaseConfig();
  if (!cfg) {
    memoryRooms.set(room.code, room);
    return;
  }

  const res = await fetch(`${cfg.url}/rest/v1/rooms?on_conflict=code`, {
    method: "POST",
    headers: {
      apikey: cfg.key,
      Authorization: `Bearer ${cfg.key}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify({
      code: room.code,
      state: room,
      updated_at: new Date().toISOString(),
    }),
  });
  if (!res.ok) {
    throw new Error(`Supabase save failed (${res.status})`);
  }
}

async function pruneOldRooms(now: number): Promise<void> {
  const cfg = supabaseConfig();
  if (!cfg) {
    for (const [code, room] of memoryRooms.entries()) {
      if (now - room.createdAt > ROOM_TTL_MS) {
        memoryRooms.delete(code);
      }
    }
    return;
  }

  const cutoff = new Date(now - ROOM_TTL_MS).toISOString();
  await fetch(
    `${cfg.url}/rest/v1/rooms?updated_at=lt.${encodeURIComponent(cutoff)}`,
    {
      method: "DELETE",
      headers: {
        apikey: cfg.key,
        Authorization: `Bearer ${cfg.key}`,
      },
    }
  ).catch(() => {});
}

function isValidImageDataUrl(url: string): boolean {
  return (
    url.length <= MAX_PHOTO_DATA_URL_LEN &&
    /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url)
  );
}

function randomCode(length = 5): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function randomPin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function randomId(): string {
  return crypto.randomUUID();
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function pruneAutoConfirms(room: Room, now: number): boolean {
  let changed = false;
  for (const tag of room.tags) {
    if (tag.status === "PENDING" && now >= tag.expiresAt) {
      confirmTagInternal(room, tag, now);
      changed = true;
    }
  }
  return changed;
}

function confirmTagInternal(room: Room, tag: TagAttempt, now: number): void {
  tag.status = "CONFIRMED";
  const target = room.players.find((p) => p.id === tag.targetId);
  if (target && target.role === "HIDER") {
    target.role = "HUNTER";
    target.caughtAt = now;
    target.caughtBy = tag.hunterName;
  }

  const remainingHiders = room.players.filter((p) => p.role === "HIDER");
  if (remainingHiders.length === 0 && room.phase !== "FINISHED") {
    room.phase = "FINISHED";
    room.finishedAt = now;
    room.winnerTeam = "HUNTERS";

    const caughtPlayers = room.players
      .filter((p) => p.caughtAt)
      .sort((a, b) => (b.caughtAt ?? 0) - (a.caughtAt ?? 0));
    if (caughtPlayers[0]) {
      room.longestSurvivorName = caughtPlayers[0].name;
    }
  }
}

function refreshRoomClock(room: Room, now: number): boolean {
  let changed = false;
  if (room.phase === "HEAD_START" && room.huntStartsAt && now >= room.huntStartsAt) {
    room.phase = "ACTIVE";
    changed = true;
  }

  if (room.phase === "ACTIVE" || room.phase === "HEAD_START") {
    if (pruneAutoConfirms(room, now)) changed = true;
  }

  if (room.zoneCenter && room.phase === "ACTIVE") {
    const zone = computeZoneState(now, room.huntStartsAt, room.settings);
    for (const player of room.players) {
      const nextOob =
        player.role === "HIDER" && player.lastLocation
          ? haversineMeters(room.zoneCenter, player.lastLocation) >
            zone.currentZoneRadiusMeters + 15
          : false;
      if (player.outOfBounds !== nextOob) {
        player.outOfBounds = nextOob;
        changed = true;
      }
    }
  }
  return changed;
}

export async function createRoom(
  hostName: string,
  customSettings?: Partial<RoomSettings>
): Promise<{ room: Room; player: Player }> {
  const now = Date.now();
  await pruneOldRooms(now);

  let code = randomCode(5);
  for (let i = 0; i < 6; i++) {
    const existing = await loadRoomRaw(code);
    if (!existing) break;
    code = randomCode(5);
  }

  const player: Player = {
    id: randomId(),
    name: hostName.trim().slice(0, 20) || "Host",
    role: "HIDER",
    isHost: true,
    joinedAt: now,
    backupPin: randomPin(),
    outOfBounds: false,
  };

  const settings: RoomSettings = {
    ...DEFAULT_SETTINGS,
    ...customSettings,
  };

  const room: Room = {
    code,
    phase: "LOBBY",
    createdAt: now,
    settings,
    players: [player],
    tags: [],
  };

  await saveRoomRaw(room);
  return { room, player };
}

export async function getRoom(code: string): Promise<Room | undefined> {
  const room = await loadRoomRaw(code);
  if (room) {
    const changed = refreshRoomClock(room, Date.now());
    if (changed) {
      await saveRoomRaw(room);
    }
  }
  return room;
}

export async function joinRoom(
  code: string,
  playerName: string
): Promise<{ room: Room; player: Player } | { error: string }> {
  const room = await getRoom(code);
  if (!room) {
    return { error: "Room not found. Double-check the code." };
  }
  if (room.phase !== "LOBBY") {
    return { error: "This match has already started." };
  }

  const player: Player = {
    id: randomId(),
    name: playerName.trim().slice(0, 20) || `Player ${room.players.length + 1}`,
    role: "HIDER",
    isHost: false,
    joinedAt: Date.now(),
    backupPin: randomPin(),
    outOfBounds: false,
  };

  room.players.push(player);
  await saveRoomRaw(room);
  return { room, player };
}

export async function startGame(
  code: string,
  requesterId: string,
  settingsOverride?: Partial<RoomSettings>,
  hostLocation?: { lat: number; lon: number }
): Promise<{ room: Room } | { error: string }> {
  const room = await getRoom(code);
  if (!room) return { error: "Room not found." };

  const requester = room.players.find((p) => p.id === requesterId);
  if (!requester || !requester.isHost) {
    return { error: "Only the host can start the game." };
  }
  if (room.players.length < 2) {
    return { error: "Need at least 2 players to start." };
  }

  if (settingsOverride) {
    const safeNum = (val: unknown, fallback: number, min: number, max: number) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };
    room.settings = {
      ...room.settings,
      headStartSeconds: safeNum(
        settingsOverride.headStartSeconds,
        room.settings.headStartSeconds,
        5,
        900
      ),
      shrinkIntervalSeconds: safeNum(
        settingsOverride.shrinkIntervalSeconds,
        room.settings.shrinkIntervalSeconds,
        30,
        900
      ),
      initialZoneRadiusMeters: safeNum(
        settingsOverride.initialZoneRadiusMeters,
        room.settings.initialZoneRadiusMeters,
        80,
        2000
      ),
      tagRadiusMeters: safeNum(
        settingsOverride.tagRadiusMeters,
        room.settings.tagRadiusMeters,
        10,
        100
      ),
    };
  }

  const now = Date.now();
  room.startedAt = now;
  room.huntStartsAt = now + room.settings.headStartSeconds * 1000;
  room.phase = "HEAD_START";
  room.tags = [];
  room.winnerTeam = undefined;
  room.finishedAt = undefined;
  room.longestSurvivorName = undefined;

  if (hostLocation) {
    room.zoneCenter = { lat: hostLocation.lat, lon: hostLocation.lon };
  }

  const hunterIndex = Math.floor(Math.random() * room.players.length);
  room.players.forEach((p, idx) => {
    p.role = idx === hunterIndex ? "HUNTER" : "HIDER";
    p.caughtAt = undefined;
    p.caughtBy = undefined;
    p.outOfBounds = false;
    p.backupPin = randomPin();
  });

  await saveRoomRaw(room);
  return { room };
}

export async function updatePlayerLocation(
  code: string,
  playerId: string,
  location: Omit<GeoPoint, "updatedAt">
): Promise<{ ok: true } | { error: string }> {
  const room = await getRoom(code);
  if (!room) return { error: "Room not found." };
  const player = room.players.find((p) => p.id === playerId);
  if (!player) return { error: "Player not found." };

  player.lastLocation = {
    lat: location.lat,
    lon: location.lon,
    accuracy: location.accuracy,
    updatedAt: Date.now(),
  };

  if (!room.zoneCenter && player.isHost) {
    room.zoneCenter = { lat: location.lat, lon: location.lon };
  }

  refreshRoomClock(room, Date.now());
  await saveRoomRaw(room);
  return { ok: true };
}

export async function submitTag(params: {
  code: string;
  hunterId: string;
  targetId: string;
  photoDataUrl: string;
  hunterLocation?: { lat: number; lon: number; accuracy: number };
  backupPin?: string;
}): Promise<{ tag: TagAttempt; room: Room; message: string } | { error: string }> {
  const room = await getRoom(params.code);
  if (!room) return { error: "Room not found." };
  if (room.phase !== "ACTIVE") {
    return { error: "Hunting hasn't started yet! Wait for the head-start timer." };
  }

  const hunter = room.players.find((p) => p.id === params.hunterId);
  const target = room.players.find((p) => p.id === params.targetId);

  if (!hunter || hunter.role !== "HUNTER") {
    return { error: "Only Hunters can tag players." };
  }
  if (!target || target.role !== "HIDER") {
    return { error: "That player is already caught." };
  }

  const now = Date.now();

  if (params.hunterLocation) {
    hunter.lastLocation = {
      ...params.hunterLocation,
      updatedAt: now,
    };
  }

  if (params.backupPin && params.backupPin.trim() === target.backupPin) {
    const tag: TagAttempt = {
      id: randomId(),
      hunterId: hunter.id,
      hunterName: hunter.name,
      targetId: target.id,
      targetName: target.name,
      photoDataUrl: params.photoDataUrl || "",
      createdAt: now,
      expiresAt: now,
      status: "CONFIRMED",
      method: "PIN",
      proximityVerified: true,
    };
    room.tags.push(tag);
    confirmTagInternal(room, tag, now);
    await saveRoomRaw(room);
    return { tag, room, message: `PIN matched! ${target.name} joined the Hunters.` };
  }

  if (params.backupPin && params.backupPin.trim() !== target.backupPin) {
    return { error: "Wrong 4-digit PIN. Try again or use Snap & Tag." };
  }

  if (!params.photoDataUrl) {
    return { error: "Live camera photo is required to tag." };
  }
  if (!isValidImageDataUrl(params.photoDataUrl)) {
    return { error: "Invalid or oversized photo. Retake with live camera." };
  }

  const prox = verifyProximity(
    hunter.lastLocation,
    target.lastLocation,
    room.settings.tagRadiusMeters,
    now
  );

  if (prox.distanceMeters !== undefined && !prox.verified) {
    return {
      error: `Proximity check failed: ${prox.reason}. Move closer or enter their 4-digit PIN.`,
    };
  }

  const existingPending = room.tags.find(
    (t) => t.targetId === target.id && t.status === "PENDING"
  );
  if (existingPending) {
    return { error: `${target.name} already has a pending tag confirmation.` };
  }

  const tag: TagAttempt = {
    id: randomId(),
    hunterId: hunter.id,
    hunterName: hunter.name,
    targetId: target.id,
    targetName: target.name,
    photoDataUrl: params.photoDataUrl,
    createdAt: now,
    expiresAt: now + room.settings.autoConfirmSeconds * 1000,
    status: "PENDING",
    method: prox.verified ? "PHOTO_GPS" : "PHOTO_ONLY",
    distanceMeters: prox.distanceMeters,
    proximityVerified: prox.verified,
  };

  room.tags.push(tag);
  await saveRoomRaw(room);
  return {
    tag,
    room,
    message: prox.verified
      ? `Tag sent (${prox.reason})! Waiting for ${target.name} to confirm.`
      : `Tag sent! Waiting for ${target.name} to confirm.`,
  };
}

export async function respondToTag(
  code: string,
  tagId: string,
  playerId: string,
  decision: "CONFIRM" | "DISPUTE"
): Promise<{ room: Room } | { error: string }> {
  const room = await getRoom(code);
  if (!room) return { error: "Room not found." };

  const tag = room.tags.find((t) => t.id === tagId);
  if (!tag || tag.status !== "PENDING") {
    return { error: "Tag is no longer pending." };
  }
  if (tag.targetId !== playerId) {
    return { error: "Only the tagged player can respond." };
  }

  if (decision === "CONFIRM") {
    confirmTagInternal(room, tag, Date.now());
  } else {
    tag.status = "DISPUTED";
  }

  await saveRoomRaw(room);
  return { room };
}

export function buildSnapshot(
  room: Room,
  playerId?: string | null
): PublicRoomSnapshot {
  const now = Date.now();
  refreshRoomClock(room, now);

  const zone = computeZoneState(now, room.huntStartsAt, room.settings);
  const mePlayer = playerId
    ? room.players.find((p) => p.id === playerId)
    : undefined;

  let distanceFromCenterMeters: number | undefined;
  if (mePlayer?.lastLocation && room.zoneCenter) {
    distanceFromCenterMeters = Math.round(
      haversineMeters(room.zoneCenter, mePlayer.lastLocation)
    );
  }

  return {
    code: room.code,
    phase: room.phase,
    serverNow: now,
    startedAt: room.startedAt,
    huntStartsAt: room.huntStartsAt,
    finishedAt: room.finishedAt,
    settings: room.settings,
    currentZoneRadiusMeters: zone.currentZoneRadiusMeters,
    nextShrinkInSeconds: zone.nextShrinkInSeconds,
    shrinkStage: zone.shrinkStage,
    zoneShrinkingSoon: zone.zoneShrinkingSoon,
    hasZoneCenter: Boolean(room.zoneCenter),
    me: mePlayer
      ? {
          id: mePlayer.id,
          name: mePlayer.name,
          role: mePlayer.role,
          isHost: mePlayer.isHost,
          backupPin: mePlayer.backupPin,
          outOfBounds: mePlayer.outOfBounds,
          distanceFromCenterMeters,
        }
      : undefined,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      isHost: p.isHost,
      caughtAt: p.caughtAt,
      caughtBy: p.caughtBy,
      outOfBounds: p.outOfBounds,
      hasLocation: Boolean(p.lastLocation),
    })),
    pendingTagForMe: mePlayer
      ? room.tags.find(
          (t) => t.targetId === mePlayer.id && t.status === "PENDING"
        )
      : undefined,
    pendingTagByMe: mePlayer
      ? room.tags.find(
          (t) => t.hunterId === mePlayer.id && t.status === "PENDING"
        )
      : undefined,
    confirmedTags: room.tags.filter((t) => t.status === "CONFIRMED"),
    winnerTeam: room.winnerTeam,
    longestSurvivorName: room.longestSurvivorName,
  };
}
