/**
 * Velocity module state, shared by the workout screen, the camera and the
 * sensor screen. Device-level settings (last sensor, end-set timeout) live in
 * expo-sqlite's key-value store; per-set data lives in the profile's database
 * (velocity/data.ts).
 */
import { Storage } from 'expo-sqlite/kv-store';

import { DEFAULT_MVT } from './history';
import {
  DEFAULT_TIMEOUT_SEC,
  parseVelocityStop,
  type SetVideo,
  type VelocityRep,
  type VelocityStop,
} from './logic';
import { createStore } from './tinyStore';

export type SensorStatus = 'bluetoothOff' | 'disconnected' | 'scanning' | 'connecting' | 'connected' | 'reconnecting';

export type FoundDevice = { id: string; name: string; rssi: number | null };

export type SensorState = {
  status: SensorStatus;
  error: string | null;
  found: FoundDevice[];
  deviceId: string | null;
  deviceName: string | null;
  firmware: string | null;
  battery: number | null;
  demo: boolean;
};

export const sensorStore = createStore<SensorState>({
  status: 'disconnected',
  error: null,
  found: [],
  deviceId: null,
  deviceName: null,
  firmware: null,
  battery: null,
  demo: false,
});

/** The set the sensor and camera point at, published by the workout screen. */
export type VelocityTarget = {
  workoutExerciseId: string;
  setId: string;
  exerciseName: string;
  /** The weight as shown, in `unit`. */
  weightText: string;
  unit: string;
  /** The set the sensor is filling right now (has reps, not closed yet). */
  live: boolean;
};

export type VelocityState = {
  /** Reps per workout_set id. */
  reps: Record<string, VelocityRep[]>;
  videos: Record<string, SetVideo>;
  target: VelocityTarget | null;
  /** Whether an active workout screen is open (reps have somewhere to go). */
  workoutOpen: boolean;
  timeoutSec: number;
  velocityStop: VelocityStop;
  /** Sets where the velocity stop fired, with why. */
  stopped: Record<string, string>;
  /** Bumped whenever a tested 1RM changes, so screens showing one reload it. */
  oneRmVersion: number;
};

const STOP_KEY = 'velocity.stop';

function loadStop(): VelocityStop {
  try {
    return parseVelocityStop(Storage.getItemSync(STOP_KEY));
  } catch {
    return parseVelocityStop(null);
  }
}

export function setVelocityStop(cfg: VelocityStop): void {
  velocityStore.set({ velocityStop: cfg });
  try {
    Storage.setItemSync(STOP_KEY, JSON.stringify(cfg));
  } catch {
    // not persisted; the in-memory value still applies
  }
}

const TIMEOUT_KEY = 'velocity.endSetTimeoutSec';

function loadTimeout(): number {
  try {
    const v = Storage.getItemSync(TIMEOUT_KEY);
    const n = v == null ? NaN : Number(v);
    return Number.isFinite(n) ? n : DEFAULT_TIMEOUT_SEC;
  } catch {
    return DEFAULT_TIMEOUT_SEC;
  }
}

export const velocityStore = createStore<VelocityState>({
  reps: {},
  videos: {},
  target: null,
  workoutOpen: false,
  timeoutSec: loadTimeout(),
  velocityStop: loadStop(),
  stopped: {},
  oneRmVersion: 0,
});

export function setTimeoutSec(sec: number): void {
  velocityStore.set({ timeoutSec: sec });
  try {
    Storage.setItemSync(TIMEOUT_KEY, String(sec));
  } catch {
    // not persisted; the in-memory value still applies
  }
}

/**
 * Actions the workout screen registers so the camera can use them while it is
 * on top: close the live set now.
 */
export const velocityActions: { closeLiveSet: (() => void) | null } = { closeLiveSet: null };

/** Minimum velocity threshold (m/s at a true 1RM) chosen for an exercise. */
export function getMvt(exerciseId: string): number {
  const v = Number(kv.get(`velocity.mvt.${exerciseId}`));
  return Number.isFinite(v) && v > 0 ? v : DEFAULT_MVT;
}
export function setMvt(exerciseId: string, mvt: number): void {
  kv.set(`velocity.mvt.${exerciseId}`, String(mvt));
}

export const kv = {
  get: (key: string): string | null => {
    try {
      return Storage.getItemSync(key);
    } catch {
      return null;
    }
  },
  set: (key: string, value: string | null): void => {
    try {
      if (value == null) Storage.removeItemSync(key);
      else Storage.setItemSync(key, value);
    } catch {
      // ignore
    }
  },
};
