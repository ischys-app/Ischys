/**
 * RepOne sensor BLE protocol.
 *
 * Derived from https://github.com/squatsandsciencelabs/RepOnePersonal
 *   (app/configs+constants/BluetoothAPI.js, app/services/Bluetooth.js),
 * licensed under PolyForm Noncommercial 1.0.0:
 *   https://polyformproject.org/licenses/noncommercial/1.0.0
 *
 * Because of that licence this file (and the velocity module that depends on
 * it) is for personal, noncommercial use, unlike the MIT-licensed rest of Ischys.
 *
 * Pure, so `node --test` can run it. See protocol.test.ts.
 */

export const DEVICE_SERVICE = 'a5183278-ca65-45b7-b6c3-a68552f3026d';
export const DEVICE_INFO_CHARACTERISTIC = 'a5183278-ca65-45b7-b6c3-a68552f3026e';

export const REP_SERVICE = 'a5183278-ca65-45b7-b6c3-a68552f2026d';
export const REP_SUMMARY_CHARACTERISTIC = 'a5183278-ca65-45b7-b6c3-a68552f20273';

export const BATTERY_SERVICE = '0000180f-0000-1000-8000-00805f9b34fb';
export const BATTERY_CHARACTERISTIC = '00002a19-0000-1000-8000-00805f9b34fb';

/** Highest packet format this app understands (same as the official app). */
export const MAX_FORMAT_VERSION = 2;

export const isRepOneName = (name: string | null | undefined): boolean => !!name && name.startsWith('RepOne');

/** "RepOne AB12" -> "RepOne #AB12" */
export function displayName(name: string | null | undefined): string {
  if (!name) return 'Unknown device';
  const m = /^(RepOne) ([a-zA-Z0-9]+)$/.exec(name);
  return m ? `${m[1]} #${m[2]}` : name;
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Little-endian uint16 words (matches `new Uint16Array(buffer)` on ARM phones). */
export function toUint16Words(bytes: Uint8Array): number[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const words: number[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2) words.push(view.getUint16(i, true));
  return words;
}

export type DeviceInfo = { formatVersion: number; firmware: string };

export function parseDeviceInfo(b64: string): DeviceInfo {
  const w = toUint16Words(base64ToBytes(b64));
  return { formatVersion: w[0] ?? 0, firmware: `${w[1] ?? 0}.${w[2] ?? 0}.${w[3] ?? 0}` };
}

/** One concentric rep as sent by the sensor, in friendly units. */
export type SensorRep = {
  deviceRepId: number;
  repNumber: number;
  /** Mean concentric velocity, m/s. */
  meanVelocity: number;
  /** Peak concentric velocity, m/s. */
  peakVelocity: number;
  /** Range of motion, mm. */
  romMm: number;
  peakHeight: number;
  /** Raw duration field from the sensor (believed to be ms; unverified). */
  duration: number;
};

export function parseRepPacket(b64: string): SensorRep {
  const d = toUint16Words(base64ToBytes(b64));
  return {
    deviceRepId: d[0],
    repNumber: d[1],
    meanVelocity: d[2] / 1000, // the sensor sends mm/s
    romMm: d[3],
    peakVelocity: d[4] / 1000,
    peakHeight: d[5],
    duration: d[6],
  };
}
