'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Link from 'next/link';
import { formatDistanceToNow, format } from 'date-fns';
import {
  MapPin,
  Navigation,
  Clock,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Activity,
  FileText,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import api from '@/lib/api/axios';
import { getApiBase } from '@/lib/proofUtils';

const MAPBOX_TOKEN =
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN ||
  '';

function parseLocationJson(raw?: string | null): { latitude?: number; longitude?: number; address?: string } | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
      return parsed;
    }
  } catch {
    // ignore invalid json
  }
  return null;
}

function getWsToken(contextToken?: string | null): string | null {
  if (contextToken) return contextToken;
  if (typeof window === 'undefined') return null;
  return (
    localStorage.getItem('accessToken') ||
    localStorage.getItem('token') ||
    localStorage.getItem('dev_accessToken') ||
    localStorage.getItem('cookie_accessToken') ||
    null
  );
}

interface LiveTicketTrackingPanelProps {
  ticket: any;
  onTicketUpdated?: () => void;
}

export function LiveTicketTrackingPanel({ ticket, onTicketUpdated }: LiveTicketTrackingPanelProps) {
  const { accessToken } = useAuth();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const [liveState, setLiveState] = useState<any>(() => ({
    status: ticket?.status,
    isLiveTrackingActive: Boolean(ticket?.isLiveTrackingActive),
    liveLatitude: ticket?.liveLatitude ?? null,
    liveLongitude: ticket?.liveLongitude ?? null,
    liveLocationAddress: ticket?.liveLocationAddress ?? null,
    liveLocationAccuracy: ticket?.liveLocationAccuracy ?? null,
    liveLocationUpdatedAt: ticket?.liveLocationUpdatedAt ?? null,
  }));
  const [wsConnected, setWsConnected] = useState(false);

  useEffect(() => {
    setLiveState({
      status: ticket?.status,
      isLiveTrackingActive: Boolean(ticket?.isLiveTrackingActive),
      liveLatitude: ticket?.liveLatitude ?? null,
      liveLongitude: ticket?.liveLongitude ?? null,
      liveLocationAddress: ticket?.liveLocationAddress ?? null,
      liveLocationAccuracy: ticket?.liveLocationAccuracy ?? null,
      liveLocationUpdatedAt: ticket?.liveLocationUpdatedAt ?? null,
    });
  }, [
    ticket?.id,
    ticket?.status,
    ticket?.isLiveTrackingActive,
    ticket?.liveLatitude,
    ticket?.liveLongitude,
    ticket?.liveLocationAddress,
    ticket?.liveLocationAccuracy,
    ticket?.liveLocationUpdatedAt,
  ]);

  // Subscribe to WebSocket live location updates + fallback poll when live tracking is active
  useEffect(() => {
    if (!ticket?.id) return;
    const token = getWsToken(accessToken);
    let ws: WebSocket | null = null;
    let pollTimer: any = null;

    const refreshFromApi = async () => {
      try {
        const res = await api.get(`/tickets/${ticket.id}`);
        const t = res.data?.data ?? res.data;
        if (t) {
          setLiveState({
            status: t.status,
            isLiveTrackingActive: Boolean(t.isLiveTrackingActive),
            liveLatitude: t.liveLatitude ?? null,
            liveLongitude: t.liveLongitude ?? null,
            liveLocationAddress: t.liveLocationAddress ?? null,
            liveLocationAccuracy: t.liveLocationAccuracy ?? null,
            liveLocationUpdatedAt: t.liveLocationUpdatedAt ?? null,
          });
        }
      } catch {
        // ignore transient refresh error
      }
    };

    if (token) {
      try {
        const base = getApiBase();
        const wsBase = base.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
        ws = new WebSocket(`${wsBase}/api/notifications/ws?token=${encodeURIComponent(token)}`);
        ws.onopen = () => setWsConnected(true);
        ws.onclose = () => setWsConnected(false);
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (
              (msg.type === 'TICKET_LOCATION_UPDATE' || msg.type === 'TICKET_STATUS_UPDATE') &&
              Number(msg.ticketId) === Number(ticket.id) &&
              msg.data
            ) {
              setLiveState((prev: any) => ({
                ...prev,
                ...msg.data,
              }));
              if (msg.type === 'TICKET_STATUS_UPDATE' && onTicketUpdated) {
                onTicketUpdated();
              }
            }
          } catch {
            // ignore non-json message
          }
        };
      } catch {
        setWsConnected(false);
      }
    }

    if (liveState.isLiveTrackingActive) {
      pollTimer = setInterval(refreshFromApi, 25000);
    }

    return () => {
      if (ws) ws.close();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [ticket?.id, accessToken, liveState.isLiveTrackingActive]);

  const startLoc = useMemo(() => parseLocationJson(ticket?.onsiteStartLocation), [ticket?.onsiteStartLocation]);
  const endLoc = useMemo(() => parseLocationJson(ticket?.onsiteEndLocation), [ticket?.onsiteEndLocation]);

  const trailPoints = useMemo(() => {
    const pts: Array<{ lng: number; lat: number; label: string; time?: string }> = [];
    if (startLoc?.latitude && startLoc?.longitude) {
      pts.push({
        lat: startLoc.latitude,
        lng: startLoc.longitude,
        label: 'Visit Started',
        time: ticket?.visitStartedAt,
      });
    }
    if (Array.isArray(ticket?.onsiteVisitLogs)) {
      ticket.onsiteVisitLogs.forEach((log: any) => {
        const lat = Number(log.latitude);
        const lng = Number(log.longitude);
        if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
          pts.push({
            lat,
            lng,
            label: String(log.event || 'PING').replace(/_/g, ' '),
            time: log.createdAt,
          });
        }
      });
    }
    if (liveState.liveLatitude != null && liveState.liveLongitude != null) {
      pts.push({
        lat: Number(liveState.liveLatitude),
        lng: Number(liveState.liveLongitude),
        label: liveState.isLiveTrackingActive ? 'Live Position' : 'Last Known Position',
        time: liveState.liveLocationUpdatedAt,
      });
    } else if (endLoc?.latitude && endLoc?.longitude) {
      pts.push({
        lat: endLoc.latitude,
        lng: endLoc.longitude,
        label: 'Completed Position',
        time: ticket?.visitCompletedDate,
      });
    }
    return pts;
  }, [startLoc, endLoc, ticket?.onsiteVisitLogs, liveState]);

  const currentPoint = trailPoints[trailPoints.length - 1] || null;

  // Render Mapbox GL mini tracking map when at least 1 coordinate exists
  useEffect(() => {
    if (!currentPoint || !mapContainerRef.current) return;
    let cancelled = false;

    const ensureMapboxCss = () => {
      if (!document.querySelector('link[href*="mapbox-gl.css"]')) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'https://api.mapbox.com/mapbox-gl-js/v2.15.0/mapbox-gl.css';
        document.head.appendChild(link);
      }
    };

    const initMap = () => {
      if (cancelled || !mapContainerRef.current || !(window as any).mapboxgl) return;
      const mapboxgl = (window as any).mapboxgl;
      mapboxgl.accessToken = MAPBOX_TOKEN;

      if (mapRef.current) {
        try { mapRef.current.remove(); } catch {}
      }

      const map = new mapboxgl.Map({
        container: mapContainerRef.current,
        style: 'mapbox://styles/mapbox/streets-v12',
        center: [currentPoint.lng, currentPoint.lat],
        zoom: 13,
      });
      mapRef.current = map;
      map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');

      map.on('load', () => {
        if (cancelled) return;
        if (trailPoints.length >= 2) {
          map.addSource('live-trail', {
            type: 'geojson',
            data: {
              type: 'Feature',
              properties: {},
              geometry: {
                type: 'LineString',
                coordinates: trailPoints.map((p) => [p.lng, p.lat]),
              },
            },
          });
          map.addLayer({
            id: 'live-trail-line',
            type: 'line',
            source: 'live-trail',
            paint: {
              'line-color': '#4F6A64',
              'line-width': 4,
              'line-opacity': 0.85,
            },
          });
        }

        // Start marker
        if (trailPoints[0] && trailPoints.length > 1) {
          new mapboxgl.Marker({ color: '#6F8A9D' })
            .setLngLat([trailPoints[0].lng, trailPoints[0].lat])
            .setPopup(new mapboxgl.Popup().setText('Start: ' + trailPoints[0].label))
            .addTo(map);
        }

        // Current/Live marker
        new mapboxgl.Marker({ color: liveState.isLiveTrackingActive ? '#10b981' : '#CE9F6B' })
          .setLngLat([currentPoint.lng, currentPoint.lat])
          .setPopup(new mapboxgl.Popup().setText(currentPoint.label))
          .addTo(map);

        if (trailPoints.length >= 2) {
          const bounds = new mapboxgl.LngLatBounds();
          trailPoints.forEach((p) => bounds.extend([p.lng, p.lat]));
          map.fitBounds(bounds, { padding: 40, maxZoom: 14 });
        }
      });
    };

    ensureMapboxCss();
    if ((window as any).mapboxgl) {
      requestAnimationFrame(initMap);
    } else {
      let script = document.getElementById('mapbox-gl-js') as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement('script');
        script.id = 'mapbox-gl-js';
        script.src = 'https://api.mapbox.com/mapbox-gl-js/v2.15.0/mapbox-gl.js';
        script.onload = () => requestAnimationFrame(initMap);
        document.body.appendChild(script);
      } else {
        script.addEventListener('load', () => requestAnimationFrame(initMap));
      }
    }

    return () => {
      cancelled = true;
      if (mapRef.current) {
        try { mapRef.current.remove(); } catch {}
        mapRef.current = null;
      }
    };
  }, [currentPoint?.lat, currentPoint?.lng, trailPoints.length, liveState.isLiveTrackingActive]);

  const phases = [
    { key: 'assigned', label: 'Assigned', time: ticket?.assignmentRespondedAt || ticket?.createdAt, done: true },
    { key: 'started', label: 'Traveling', time: ticket?.visitStartedAt, done: Boolean(ticket?.visitStartedAt) },
    { key: 'reached', label: 'Arrived', time: ticket?.visitReachedAt, done: Boolean(ticket?.visitReachedAt) },
    { key: 'working', label: 'Onsite Work', time: ticket?.visitInProgressAt, done: Boolean(ticket?.visitInProgressAt) },
    { key: 'resolved', label: 'Resolved', time: ticket?.visitResolvedAt || ticket?.resolvedAt, done: Boolean(ticket?.visitResolvedAt || ticket?.resolvedAt) },
    { key: 'completed', label: 'Completed', time: ticket?.visitCompletedDate, done: Boolean(ticket?.visitCompletedDate) },
  ];

  const hasAnyVisitData = Boolean(
    liveState.isLiveTrackingActive || currentPoint || ticket?.visitStartedAt || ticket?.visitReachedAt
  );

  return (
    <Card className="border-0 shadow-xl bg-white overflow-hidden">
      <CardHeader className="bg-gradient-to-r from-[#546A7A] to-[#4F6A64] text-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-white/20">
              <Navigation className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base sm:text-lg font-bold">Live Field Tracking</CardTitle>
              <p className="text-xs text-white/80">
                Real-time engineer GPS &amp; onsite visit milestones
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {liveState.isLiveTrackingActive ? (
              <Badge className="bg-emerald-500 text-white border-0 shadow-sm flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                Live Tracking On {wsConnected ? '• WS' : ''}
              </Badge>
            ) : (
              <Badge className="bg-white/20 text-white border-0 text-xs">
                {hasAnyVisitData ? 'Visit Snapshot' : 'No Visit Started Yet'}
              </Badge>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-5 space-y-4">
        {/* Phase Stepper */}
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          {phases.map((p) => (
            <div
              key={p.key}
              className={`p-2 rounded-xl border text-center transition-all ${
                p.done
                  ? 'bg-[#82A094]/15 border-[#82A094]/50 text-[#4F6A64]'
                  : 'bg-gray-50 border-gray-200 text-gray-400'
              }`}
            >
              <div className="text-[11px] font-bold truncate">{p.label}</div>
              <div className="text-[10px] mt-0.5 truncate">
                {p.time ? format(new Date(p.time), 'hh:mm a') : '—'}
              </div>
            </div>
          ))}
        </div>

        {/* Live Coordinate Summary + Map */}
        {currentPoint ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#96AEC2]/10 border border-[#96AEC2]/40">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <MapPin className="h-4 w-4 text-[#4F6A64] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#546A7A] break-words">
                    {liveState.liveLocationAddress || startLoc?.address || 'GPS Coordinates Captured'}
                  </p>
                  <p className="text-[11px] font-mono text-[#5D6E73] mt-0.5">
                    {currentPoint.lat.toFixed(5)}, {currentPoint.lng.toFixed(5)}
                    {liveState.liveLocationUpdatedAt &&
                      ` • Updated ${formatDistanceToNow(new Date(liveState.liveLocationUpdatedAt), { addSuffix: true })}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {liveState.liveLocationAccuracy != null && (
                  <Badge
                    variant="outline"
                    className={
                      liveState.liveLocationAccuracy <= 100
                        ? 'bg-[#82A094]/15 text-[#4F6A64] border-[#82A094]/40 text-[11px]'
                        : 'bg-[#CE9F6B]/15 text-[#976E44] border-[#CE9F6B]/40 text-[11px]'
                    }
                  >
                    ±{Math.round(liveState.liveLocationAccuracy)}m
                  </Badge>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    window.open(`https://www.google.com/maps?q=${currentPoint.lat},${currentPoint.lng}`, '_blank')
                  }
                  className="h-8 text-xs"
                >
                  <ExternalLink className="h-3 w-3 mr-1" />
                  Google Maps
                </Button>
              </div>
            </div>

            <div
              ref={mapContainerRef}
              className="w-full h-56 sm:h-64 rounded-xl border border-[#AEBFC3]/40 overflow-hidden bg-slate-100"
            />
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-gray-50 border border-dashed border-gray-200 text-center text-xs text-[#757777]">
            GPS pins and route breadcrumbs will appear here automatically once the service engineer starts travel or onsite work.
          </div>
        )}
      </CardContent>
    </Card>
  );
}
