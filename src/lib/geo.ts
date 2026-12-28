import { GeoPoint, RoomSettings } from "./types";

const EARTH_RADIUS_METERS = 6371000;

export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Calculates great-circle distance in meters between two GPS coordinates.
 */
export function haversineMeters(
  a: { lat: number; lon: number },
  b: { lat: number; lon: number }
): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));

  return EARTH_RADIUS_METERS * c;
}

export interface ProximityCheck {
  verified: boolean;
  distanceMeters?: number;
  allowedMeters: number;
  reason: string;
}

const MAX_GPS_AGE_MS = 45_000;

/**
 * Privacy-first server-side proximity verification.
 * Checks hunter vs hider distance against tagRadius + capped GPS accuracy buffer,
 * and rejects stale GPS fixes older than 45 seconds.
 */
export function verifyProximity(
  hunterLoc: GeoPoint | undefined,
  hiderLoc: GeoPoint | undefined,
  tagRadiusMeters: number,
  now: number = Date.now()
): ProximityCheck {
  if (!hunterLoc || !hiderLoc) {
    return {
      verified: false,
      allowedMeters: tagRadiusMeters,
      reason: "GPS unavailable on one or both devices — use Hider confirm or PIN.",
    };
  }

  if (
    now - hunterLoc.updatedAt > MAX_GPS_AGE_MS ||
    now - hiderLoc.updatedAt > MAX_GPS_AGE_MS
  ) {
    return {
      verified: false,
      allowedMeters: tagRadiusMeters,
      reason: "GPS fix is stale (>45s old) — use Hider confirm or 4-digit PIN.",
    };
  }

  const distanceMeters = Math.round(haversineMeters(hunterLoc, hiderLoc));
  // Cap each device's accuracy contribution at 25m to prevent giant buffers.
  const hunterBuffer = Math.min(Math.max(hunterLoc.accuracy || 0, 0), 25);
  const hiderBuffer = Math.min(Math.max(hiderLoc.accuracy || 0, 0), 25);
  const allowedMeters = Math.round(tagRadiusMeters + hunterBuffer + hiderBuffer);

  if (distanceMeters <= allowedMeters) {
    return {
      verified: true,
      distanceMeters,
      allowedMeters,
      reason: `Verified Nearby (~${distanceMeters}m apart)`,
    };
  }

  return {
    verified: false,
    distanceMeters,
    allowedMeters,
    reason: `Too far (~${distanceMeters}m away, max ${allowedMeters}m)`,
  };
}

export function computeZoneState(
  now: number,
  huntStartsAt: number | undefined,
  settings: RoomSettings
): {
  currentZoneRadiusMeters: number;
  nextShrinkInSeconds: number;
  shrinkStage: number;
  zoneShrinkingSoon: boolean;
} {
  if (!huntStartsAt || now < huntStartsAt) {
    return {
      currentZoneRadiusMeters: settings.initialZoneRadiusMeters,
      nextShrinkInSeconds: settings.shrinkIntervalSeconds,
      shrinkStage: 0,
      zoneShrinkingSoon: false,
    };
  }

  const elapsedSec = Math.max(0, Math.floor((now - huntStartsAt) / 1000));
  const interval = Math.max(30, settings.shrinkIntervalSeconds);
  const shrinkStage = Math.floor(elapsedSec / interval);
  const stepMeters = Math.max(
    25,
    Math.round(
      (settings.initialZoneRadiusMeters - settings.minZoneRadiusMeters) / 4
    )
  );
  const currentZoneRadiusMeters = Math.max(
    settings.minZoneRadiusMeters,
    settings.initialZoneRadiusMeters - shrinkStage * stepMeters
  );
  const nextShrinkInSeconds =
    currentZoneRadiusMeters <= settings.minZoneRadiusMeters
      ? 0
      : interval - (elapsedSec % interval);

  return {
    currentZoneRadiusMeters,
    nextShrinkInSeconds,
    shrinkStage,
    zoneShrinkingSoon:
      currentZoneRadiusMeters > settings.minZoneRadiusMeters &&
      nextShrinkInSeconds <= 60,
  };
}
