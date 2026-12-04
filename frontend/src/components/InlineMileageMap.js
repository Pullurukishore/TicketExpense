'use client';

import { useEffect, useRef, useState } from 'react';
import { reverseGeocode, getDrivingRoute } from '@/lib/mapbox';
import MapboxAutocomplete from './MapboxAutocomplete';
import {
  IconMapPin,
  IconCrosshair,
  IconArrowsExchange,
  IconNavigation,
  IconPlus,
  IconTrash,
} from './icons';
import styles from './InlineMileageMap.module.css';

const MAPBOX_TOKEN =
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN ||
  '';

/**
 * @param {{
 *   fromLocation?: string;
 *   toLocation?: string;
 *   fromCoords?: [number, number] | null;
 *   toCoords?: [number, number] | null;
 *   distanceKm?: string | number;
 *   isRoundTrip?: boolean;
 *   ratePerKm?: number;
 *   amount?: string | number;
 *   compact?: boolean;
 *   onChange?: (data: any) => void;
 * }} props
 */
export default function InlineMileageMap({
  fromLocation = '',
  toLocation = '',
  fromCoords = null,
  toCoords = null,
  distanceKm = '',
  isRoundTrip = false,
  ratePerKm = 5.0,
  amount = '',
  compact = false,
  onChange,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerFromRef = useRef(null);
  const markerToRef = useRef(null);
  const stopMarkersRef = useRef({});

  const [fromText, setFromText] = useState(fromLocation || '');
  const [toText, setToText] = useState(toLocation || '');
  const [currentFromCoords, setCurrentFromCoords] = useState(fromCoords);
  const [currentToCoords, setCurrentToCoords] = useState(toCoords);
  const [roundTrip, setRoundTrip] = useState(isRoundTrip);
  const [rate, setRate] = useState(ratePerKm || 5.0);

  // Intermediate stops (Via points / detours)
  // Array of { id: string, text: string, coords: [lng, lat] | null }
  const [stops, setStops] = useState([]);
  const stopsRef = useRef([]);
  stopsRef.current = stops;

  // Active target for map click: 'from', 'to', or 'stop-<id>'
  const [activeTarget, setActiveTarget] = useState(fromCoords && !toCoords ? 'to' : 'from');

  const [isGeocodingFrom, setIsGeocodingFrom] = useState(false);
  const [isGeocodingTo, setIsGeocodingTo] = useState(false);
  const [geocodingStops, setGeocodingStops] = useState({});

  // Multiple alternative routes support
  const [availableRoutes, setAvailableRoutes] = useState([]);
  const [selectedRouteIndex, setSelectedRouteIndex] = useState(0);

  const [calculatedDistance, setCalculatedDistance] = useState(distanceKm || '');
  const [routeSummary, setRouteSummary] = useState('');
  const [durationText, setDurationText] = useState('');
  const [isRouting, setIsRouting] = useState(false);
  const [mapReady, setMapReady] = useState(false);

  // Synchronous Refs for all critical data to eliminate stale closures
  const fromTextRef = useRef(fromLocation || '');
  fromTextRef.current = fromText;
  const toTextRef = useRef(toLocation || '');
  toTextRef.current = toText;
  const fromCoordsRef = useRef(fromCoords);
  fromCoordsRef.current = currentFromCoords;
  const toCoordsRef = useRef(toCoords);
  toCoordsRef.current = currentToCoords;
  const roundTripRef = useRef(roundTrip);
  roundTripRef.current = roundTrip;
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const activeTargetRef = useRef(activeTarget);
  activeTargetRef.current = activeTarget;
  const lastAutoRoutePairRef = useRef('');
  const calculatedDistanceRef = useRef(calculatedDistance);
  calculatedDistanceRef.current = calculatedDistance;

  // Sync internal state when external props change
  useEffect(() => {
    if (fromLocation !== undefined && fromLocation !== fromTextRef.current) {
      setFromText(fromLocation);
      fromTextRef.current = fromLocation;
    }
  }, [fromLocation]);

  useEffect(() => {
    if (toLocation !== undefined && toLocation !== toTextRef.current) {
      setToText(toLocation);
      toTextRef.current = toLocation;
    }
  }, [toLocation]);

  useEffect(() => {
    if (distanceKm !== undefined && String(distanceKm || '') !== String(calculatedDistanceRef.current || '')) {
      setCalculatedDistance(distanceKm || '');
      calculatedDistanceRef.current = distanceKm || '';
    }
  }, [distanceKm]);

  useEffect(() => {
    setCurrentFromCoords(fromCoords);
    fromCoordsRef.current = fromCoords;
    if (mapReady && mapInstanceRef.current) {
      if (fromCoords) {
        updateMarker('from', fromCoords, mapInstanceRef.current);
        if (!toCoordsRef.current) {
          mapInstanceRef.current.flyTo({ center: fromCoords, zoom: 12, essential: true });
        }
      } else if (markerFromRef.current) {
        markerFromRef.current.remove();
        markerFromRef.current = null;
      }
    }
  }, [fromCoords, mapReady]);

  useEffect(() => {
    setCurrentToCoords(toCoords);
    toCoordsRef.current = toCoords;
    if (mapReady && mapInstanceRef.current) {
      if (toCoords) {
        updateMarker('to', toCoords, mapInstanceRef.current);
      } else if (markerToRef.current) {
        markerToRef.current.remove();
        markerToRef.current = null;
      }
    }
  }, [toCoords, mapReady]);

  // Auto-calculate driving route when both coordinates arrive (e.g. GPS + geocoded site)
  useEffect(() => {
    if (!mapReady || !mapInstanceRef.current || !fromCoords || !toCoords) return;
    const pairKey = `${fromCoords[0]},${fromCoords[1]}|${toCoords[0]},${toCoords[1]}`;
    if (lastAutoRoutePairRef.current === pairKey) return;
    calculateAndDraw(
      fromCoords,
      toCoords,
      fromTextRef.current,
      toTextRef.current,
      mapInstanceRef.current,
      roundTripRef.current,
      stopsRef.current
    );
  }, [fromCoords, toCoords, mapReady]);

  useEffect(() => {
    setRoundTrip(isRoundTrip);
    roundTripRef.current = isRoundTrip;
  }, [isRoundTrip]);

  useEffect(() => {
    if (ratePerKm) {
      setRate(ratePerKm);
      rateRef.current = ratePerKm;
    }
  }, [ratePerKm]);

  // Route calculation and rendering
  const calculateAndDraw = async (
    start = fromCoordsRef.current,
    end = toCoordsRef.current,
    overrideFromName = null,
    overrideToName = null,
    map = mapInstanceRef.current,
    isRound = roundTripRef.current,
    currentStops = stopsRef.current
  ) => {
    if (!start || !end) return;
    lastAutoRoutePairRef.current = `${start[0]},${start[1]}|${end[0]},${end[1]}`;
    setIsRouting(true);

    try {
      const validStopCoords = currentStops
        .map((s) => s.coords)
        .filter((c) => Array.isArray(c) && c.length >= 2);

      const data = await getDrivingRoute(start, end, validStopCoords);
      if (data && data.routes && data.routes.length > 0) {
        const routesList = data.routes;
        setAvailableRoutes(routesList);

        // Keep current selected route if still valid, or default to 0
        const chosenIndex = selectedRouteIndex < routesList.length ? selectedRouteIndex : 0;
        setSelectedRouteIndex(chosenIndex);
        const chosenRoute = routesList[chosenIndex];

        const singleDist = parseFloat(chosenRoute.distanceKm);
        const multiplier = isRound ? 2 : 1;
        const totalKm = (singleDist * multiplier).toFixed(2);
        const currentRate = rateRef.current || 5.0;
        const totalAmt = (parseFloat(totalKm) * currentRate).toFixed(2);

        setCalculatedDistance(totalKm);
        setDurationText(chosenRoute.durationText || '');
        const summary = chosenRoute.routeSummary || 'Direct Driving Route';
        setRouteSummary(summary);

        // Draw polyline on map
        if (map && map.getSource('inline-route') && chosenRoute.polyline) {
          map.getSource('inline-route').setData({
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: chosenRoute.polyline,
            },
          });

          // Zoom map to fit all points and route
          const bounds = new window.mapboxgl.LngLatBounds();
          bounds.extend(start);
          bounds.extend(end);
          validStopCoords.forEach((pt) => bounds.extend(pt));
          chosenRoute.polyline.forEach((pt) => bounds.extend(pt));
          map.fitBounds(bounds, { padding: 50, maxZoom: 15 });
        }

        const resolvedFrom = overrideFromName !== null ? overrideFromName : fromTextRef.current;
        const resolvedTo = overrideToName !== null ? overrideToName : toTextRef.current;

        // Notify parent with guaranteed non-stale values!
        if (onChange) {
          onChange({
            fromLocation: resolvedFrom,
            fromCoords: start,
            toLocation: resolvedTo,
            toCoords: end,
            distanceKm: totalKm,
            isRoundTrip: isRound,
            amount: totalAmt,
            routeSummary: summary,
          });
        }
      }
    } catch (err) {
      console.error('Inline mileage calculation error:', err);
    } finally {
      setIsRouting(false);
    }
  };

  // Switch to an alternative route
  const handleSelectRoute = (index) => {
    setSelectedRouteIndex(index);
    const chosenRoute = availableRoutes[index];
    if (!chosenRoute) return;

    const singleDist = parseFloat(chosenRoute.distanceKm);
    const multiplier = roundTripRef.current ? 2 : 1;
    const totalKm = (singleDist * multiplier).toFixed(2);
    const currentRate = rateRef.current || 5.0;
    const totalAmt = (parseFloat(totalKm) * currentRate).toFixed(2);

    setCalculatedDistance(totalKm);
    setDurationText(chosenRoute.durationText || '');
    setRouteSummary(chosenRoute.routeSummary || '');

    // Redraw polyline on map
    if (mapInstanceRef.current && mapInstanceRef.current.getSource('inline-route') && chosenRoute.polyline) {
      mapInstanceRef.current.getSource('inline-route').setData({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: chosenRoute.polyline,
        },
      });
    }

    if (onChange) {
      onChange({
        fromLocation: fromTextRef.current,
        fromCoords: fromCoordsRef.current,
        toLocation: toTextRef.current,
        toCoords: toCoordsRef.current,
        distanceKm: totalKm,
        isRoundTrip: roundTripRef.current,
        amount: totalAmt,
        routeSummary: chosenRoute.routeSummary,
      });
    }
  };

  // Set Origin Point (From)
  const handleSetFrom = async (coords, text = null, map = mapInstanceRef.current) => {
    if (!coords) return;
    setCurrentFromCoords(coords);
    fromCoordsRef.current = coords;

    if (map) {
      updateMarker('from', coords, map);
      if (!toCoordsRef.current) {
        map.flyTo({ center: coords, zoom: 12, essential: true });
      }
    }

    let finalName = text;
    if (!finalName) {
      setIsGeocodingFrom(true);
      try {
        const rev = await reverseGeocode(coords[0], coords[1]);
        finalName = rev ? rev.fullName : `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}`;
      } catch (e) {
        finalName = `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}`;
      } finally {
        setIsGeocodingFrom(false);
      }
    }

    setFromText(finalName);
    fromTextRef.current = finalName;

    if (toCoordsRef.current) {
      calculateAndDraw(coords, toCoordsRef.current, finalName, toTextRef.current, map);
    } else if (onChange) {
      onChange({
        fromLocation: finalName,
        fromCoords: coords,
        toLocation: toTextRef.current,
        toCoords: toCoordsRef.current,
        distanceKm: calculatedDistance,
        isRoundTrip: roundTripRef.current,
        amount: amount,
      });
    }
  };

  // Set Destination Point (To)
  const handleSetTo = async (coords, text = null, map = mapInstanceRef.current) => {
    if (!coords) return;
    setCurrentToCoords(coords);
    toCoordsRef.current = coords;

    if (map) {
      updateMarker('to', coords, map);
    }

    let finalName = text;
    if (!finalName) {
      setIsGeocodingTo(true);
      try {
        const rev = await reverseGeocode(coords[0], coords[1]);
        finalName = rev ? rev.fullName : `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}`;
      } catch (e) {
        finalName = `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}`;
      } finally {
        setIsGeocodingTo(false);
      }
    }

    setToText(finalName);
    toTextRef.current = finalName;

    if (fromCoordsRef.current) {
      calculateAndDraw(fromCoordsRef.current, coords, fromTextRef.current, finalName, map);
    } else if (onChange) {
      onChange({
        fromLocation: fromTextRef.current,
        fromCoords: fromCoordsRef.current,
        toLocation: finalName,
        toCoords: coords,
        distanceKm: calculatedDistance,
        isRoundTrip: roundTripRef.current,
        amount: amount,
      });
    }
  };

  // Set Intermediate Stop (Via Point)
  const handleSetStop = async (stopId, coords, text = null, map = mapInstanceRef.current) => {
    if (!coords) return;

    let finalName = text;
    if (!finalName) {
      setGeocodingStops((prev) => ({ ...prev, [stopId]: true }));
      try {
        const rev = await reverseGeocode(coords[0], coords[1]);
        finalName = rev ? rev.fullName : `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}`;
      } catch (e) {
        finalName = `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}`;
      } finally {
        setGeocodingStops((prev) => ({ ...prev, [stopId]: false }));
      }
    }

    const updatedStops = stopsRef.current.map((s) =>
      s.id === stopId ? { ...s, coords, text: finalName } : s
    );
    setStops(updatedStops);
    stopsRef.current = updatedStops;

    if (map) {
      const stopIndex = updatedStops.findIndex((s) => s.id === stopId);
      updateStopMarker(stopId, coords, stopIndex >= 0 ? stopIndex + 1 : 1, map);
    }

    if (fromCoordsRef.current && toCoordsRef.current) {
      calculateAndDraw(
        fromCoordsRef.current,
        toCoordsRef.current,
        fromTextRef.current,
        toTextRef.current,
        map,
        roundTripRef.current,
        updatedStops
      );
    }
  };

  // Add an Intermediate Stop
  const handleAddStop = () => {
    const newStopId = `stop-${Date.now()}`;
    const newStop = { id: newStopId, text: '', coords: null };
    const updated = [...stops, newStop];
    setStops(updated);
    stopsRef.current = updated;
    setActiveTarget(newStopId);
    activeTargetRef.current = newStopId;
  };

  // Remove an Intermediate Stop
  const handleRemoveStop = (stopId) => {
    if (stopMarkersRef.current[stopId]) {
      try { stopMarkersRef.current[stopId].remove(); } catch (e) { }
      delete stopMarkersRef.current[stopId];
    }

    const updated = stops.filter((s) => s.id !== stopId);
    setStops(updated);
    stopsRef.current = updated;

    // Refresh remaining stop marker labels (Stop 1, Stop 2...)
    if (mapInstanceRef.current) {
      updated.forEach((s, idx) => {
        if (s.coords) {
          updateStopMarker(s.id, s.coords, idx + 1, mapInstanceRef.current);
        }
      });
    }

    if (fromCoordsRef.current && toCoordsRef.current) {
      calculateAndDraw(
        fromCoordsRef.current,
        toCoordsRef.current,
        fromTextRef.current,
        toTextRef.current,
        mapInstanceRef.current,
        roundTripRef.current,
        updated
      );
    }
  };

  // Clear Origin
  const handleClearFrom = () => {
    if (markerFromRef.current) {
      try { markerFromRef.current.remove(); } catch (e) { }
      markerFromRef.current = null;
    }
    setCurrentFromCoords(null);
    fromCoordsRef.current = null;
    setFromText('');
    fromTextRef.current = '';
    setCalculatedDistance('');
    setRouteSummary('');
    setDurationText('');
    setAvailableRoutes([]);

    if (mapInstanceRef.current?.getSource('inline-route')) {
      mapInstanceRef.current.getSource('inline-route').setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: [] },
      });
    }

    setActiveTarget('from');
    activeTargetRef.current = 'from';

    if (onChange) {
      onChange({
        fromLocation: '',
        fromCoords: null,
        toLocation: toTextRef.current,
        toCoords: toCoordsRef.current,
        distanceKm: '',
        amount: '',
      });
    }
  };

  // Clear Destination
  const handleClearTo = () => {
    if (markerToRef.current) {
      try { markerToRef.current.remove(); } catch (e) { }
      markerToRef.current = null;
    }
    setCurrentToCoords(null);
    toCoordsRef.current = null;
    setToText('');
    toTextRef.current = '';
    setCalculatedDistance('');
    setRouteSummary('');
    setDurationText('');
    setAvailableRoutes([]);

    if (mapInstanceRef.current?.getSource('inline-route')) {
      mapInstanceRef.current.getSource('inline-route').setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: [] },
      });
    }

    setActiveTarget('to');
    activeTargetRef.current = 'to';

    if (onChange) {
      onChange({
        fromLocation: fromTextRef.current,
        fromCoords: fromCoordsRef.current,
        toLocation: '',
        toCoords: null,
        distanceKm: '',
        amount: '',
      });
    }
  };

  // Update Pin A (Green) or Pin B (Red) on Map
  const updateMarker = (type, coords, map) => {
    if (!window.mapboxgl || !map || !coords) return;
    const mapboxgl = window.mapboxgl;

    if (type === 'from') {
      if (markerFromRef.current) {
        try { markerFromRef.current.remove(); } catch (e) { }
        markerFromRef.current = null;
      }
      const el = document.createElement('div');
      el.className = styles.markerPinA;
      el.innerHTML = `<div style="background:#16a34a;color:#ffffff;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;box-shadow:0 3px 12px rgba(22,163,74,0.45);border:2.5px solid #ffffff;cursor:grab;" title="Origin (Pin A) - Drag to adjust">A</div>`;

      const marker = new mapboxgl.Marker({ element: el, draggable: true })
        .setLngLat(coords)
        .addTo(map);

      marker.on('dragend', async () => {
        const lngLat = marker.getLngLat();
        const newCoords = [lngLat.lng, lngLat.lat];
        handleSetFrom(newCoords, null, map);
      });

      markerFromRef.current = marker;
    } else {
      if (markerToRef.current) {
        try { markerToRef.current.remove(); } catch (e) { }
        markerToRef.current = null;
      }
      const el = document.createElement('div');
      el.className = styles.markerPinB;
      el.innerHTML = `<div style="background:#dc2626;color:#ffffff;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;box-shadow:0 3px 12px rgba(220,38,38,0.45);border:2.5px solid #ffffff;cursor:grab;" title="Destination (Pin B) - Drag to adjust">B</div>`;

      const marker = new mapboxgl.Marker({ element: el, draggable: true })
        .setLngLat(coords)
        .addTo(map);

      marker.on('dragend', async () => {
        const lngLat = marker.getLngLat();
        const newCoords = [lngLat.lng, lngLat.lat];
        handleSetTo(newCoords, null, map);
      });

      markerToRef.current = marker;
    }
  };

  // Update Intermediate Stop Marker (Blue)
  const updateStopMarker = (stopId, coords, number, map) => {
    if (!window.mapboxgl || !map || !coords) return;
    const mapboxgl = window.mapboxgl;

    if (stopMarkersRef.current[stopId]) {
      try { stopMarkersRef.current[stopId].remove(); } catch (e) { }
      delete stopMarkersRef.current[stopId];
    }

    const el = document.createElement('div');
    el.className = styles.markerPinB;
    el.innerHTML = `<div style="background:#2563eb;color:#ffffff;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;box-shadow:0 3px 10px rgba(37,99,235,0.45);border:2.5px solid #ffffff;cursor:grab;" title="Stop ${number} - Drag to adjust">${number}</div>`;

    const marker = new mapboxgl.Marker({ element: el, draggable: true })
      .setLngLat(coords)
      .addTo(map);

    marker.on('dragend', async () => {
      const lngLat = marker.getLngLat();
      const newCoords = [lngLat.lng, lngLat.lat];
      handleSetStop(stopId, newCoords, null, map);
    });

    stopMarkersRef.current[stopId] = marker;
  };

  // Initialize Mapbox map inline
  useEffect(() => {
    let isCancelled = false;
    let resizeObserver = null;

    if (!document.getElementById('mapbox-gl-css')) {
      const link = document.createElement('link');
      link.id = 'mapbox-gl-css';
      link.rel = 'stylesheet';
      link.href = 'https://api.mapbox.com/mapbox-gl-js/v2.15.0/mapbox-gl.css';
      document.head.appendChild(link);
    }

    function initMap() {
      if (isCancelled) return;
      const container = mapContainerRef.current;
      if (!container) {
        requestAnimationFrame(initMap);
        return;
      }

      if (!window.mapboxgl) {
        setTimeout(initMap, 50);
        return;
      }

      if (mapInstanceRef.current) {
        try { mapInstanceRef.current.remove(); } catch (e) { }
        mapInstanceRef.current = null;
      }
      container.innerHTML = '';

      const mapboxgl = window.mapboxgl;
      mapboxgl.accessToken = MAPBOX_TOKEN;

      const defaultCenter = fromCoordsRef.current || toCoordsRef.current || [77.5946, 12.9716]; // Bangalore default
      const defaultZoom = fromCoordsRef.current || toCoordsRef.current ? 11 : 9;

      try {
        const map = new mapboxgl.Map({
          container: container,
          style: 'mapbox://styles/mapbox/streets-v12',
          center: defaultCenter,
          zoom: defaultZoom,
          attributionControl: false,
        });

        mapInstanceRef.current = map;

        // Navigation controls (+ / -)
        map.addControl(new mapboxgl.NavigationControl({ showCompass: true }), 'top-right');

        const triggerResize = () => {
          if (!isCancelled && mapInstanceRef.current) {
            try { mapInstanceRef.current.resize(); } catch (e) { }
          }
        };

        setTimeout(triggerResize, 80);
        setTimeout(triggerResize, 250);
        setTimeout(triggerResize, 500);

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => triggerResize());
          resizeObserver.observe(container);
        }

        map.on('load', () => {
          if (isCancelled) return;
          setMapReady(true);
          triggerResize();

          // Add Route Line Layer
          if (!map.getSource('inline-route')) {
            map.addSource('inline-route', {
              type: 'geojson',
              data: {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: [] },
              },
            });

            map.addLayer({
              id: 'inline-route-line',
              type: 'line',
              source: 'inline-route',
              layout: {
                'line-join': 'round',
                'line-cap': 'round',
              },
              paint: {
                'line-color': '#2563eb',
                'line-width': 5,
                'line-opacity': 0.88,
              },
            });
          }

          if (fromCoordsRef.current) {
            updateMarker('from', fromCoordsRef.current, map);
          }
          if (toCoordsRef.current) {
            updateMarker('to', toCoordsRef.current, map);
          }
          if (stopsRef.current && stopsRef.current.length > 0) {
            stopsRef.current.forEach((s, idx) => {
              if (s.coords) updateStopMarker(s.id, s.coords, idx + 1, map);
            });
          }
          if (fromCoordsRef.current && toCoordsRef.current) {
            calculateAndDraw(
              fromCoordsRef.current,
              toCoordsRef.current,
              fromTextRef.current,
              toTextRef.current,
              map,
              roundTripRef.current,
              stopsRef.current
            );
          }
        });

        // Click map to set active target point (From, To, or Stop)
        map.on('click', async (e) => {
          if (isCancelled) return;
          const coords = [e.lngLat.lng, e.lngLat.lat];
          const target = activeTargetRef.current;

          if (target === 'from') {
            await handleSetFrom(coords, null, map);
            // After setting From, auto advance to first unplaced stop or to Destination
            const firstUnsetStop = stopsRef.current.find((s) => !s.coords);
            if (firstUnsetStop) {
              setActiveTarget(firstUnsetStop.id);
              activeTargetRef.current = firstUnsetStop.id;
            } else if (!toCoordsRef.current) {
              setActiveTarget('to');
              activeTargetRef.current = 'to';
            }
          } else if (target === 'to') {
            await handleSetTo(coords, null, map);
          } else if (target && target.startsWith('stop-')) {
            await handleSetStop(target, coords, null, map);
            // Auto advance after placing stop
            if (!toCoordsRef.current) {
              setActiveTarget('to');
              activeTargetRef.current = 'to';
            }
          }
        });
      } catch (err) {
        console.error('Failed to init inline map:', err);
      }
    }

    if (window.mapboxgl) {
      requestAnimationFrame(initMap);
    } else {
      let script = document.getElementById('mapbox-gl-js');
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
      isCancelled = true;
      if (resizeObserver) resizeObserver.disconnect();
      if (mapInstanceRef.current) {
        try { mapInstanceRef.current.remove(); } catch (e) { }
        mapInstanceRef.current = null;
      }
      if (markerFromRef.current) {
        try { markerFromRef.current.remove(); } catch (e) { }
        markerFromRef.current = null;
      }
      if (markerToRef.current) {
        try { markerToRef.current.remove(); } catch (e) { }
        markerToRef.current = null;
      }
      Object.values(stopMarkersRef.current).forEach((m) => {
        try { m.remove(); } catch (e) { }
      });
      stopMarkersRef.current = {};
      setMapReady(false);
    };
  }, []);

  // Swap Origin and Destination
  const handleSwap = () => {
    const oldFromText = fromTextRef.current;
    const oldFromCoords = fromCoordsRef.current;
    const oldToText = toTextRef.current;
    const oldToCoords = toCoordsRef.current;

    setFromText(oldToText);
    fromTextRef.current = oldToText;
    setToText(oldFromText);
    toTextRef.current = oldFromText;

    setCurrentFromCoords(oldToCoords);
    fromCoordsRef.current = oldToCoords;
    setCurrentToCoords(oldFromCoords);
    toCoordsRef.current = oldFromCoords;

    const map = mapInstanceRef.current;
    if (map) {
      if (oldToCoords) updateMarker('from', oldToCoords, map);
      if (oldFromCoords) updateMarker('to', oldFromCoords, map);
      if (oldToCoords && oldFromCoords) {
        calculateAndDraw(
          oldToCoords,
          oldFromCoords,
          oldToText,
          oldFromText,
          map,
          roundTripRef.current,
          stopsRef.current
        );
      }
    }
  };

  // Toggle Round Trip
  const handleToggleRoundTrip = (e) => {
    const isChecked = e.target.checked;
    setRoundTrip(isChecked);
    roundTripRef.current = isChecked;

    if (fromCoordsRef.current && toCoordsRef.current) {
      calculateAndDraw(
        fromCoordsRef.current,
        toCoordsRef.current,
        fromTextRef.current,
        toTextRef.current,
        mapInstanceRef.current,
        isChecked,
        stopsRef.current
      );
    }
  };

  // Manual Distance Adjustment (for detours or actual odometer reading)
  const handleDistanceChange = (val) => {
    setCalculatedDistance(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      const newAmt = (num * rate).toFixed(2);
      if (onChange) {
        onChange({
          fromLocation: fromTextRef.current,
          fromCoords: fromCoordsRef.current,
          toLocation: toTextRef.current,
          toCoords: toCoordsRef.current,
          distanceKm: val,
          isRoundTrip: roundTrip,
          amount: newAmt,
          routeSummary,
        });
      }
    }
  };

  // Estimated total formatted
  const estimatedTotal = (
    parseFloat(calculatedDistance || 0) * rate
  ).toFixed(2);

  return (
    <div className={styles.mileageCard}>
      {/* From (Origin) */}
      <div className={styles.inputGroup}>
        <div className={styles.inputLabelRow}>
          <div className={styles.inputLabelLeft}>
            <span className={styles.pinBadgeA}>A</span>
            <label className={styles.inputLabel}>
              From (Origin) <span className={styles.requiredStar}>*</span>
            </label>
          </div>
          <button
            type="button"
            className={`${styles.pickOnMapBtn} ${activeTarget === 'from' ? styles.pickOnMapBtnActiveA : ''}`}
            onClick={() => {
              setActiveTarget('from');
              activeTargetRef.current = 'from';
            }}
          >
            <IconCrosshair size={12} />
            <span>{activeTarget === 'from' ? 'Picking on map...' : 'Pick on map'}</span>
          </button>
        </div>
        <div className={styles.autocompleteWrapper}>
          <MapboxAutocomplete
            value={fromText}
            placeholder="Search origin address or city, or click map..."
            isLoading={isGeocodingFrom}
            onChange={(val) => {
              setFromText(val);
              fromTextRef.current = val;
              if (onChange) onChange({ fromLocation: val });
            }}
            onFocus={() => {
              setActiveTarget('from');
              activeTargetRef.current = 'from';
            }}
            onSelect={(place) => {
              if (place) {
                handleSetFrom(place.coords, place.fullName || place.name);
                if (!toCoordsRef.current) {
                  setActiveTarget('to');
                  activeTargetRef.current = 'to';
                }
              } else {
                handleClearFrom();
              }
            }}
          />
        </div>
      </div>

      {/* Intermediate Stops (Via Points / Detour) */}
      {stops.length > 0 && (
        <div className={styles.stopsContainer}>
          {stops.map((stop, index) => {
            const isTarget = activeTarget === stop.id;
            return (
              <div key={stop.id} className={styles.stopRow}>
                <div className={styles.inputLabelRow}>
                  <div className={styles.inputLabelLeft}>
                    <span className={styles.stopBadge}>{index + 1}</span>
                    <label className={styles.inputLabel}>Stop {index + 1} (Via)</label>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className={`${styles.pickOnMapBtn} ${isTarget ? styles.pickOnMapBtnActiveB : ''}`}
                      onClick={() => {
                        setActiveTarget(stop.id);
                        activeTargetRef.current = stop.id;
                      }}
                    >
                      <IconCrosshair size={12} />
                      <span>{isTarget ? 'Picking on map...' : 'Pick on map'}</span>
                    </button>
                    <button
                      type="button"
                      className={styles.stopRemoveBtn}
                      onClick={() => handleRemoveStop(stop.id)}
                      title="Remove this stop"
                    >
                      <IconTrash size={12} /> <span>Remove</span>
                    </button>
                  </div>
                </div>
                <MapboxAutocomplete
                  value={stop.text}
                  placeholder={`Search stop ${index + 1} address or click map...`}
                  isLoading={Boolean(geocodingStops[stop.id])}
                  onChange={(val) => {
                    const updated = stops.map((s) => (s.id === stop.id ? { ...s, text: val } : s));
                    setStops(updated);
                    stopsRef.current = updated;
                  }}
                  onFocus={() => {
                    setActiveTarget(stop.id);
                    activeTargetRef.current = stop.id;
                  }}
                  onSelect={(place) => {
                    if (place) {
                      handleSetStop(stop.id, place.coords, place.fullName || place.name);
                    }
                  }}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Button to Add Stop / Via Detour */}
      <button
        type="button"
        className={styles.addStopBtn}
        onClick={handleAddStop}
        title="Add a stop or intermediate detour to your route"
      >
        <IconPlus size={13} />
        <span>Add stop / via detour point</span>
      </button>

      {/* To (Destination) */}
      <div className={styles.inputGroup}>
        <div className={styles.inputLabelRow}>
          <div className={styles.inputLabelLeft}>
            <span className={styles.pinBadgeB}>B</span>
            <label className={styles.inputLabel}>
              To (Destination) <span className={styles.requiredStar}>*</span>
            </label>
          </div>
          <button
            type="button"
            className={`${styles.pickOnMapBtn} ${activeTarget === 'to' ? styles.pickOnMapBtnActiveB : ''}`}
            onClick={() => {
              setActiveTarget('to');
              activeTargetRef.current = 'to';
            }}
          >
            <IconCrosshair size={12} />
            <span>{activeTarget === 'to' ? 'Picking on map...' : 'Pick on map'}</span>
          </button>
        </div>
        <div className={styles.autocompleteWrapper}>
          <MapboxAutocomplete
            value={toText}
            placeholder="Search destination address or city, or click map..."
            isLoading={isGeocodingTo}
            onChange={(val) => {
              setToText(val);
              toTextRef.current = val;
              if (onChange) onChange({ toLocation: val });
            }}
            onFocus={() => {
              setActiveTarget('to');
              activeTargetRef.current = 'to';
            }}
            onSelect={(place) => {
              if (place) {
                handleSetTo(place.coords, place.fullName || place.name);
              } else {
                handleClearTo();
              }
            }}
          />
        </div>
      </div>

      {/* Action Row: Swap & Round Trip */}
      <div className={styles.optionsRow}>
        <button
          type="button"
          className={styles.swapBtn}
          onClick={handleSwap}
          title="Swap Origin and Destination"
        >
          <IconArrowsExchange size={16} />
          <span>Swap route</span>
        </button>

        <label className={styles.roundTripLabel}>
          <input
            type="checkbox"
            checked={roundTrip}
            onChange={handleToggleRoundTrip}
            className={styles.checkboxInput}
          />
          <span>Round trip</span>
        </label>

        {isRouting && (
          <span className={styles.routingStatus}>
            Calculating route...
          </span>
        )}
      </div>

      {/* Pin Target Selector Bar */}
      <div className={styles.targetSelectorBar}>
        <span className={styles.targetSelectorLabel}>
          <IconMapPin size={14} /> Click map to place:
        </span>
        <div className={styles.targetButtonsGroup}>
          <button
            type="button"
            className={`${styles.targetBtn} ${activeTarget === 'from' ? styles.targetBtnActiveA : ''}`}
            onClick={() => {
              setActiveTarget('from');
              activeTargetRef.current = 'from';
            }}
            title="Click map to set Origin"
          >
            <span className={styles.targetBtnDotA} />
            <span>Origin (Pin A)</span>
            {fromCoords && <span style={{ fontSize: 10, opacity: 0.85 }}>✓</span>}
          </button>

          {stops.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              className={`${styles.targetBtn} ${activeTarget === s.id ? styles.targetBtnActiveB : ''}`}
              onClick={() => {
                setActiveTarget(s.id);
                activeTargetRef.current = s.id;
              }}
              title={`Click map to set Stop ${idx + 1}`}
            >
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#2563eb' }} />
              <span>Stop {idx + 1}</span>
              {s.coords && <span style={{ fontSize: 10, opacity: 0.85 }}>✓</span>}
            </button>
          ))}

          <button
            type="button"
            className={`${styles.targetBtn} ${activeTarget === 'to' ? styles.targetBtnActiveB : ''}`}
            onClick={() => {
              setActiveTarget('to');
              activeTargetRef.current = 'to';
            }}
            title="Click map to set Destination"
          >
            <span className={styles.targetBtnDotB} />
            <span>Destination (Pin B)</span>
            {toCoords && <span style={{ fontSize: 10, opacity: 0.85 }}>✓</span>}
          </button>
        </div>
      </div>

      {/* Embedded Mapbox Map (Rydoo Inline Map) */}
      <div className={styles.mapFrameWrapper} style={compact ? { height: 240 } : undefined}>
        <div ref={mapContainerRef} className={styles.mapCanvas} />

        {/* Map overlay helper pill */}
        <div className={styles.mapHelpBadge}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: '50%',
              background:
                activeTarget === 'from'
                  ? '#16a34a'
                  : activeTarget === 'to'
                    ? '#dc2626'
                    : '#2563eb',
              display: 'inline-block',
            }}
          />
          <span>
            {activeTarget === 'from'
              ? 'Click map to place Origin (Pin A) · or drag existing pin'
              : activeTarget === 'to'
                ? 'Click map to place Destination (Pin B) · or drag existing pin'
                : 'Click map to place intermediate Stop · or drag pin'}
          </span>
        </div>
      </div>

      {/* Multiple Alternative Routes Selector */}
      {availableRoutes.length > 1 ? (
        <div className={styles.inputGroup}>
          <div className={styles.routeHeaderRow}>
            <label className={styles.inputLabel}>
              Different Route Taken? ({availableRoutes.length} options)
            </label>
            <span className={styles.routeCountBadge}>Select route taken</span>
          </div>

          <div className={styles.routeChipsList}>
            {availableRoutes.map((r, i) => {
              const isSelected = selectedRouteIndex === i;
              return (
                <div
                  key={i}
                  className={`${styles.routeChip} ${isSelected ? styles.routeChipActive : ''}`}
                  onClick={() => handleSelectRoute(i)}
                >
                  <div className={styles.routeChipLeft}>
                    <input
                      type="radio"
                      name="selectedRoute"
                      checked={isSelected}
                      onChange={() => handleSelectRoute(i)}
                      className={styles.routeChipRadio}
                    />
                    <div>
                      <div className={styles.routeChipTitle}>{r.routeSummary}</div>
                      <div className={styles.routeChipMeta}>
                        <span>~{r.durationText}</span>
                        {i === 0 && <span>· Primary driving route</span>}
                        {i > 0 && <span>· Alternative road taken</span>}
                      </div>
                    </div>
                  </div>
                  <div className={styles.routeChipStats}>
                    <span className={styles.routeChipDistance}>
                      {(parseFloat(r.distanceKm) * (roundTrip ? 2 : 1)).toFixed(1)} km
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Single Route Dropdown */
        <div className={styles.inputGroup}>
          <label className={styles.inputLabel}>Route</label>
          <select
            className={styles.routeSelect}
            value={routeSummary}
            onChange={(e) => setRouteSummary(e.target.value)}
          >
            {routeSummary ? (
              <option value={routeSummary}>
                {routeSummary} {durationText ? `(~${durationText})` : ''}
              </option>
            ) : (
              <option value="">Select origin and destination to view driving route...</option>
            )}
          </select>
        </div>
      )}

      {/* Distance (Kilometer) with Detour Guidance */}
      <div className={styles.inputGroup}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <label className={styles.inputLabel}>Distance (Kilometer)</label>
          <span style={{ fontSize: 11, color: '#64748b' }}>Editable for detours</span>
        </div>
        <input
          type="number"
          step="any"
          className={styles.distanceInput}
          value={calculatedDistance}
          onChange={(e) => handleDistanceChange(e.target.value)}
          placeholder="0.00"
        />

        <div className={styles.detourHint}>
          <IconNavigation size={14} style={{ flexShrink: 0, marginTop: 2, color: '#3b82f6' }} />
          <span>
            <strong>Went a different route or took a detour?</strong> You can choose one of the alternative routes above, click <strong>+ Add stop / via detour point</strong> to include places visited on the way, or manually edit the distance box to match your actual bike meter / speedometer reading.
          </span>
        </div>
      </div>

      {/* Estimated Total Display */}
      <div className={styles.estimatedTotalRow}>
        <span className={styles.estimatedTotalText}>
          Estimated total: <strong>{estimatedTotal} INR</strong>
        </span>
        <span className={styles.rateBadge}>
          Rate: ₹{rate}/km {roundTrip ? '(2x round trip)' : ''}
        </span>
      </div>
    </div>
  );
}
