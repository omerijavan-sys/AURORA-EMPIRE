import { useCallback, useEffect, useRef, useState } from 'react';
import { G, isIOS, toVehicle } from '../utils/motion';
import type { Mount } from '../utils/motion';
import { demoAt } from '../utils/demo';

export type Mode = 'live' | 'demo';
export type GpsStatus = 'idle' | 'searching' | 'ok' | 'stale' | 'denied' | 'unsupported' | 'sim';
export type MotionStatus = 'unsupported' | 'needs-permission' | 'waiting' | 'ok' | 'denied' | 'sim';

export interface Peaks {
  kmh: number;
  accel: number;
  brake: number;
  left: number;
  right: number;
}

export interface TelemetryState {
  kmh: number; // smoothed for display
  mph: number;
  gLong: number; // + accelerating, − braking
  gLat: number; // + right, − left
  heading: number | null;
  accuracy: number | null;
  gps: GpsStatus;
  motion: MotionStatus;
  peaks: Peaks;
}

const ZERO_PEAKS: Peaks = { kmh: 0, accel: 0, brake: 0, left: 0, right: 0 };
const INITIAL: TelemetryState = {
  kmh: 0, mph: 0, gLong: 0, gLat: 0, heading: null, accuracy: null, gps: 'idle', motion: 'waiting', peaks: ZERO_PEAKS,
};

type PermissionedEvent = { requestPermission?: () => Promise<'granted' | 'denied'> };
const motionApi = (): PermissionedEvent | null =>
  typeof DeviceMotionEvent !== 'undefined' ? (DeviceMotionEvent as unknown as PermissionedEvent) : null;
const orientationApi = (): PermissionedEvent | null =>
  typeof DeviceOrientationEvent !== 'undefined' ? (DeviceOrientationEvent as unknown as PermissionedEvent) : null;

const initialMotion = (): MotionStatus => {
  const api = motionApi();
  if (!api) return 'unsupported';
  return typeof api.requestPermission === 'function' ? 'needs-permission' : 'waiting';
};

const screenAngle = (): number => {
  const a = window.screen.orientation?.angle;
  if (typeof a === 'number') return a;
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === 'number' ? legacy : 0;
};

export interface TelemetryApi {
  state: TelemetryState;
  requestMotion: () => Promise<void>;
  calibrate: () => void;
  resetPeaks: () => void;
}

/**
 * Live GPS speed (watchPosition, high accuracy), longitudinal/lateral G from DeviceMotion,
 * compass from DeviceOrientation, or a built-in demo-track simulator.
 * `onSample(timestampMs, speedKmh)` receives every raw speed sample for the sprint timer.
 */
export function useTelemetry(active: boolean, mode: Mode, mount: Mount, onSample: (t: number, kmh: number) => void): TelemetryApi {
  const sampleRef = useRef(onSample);
  sampleRef.current = onSample;
  const mountRef = useRef(mount);
  mountRef.current = mount;

  const raw = useRef({
    kmh: 0, fixAt: 0, accuracy: null as number | null, heading: null as number | null, compass: null as number | null,
    long: 0, lat: 0, offLong: 0, offLat: 0, haveMotion: false, stillTicks: 0,
    lastPos: null as { lat: number; lon: number; t: number } | null,
  });
  const disp = useRef({ kmh: 0 });
  const peaks = useRef<Peaks>({ ...ZERO_PEAKS });
  const [motionStatus, setMotionStatus] = useState<MotionStatus>(initialMotion);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>('idle');
  const [state, setState] = useState<TelemetryState>(INITIAL);

  const requestMotion = useCallback(async () => {
    try {
      const m = motionApi();
      const o = orientationApi();
      let result: 'granted' | 'denied' = 'granted';
      if (m && typeof m.requestPermission === 'function') result = await m.requestPermission();
      if (o && typeof o.requestPermission === 'function') {
        const r = await o.requestPermission();
        if (r !== 'granted') result = 'denied';
      }
      setMotionStatus(result === 'granted' ? 'waiting' : 'denied');
    } catch {
      setMotionStatus('denied');
    }
  }, []);

  const calibrate = useCallback(() => {
    raw.current.offLong = raw.current.long;
    raw.current.offLat = raw.current.lat;
  }, []);

  const resetPeaks = useCallback(() => {
    peaks.current = { ...ZERO_PEAKS };
  }, []);

  // Sensors (live mode).
  useEffect(() => {
    if (!active || mode !== 'live') return;
    const r = raw.current;
    r.long = r.lat = r.offLong = r.offLat = 0;
    r.haveMotion = false;
    r.lastPos = null;
    r.fixAt = 0;
    setGpsStatus('searching');

    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null || a.y == null || a.z == null) return;
      const k = isIOS() ? -1 : 1; // iOS reports gravity with the opposite sign
      const v = toVehicle(a.x * k, a.y * k, a.z * k, screenAngle(), mountRef.current);
      if (!r.haveMotion) {
        r.long = v.long;
        r.lat = v.lat;
        r.haveMotion = true;
        r.offLong = v.long;
        r.offLat = v.lat;
        setMotionStatus('ok');
      } else {
        r.long += (v.long - r.long) * 0.3;
        r.lat += (v.lat - r.lat) * 0.3;
      }
    };
    const onOrientation = (e: DeviceOrientationEvent) => {
      const ios = (e as unknown as { webkitCompassHeading?: number }).webkitCompassHeading;
      if (typeof ios === 'number') r.compass = ios;
      else if (e.absolute && e.alpha != null) r.compass = (360 - e.alpha) % 360;
    };
    window.addEventListener('devicemotion', onMotion);
    window.addEventListener('deviceorientation', onOrientation);

    let watch: number | null = null;
    if (!('geolocation' in navigator)) {
      setGpsStatus('unsupported');
    } else {
      watch = navigator.geolocation.watchPosition(
        (pos) => {
          const c = pos.coords;
          const t = pos.timestamp || Date.now();
          let kmh: number;
          if (c.speed != null && !Number.isNaN(c.speed)) {
            kmh = c.speed * 3.6;
          } else if (r.lastPos && t > r.lastPos.t && (c.accuracy ?? 99) < 50) {
            const R = 6371000;
            const dLat = ((c.latitude - r.lastPos.lat) * Math.PI) / 180;
            const dLon = ((c.longitude - r.lastPos.lon) * Math.PI) / 180;
            const h = Math.sin(dLat / 2) ** 2 + Math.cos((r.lastPos.lat * Math.PI) / 180) * Math.cos((c.latitude * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
            kmh = ((2 * R * Math.asin(Math.sqrt(h))) / ((t - r.lastPos.t) / 1000)) * 3.6;
          } else {
            kmh = 0;
          }
          r.lastPos = { lat: c.latitude, lon: c.longitude, t };
          if (kmh < 1) kmh = 0; // GPS noise floor while parked
          r.kmh = kmh;
          r.fixAt = Date.now();
          r.accuracy = c.accuracy ?? null;
          if (kmh > 3 && c.heading != null && !Number.isNaN(c.heading)) r.heading = c.heading;
          setGpsStatus('ok');
          sampleRef.current(t, kmh);
        },
        (err) => setGpsStatus(err.code === 1 ? 'denied' : 'searching'),
        { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
      );
    }
    return () => {
      window.removeEventListener('devicemotion', onMotion);
      window.removeEventListener('deviceorientation', onOrientation);
      if (watch !== null) navigator.geolocation.clearWatch(watch);
      r.kmh = 0;
      disp.current.kmh = 0;
    };
  }, [active, mode]);

  // Demo track simulator.
  useEffect(() => {
    if (!active || mode !== 'demo') return;
    const r = raw.current;
    r.long = r.lat = r.offLong = r.offLat = 0;
    r.heading = 90;
    r.accuracy = 3;
    r.haveMotion = true;
    const start = Date.now();
    const id = window.setInterval(() => {
      const now = Date.now();
      const d = demoAt((now - start) / 1000);
      r.kmh = d.kmh;
      r.fixAt = now;
      r.long = d.gLong * G;
      r.lat = d.gLat * G;
      sampleRef.current(now, d.kmh);
    }, 100);
    return () => {
      window.clearInterval(id);
      r.kmh = 0;
      disp.current.kmh = 0;
    };
  }, [active, mode]);

  // Render tick at 20 Hz: smoothing, auto-zeroing, peaks.
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => {
      const r = raw.current;
      const now = Date.now();
      const fresh = mode === 'demo' || now - r.fixAt < 6000;
      const target = fresh ? r.kmh : 0;
      disp.current.kmh += (target - disp.current.kmh) * (mode === 'demo' ? 0.6 : 0.3);
      if (Math.abs(target - disp.current.kmh) < 0.05) disp.current.kmh = target;

      // While GPS says we are parked, keep the G sensor zeroed (handles mount tilt and drift).
      if (mode === 'live' && r.haveMotion && fresh && r.kmh === 0) {
        r.stillTicks++;
        if (r.stillTicks > 30) {
          r.offLong += (r.long - r.offLong) * 0.05;
          r.offLat += (r.lat - r.offLat) * 0.05;
        }
      } else {
        r.stillTicks = 0;
      }
      const gLong = (r.long - r.offLong) / G;
      const gLat = (r.lat - r.offLat) / G;
      const p = peaks.current;
      p.kmh = Math.max(p.kmh, disp.current.kmh);
      p.accel = Math.max(p.accel, gLong);
      p.brake = Math.max(p.brake, -gLong);
      p.right = Math.max(p.right, gLat);
      p.left = Math.max(p.left, -gLat);

      setState({
        kmh: disp.current.kmh,
        mph: disp.current.kmh * 0.621371,
        gLong,
        gLat,
        heading: r.heading ?? r.compass,
        accuracy: r.accuracy,
        gps: mode === 'demo' ? 'sim' : r.fixAt === 0 ? 'searching' : fresh ? 'ok' : 'stale',
        motion: mode === 'demo' ? 'sim' : motionStatus,
        peaks: { ...p },
      });
    }, 50);
    return () => window.clearInterval(id);
  }, [active, mode, motionStatus]);

  // Reflect hard errors (denied/unsupported) over the computed status.
  const gps: GpsStatus = mode === 'live' && (gpsStatus === 'denied' || gpsStatus === 'unsupported') ? gpsStatus : state.gps;
  return { state: { ...state, gps, motion: mode === 'demo' ? 'sim' : motionStatus === 'ok' ? 'ok' : motionStatus }, requestMotion, calibrate, resetPeaks };
}
