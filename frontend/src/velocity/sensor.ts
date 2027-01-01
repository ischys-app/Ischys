/**
 * The RepOne sensor over Bluetooth LE (react-native-ble-plx): scan, connect,
 * auto-reconnect, battery, and a stream of reps. Read-only: nothing is written
 * to the sensor, the same as the official app ships.
 *
 * `startDemo()` swaps in a simulated sensor (sets of 5 reps, 3 s apart, slowing
 * down) so the flow can be tried without the hardware.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import { BleManager, ConnectionPriority, ScanMode, State, type Device, type Subscription } from 'react-native-ble-plx';

import {
  BATTERY_CHARACTERISTIC,
  BATTERY_SERVICE,
  DEVICE_INFO_CHARACTERISTIC,
  DEVICE_SERVICE,
  MAX_FORMAT_VERSION,
  REP_SERVICE,
  REP_SUMMARY_CHARACTERISTIC,
  base64ToBytes,
  displayName,
  isRepOneName,
  parseDeviceInfo,
  parseRepPacket,
  type SensorRep,
} from './protocol';
import { kv, sensorStore } from './state';

const LAST_DEVICE_KEY = 'velocity.lastDeviceId';
const RECONNECT_DELAY_MS = 3000;
const MTU = 185;

type RepListener = (rep: SensorRep) => void;

const set = sensorStore.set;
const get = sensorStore.get;

class SensorService {
  private manager: BleManager | null = null;
  private subs: Subscription[] = [];
  private listeners = new Set<RepListener>();
  /** False after a manual disconnect, so we stop reconnecting. */
  private wantConnected = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private demoTimers: ReturnType<typeof setTimeout>[] = [];

  /** Call once at app start. Safe to call again. */
  init(): void {
    if (this.manager || Platform.OS === 'web') return;
    try {
      this.manager = new BleManager();
    } catch {
      set({ status: 'bluetoothOff', error: 'Bluetooth is not available in this build.' });
      return;
    }
    this.manager.onStateChange((state) => {
      if (state === State.PoweredOn) {
        if (get().status === 'bluetoothOff') set({ status: 'disconnected' });
        void this.autoConnect();
      } else if (state === State.PoweredOff || state === State.Unauthorized) {
        if (!get().demo) set({ status: 'bluetoothOff' });
      }
    }, true);
  }

  onRep(listener: RepListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(rep: SensorRep) {
    this.listeners.forEach((l) => l(rep));
  }

  async requestPermissions(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;
    const perms =
      Number(Platform.Version) >= 31
        ? [
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
            PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          ]
        : [PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION];
    const result = await PermissionsAndroid.requestMultiple(perms);
    return perms.every((p) => result[p] === PermissionsAndroid.RESULTS.GRANTED);
  }

  async startScan(): Promise<void> {
    const m = this.manager;
    if (!m) return;
    if (!(await this.requestPermissions())) {
      set({ error: 'Bluetooth permission was denied.' });
      return;
    }
    set({ status: 'scanning', found: [], error: null });
    await m.startDeviceScan(null, { scanMode: ScanMode.LowLatency }, (error, device) => {
      if (error) {
        set({ status: 'disconnected', error: error.message });
        return;
      }
      if (!device || !isRepOneName(device.name ?? device.localName)) return;
      const entry = { id: device.id, name: displayName(device.name ?? device.localName), rssi: device.rssi };
      const found = get().found;
      const idx = found.findIndex((d) => d.id === device.id);
      set({ found: idx === -1 ? [...found, entry] : found.map((d, i) => (i === idx ? entry : d)) });
    });
  }

  async stopScan(): Promise<void> {
    await this.manager?.stopDeviceScan();
    if (get().status === 'scanning') set({ status: 'disconnected' });
  }

  async connect(deviceId: string, name?: string): Promise<void> {
    const m = this.manager;
    if (!m) return;
    this.stopDemo();
    await m.stopDeviceScan();
    this.wantConnected = true;
    this.clearReconnect();
    set({ status: 'connecting', error: null, deviceId, deviceName: name ?? get().deviceName });
    try {
      let device = await m.connectToDevice(deviceId, { timeout: 10000 });
      device = await device.discoverAllServicesAndCharacteristics();
      if (Platform.OS === 'android') {
        await m.requestConnectionPriorityForDevice(deviceId, ConnectionPriority.High).catch(() => {});
        await m.requestMTUForDevice(deviceId, MTU).catch(() => {});
      }
      await this.setupDevice(device);
      kv.set(LAST_DEVICE_KEY, deviceId);
    } catch (e) {
      set({ error: e instanceof Error ? e.message : String(e) });
      this.handleDisconnect();
    }
  }

  async disconnect(): Promise<void> {
    this.wantConnected = false;
    this.clearReconnect();
    if (get().demo) {
      this.stopDemo();
      return;
    }
    const id = get().deviceId;
    this.teardownSubs();
    if (id) await this.manager?.cancelDeviceConnection(id).catch(() => {});
    kv.set(LAST_DEVICE_KEY, null);
    set({ status: 'disconnected', battery: null });
  }

  private async autoConnect() {
    const s = get();
    if (s.demo || s.status === 'connected' || s.status === 'connecting') return;
    const last = kv.get(LAST_DEVICE_KEY);
    if (last && (await this.requestPermissions())) void this.connect(last);
  }

  private async setupDevice(device: Device) {
    const m = this.manager!;
    const info = parseDeviceInfo(
      (await device.readCharacteristicForService(DEVICE_SERVICE, DEVICE_INFO_CHARACTERISTIC)).value ?? '',
    );
    if (info.formatVersion > MAX_FORMAT_VERSION) {
      throw new Error(`Sensor uses data format v${info.formatVersion}; this app supports up to v${MAX_FORMAT_VERSION}.`);
    }
    let battery: number | null = null;
    try {
      const b = await device.readCharacteristicForService(BATTERY_SERVICE, BATTERY_CHARACTERISTIC);
      battery = b.value ? base64ToBytes(b.value)[0] : null;
    } catch {
      // older firmware has no battery service
    }
    this.teardownSubs();
    this.subs.push(
      m.onDeviceDisconnected(device.id, () => this.handleDisconnect()),
      device.monitorCharacteristicForService(REP_SERVICE, REP_SUMMARY_CHARACTERISTIC, (err, c) => {
        if (err || !c?.value) return;
        this.emit(parseRepPacket(c.value));
      }),
    );
    try {
      this.subs.push(
        device.monitorCharacteristicForService(BATTERY_SERVICE, BATTERY_CHARACTERISTIC, (err, c) => {
          if (!err && c?.value) set({ battery: base64ToBytes(c.value)[0] });
        }),
      );
    } catch {
      // ignore
    }
    set({
      status: 'connected',
      deviceId: device.id,
      deviceName: device.name || device.localName ? displayName(device.name ?? device.localName) : get().deviceName,
      firmware: info.firmware,
      battery,
    });
  }

  private handleDisconnect() {
    this.teardownSubs();
    if (!this.wantConnected) {
      set({ status: 'disconnected' });
      return;
    }
    set({ status: 'reconnecting' });
    this.clearReconnect();
    this.reconnectTimer = setTimeout(() => {
      const id = get().deviceId;
      if (id && this.wantConnected) void this.connect(id);
    }, RECONNECT_DELAY_MS);
  }

  private teardownSubs() {
    this.subs.forEach((s) => s.remove());
    this.subs = [];
  }

  private clearReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  // --- demo sensor ---

  startDemo(): void {
    void this.manager?.stopDeviceScan();
    this.stopDemo();
    set({
      status: 'connected',
      demo: true,
      deviceId: 'demo',
      deviceName: 'RepOne #DEMO (simulated)',
      firmware: 'demo',
      battery: 87,
      error: null,
    });
    let repId = Math.floor(Math.random() * 1000);
    const runSet = () => {
      const start = 0.6 + Math.random() * 0.1;
      for (let i = 0; i < 5; i++) {
        this.demoTimers.push(
          setTimeout(() => {
            const v = start - i * (0.04 + Math.random() * 0.02);
            repId += 1;
            this.emit({
              deviceRepId: repId,
              repNumber: i + 1,
              meanVelocity: Math.round(v * 100) / 100,
              peakVelocity: Math.round((v + 0.35) * 100) / 100,
              romMm: 520 + Math.round(Math.random() * 40),
              peakHeight: 0,
              duration: 900 + i * 80,
            });
          }, 3000 * (i + 1)),
        );
      }
      // rest, then the next set
      this.demoTimers.push(setTimeout(runSet, 3000 * 5 + 45000));
    };
    runSet();
  }

  stopDemo(): void {
    this.demoTimers.forEach(clearTimeout);
    this.demoTimers = [];
    if (get().demo) set({ status: 'disconnected', demo: false, deviceId: null, deviceName: null, battery: null });
  }
}

export const sensor = new SensorService();
