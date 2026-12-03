'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import locationService, { GPSLocation } from '@/services/LocationService';
import api from '@/lib/api/axios';

const ACTIVE_ONSITE_STATUSES = new Set([
  'ONSITE_VISIT_STARTED',
  'ONSITE_VISIT_REACHED',
  'ONSITE_VISIT_IN_PROGRESS',
]);

function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface LiveTrackableTicket {
  id: number;
  ticketNumber?: number;
  title?: string;
  status: string;
  isLiveTrackingActive?: boolean;
}

export function useLiveTicketTracking(tickets: LiveTrackableTicket[], enabled = true) {
  const [isPaused, setIsPaused] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [lastPingAt, setLastPingAt] = useState<Date | null>(null);
  const [lastCoords, setLastCoords] = useState<{ latitude: number; longitude: number; accuracy?: number } | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const lastSentRef = useRef<{ time: number; lat: number; lng: number }>({
    time: 0,
    lat: 0,
    lng: 0,
  });
  const activeTicketsRef = useRef<LiveTrackableTicket[]>([]);

  const activeTickets = tickets.filter(
    (t) => t && (t.isLiveTrackingActive || ACTIVE_ONSITE_STATUSES.has(t.status))
  );
  activeTicketsRef.current = activeTickets;

  const activeIdsKey = activeTickets.map((t) => t.id).sort().join(',');

  const sendPing = useCallback(async (loc: GPSLocation, force = false) => {
    const targets = activeTicketsRef.current;
    if (!targets.length) return;

    const now = Date.now();
    const elapsed = now - lastSentRef.current.time;
    const moved = lastSentRef.current.time > 0
      ? distanceMeters(lastSentRef.current.lat, lastSentRef.current.lng, loc.latitude, loc.longitude)
      : 9999;

    // Throttle to >= 45s OR >= 100m movement unless forced
    if (!force && elapsed < 45000 && moved < 100) {
      return;
    }

    lastSentRef.current = { time: now, lat: loc.latitude, lng: loc.longitude };
    setLastCoords({ latitude: loc.latitude, longitude: loc.longitude, accuracy: loc.accuracy });

    try {
      await Promise.allSettled(
        targets.map((t) =>
          api.post(`/tickets/${t.id}/live-location`, {
            latitude: loc.latitude,
            longitude: loc.longitude,
            accuracy: loc.accuracy,
          })
        )
      );
      setLastPingAt(new Date());
      setLastError(null);
    } catch (err: any) {
      setLastError(err?.message || 'Failed to push live location');
    }
  }, []);

  const pingNow = useCallback(async () => {
    try {
      const loc = await locationService.getCurrentLocation({ enableHighAccuracy: true, timeout: 6000 });
      await sendPing(loc, true);
    } catch (err: any) {
      setLastError(err?.message || 'GPS unavailable');
    }
  }, [sendPing]);

  useEffect(() => {
    if (!enabled || isPaused || !activeIdsKey) {
      locationService.stopWatching();
      setIsSharing(false);
      return;
    }

    let cancelled = false;
    setIsSharing(true);

    // Send an immediate ping and then watch continuous GPS changes
    locationService
      .getCurrentLocation({ enableHighAccuracy: true, timeout: 6000, maximumAge: 15000 })
      .then((loc) => {
        if (!cancelled) sendPing(loc, true);
      })
      .catch(() => null);

    locationService
      .watchLocation((loc) => {
        if (!cancelled) {
          sendPing(loc, false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLastError(err?.message || 'Unable to start live GPS watcher');
          setIsSharing(false);
        }
      });

    return () => {
      cancelled = true;
      locationService.stopWatching();
      setIsSharing(false);
    };
  }, [enabled, isPaused, activeIdsKey, sendPing]);

  return {
    activeTickets,
    isSharing,
    isPaused,
    setIsPaused,
    lastPingAt,
    lastCoords,
    lastError,
    pingNow,
  };
}
