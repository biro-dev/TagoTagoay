export type PlayerRole = "HIDER" | "HUNTER";

export type GamePhase = "LOBBY" | "HEAD_START" | "ACTIVE" | "FINISHED";

export interface GeoPoint {
  lat: number;
  lon: number;
  accuracy: number;
  updatedAt: number;
}

export interface Player {
  id: string;
  name: string;
  role: PlayerRole;
  isHost: boolean;
  joinedAt: number;
  caughtAt?: number;
  caughtBy?: string;
  backupPin: string;
  lastLocation?: GeoPoint;
  outOfBounds: boolean;
}

export interface TagAttempt {
  id: string;
  hunterId: string;
  hunterName: string;
  targetId: string;
  targetName: string;
  photoDataUrl: string;
  createdAt: number;
  expiresAt: number;
  status: "PENDING" | "CONFIRMED" | "DISPUTED";
  method: "PHOTO_GPS" | "PHOTO_ONLY" | "PIN";
  distanceMeters?: number;
  proximityVerified: boolean;
}

export interface RoomSettings {
  headStartSeconds: number;
  shrinkIntervalSeconds: number;
  initialZoneRadiusMeters: number;
  minZoneRadiusMeters: number;
  tagRadiusMeters: number;
  autoConfirmSeconds: number;
}

export interface Room {
  code: string;
  phase: GamePhase;
  createdAt: number;
  startedAt?: number;
  huntStartsAt?: number;
  finishedAt?: number;
  zoneCenter?: { lat: number; lon: number };
  settings: RoomSettings;
  players: Player[];
  tags: TagAttempt[];
  winnerTeam?: "HIDERS" | "HUNTERS";
  longestSurvivorName?: string;
}

/**
 * Privacy-safe snapshot sent to a specific client.
 * - Never exposes other players' exact GPS coordinates or backup PINs.
 */
export interface PublicPlayer {
  id: string;
  name: string;
  role: PlayerRole;
  isHost: boolean;
  caughtAt?: number;
  caughtBy?: string;
  outOfBounds: boolean;
  hasLocation: boolean;
}

export interface PublicRoomSnapshot {
  code: string;
  phase: GamePhase;
  serverNow: number;
  startedAt?: number;
  huntStartsAt?: number;
  finishedAt?: number;
  settings: RoomSettings;
  currentZoneRadiusMeters: number;
  nextShrinkInSeconds: number;
  shrinkStage: number;
  zoneShrinkingSoon: boolean;
  hasZoneCenter: boolean;
  me?: {
    id: string;
    name: string;
    role: PlayerRole;
    isHost: boolean;
    backupPin: string;
    outOfBounds: boolean;
    distanceFromCenterMeters?: number;
  };
  players: PublicPlayer[];
  pendingTagForMe?: TagAttempt;
  pendingTagByMe?: TagAttempt;
  confirmedTags: TagAttempt[];
  winnerTeam?: "HIDERS" | "HUNTERS";
  longestSurvivorName?: string;
}
