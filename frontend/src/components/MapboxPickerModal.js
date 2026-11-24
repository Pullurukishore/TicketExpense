'use client';

import { useEffect, useRef, useState } from 'react';
import { searchPlaces, reverseGeocode, getDrivingRoute } from '@/lib/mapbox';
import {
  IconMapPin,
  IconX,
  IconCheckCircle,
  IconCrosshair,
  IconSearch,
} from './icons';
import styles from './MapboxPickerModal.module.css';

const MAPBOX_TOKEN =
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN ||
  '';

export default function MapboxPickerModal({
  isOpen,
  onClose,
  onApply,
  initialFrom = '',
  initialFromCoords = null,
  initialTo = '',
  initialToCoords = null,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerFromRef = useRef(null);
  const markerToRef = useRef(null);

  const [activeMode, setActiveMode] = useState('from'); // 'from' | 'to'
  const [fromText, setFromText] = useState(initialFrom);
  const [toText, setToText] = useState(initialTo);
  const [fromCoords, setFromCoords] = useState(initialFromCoords);
  const [toCoords, setToCoords] = useState(initialToCoords);

  const [distanceKm, setDistanceKm] = useState(null);
  const [durationText, setDurationText] = useState('');
  const [routeSummary, setRouteSummary] = useState('');
  const [isRouting, setIsRouting] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [isSearching, setIsSearching] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const searchContainerRef = useRef(null);
  const searchInputRef = useRef(null);
  const searchDebounceRef = useRef(null);

  // Keep state updated with props when modal opens, and auto-geocode if coords missing
  useEffect(() => {
    if (isOpen) {
      setFromText(initialFrom || '');
      setToText(initialTo || '');
      setFromCoords(initialFromCoords || null);
      setToCoords(initialToCoords || null);
      setActiveMode(initialFromCoords ? 'to' : 'from');
      setSearchQuery('');
      setSuggestions([]);
      setShowDropdown(false);

      // If origin text is provided without coordinates, geocode it automatically
      if (initialFrom && !initialFromCoords) {
        searchPlaces(initialFrom).then((results) => {
          if (results && results.length > 0) {
            const loc = results[0];
            setFromCoords(loc.coords);
            fromCoordsRef.current = loc.coords;
            if (mapInstanceRef.current) {
              updateMarkerOnMap('from', loc.coords, mapInstanceRef.current);
              mapInstanceRef.current.flyTo({ center: loc.coords, zoom: 12, essential: true });
            }
          }
        });
      }

      // If destination text is provided without coordinates, geocode it automatically
      if (initialTo && !initialToCoords) {
        searchPlaces(initialTo).then((results) => {
          if (results && results.length > 0) {
            const loc = results[0];
            setToCoords(loc.coords);
            toCoordsRef.current = loc.coords;
            if (mapInstanceRef.current) {
              updateMarkerOnMap('to', loc.coords, mapInstanceRef.current);
            }
          }
        });
      }
    }
  }, [isOpen, initialFrom, initialFromCoords, initialTo, initialToCoords]);

  // Click outside search dropdown to close
  useEffect(() => {
    function handleClickOutside(e) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Handle mobile and window resize for Mapbox canvas
  useEffect(() => {
    const handleResize = () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.resize();
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Refs synced for map callbacks
  const activeModeRef = useRef(activeMode);
  activeModeRef.current = activeMode;
  const fromCoordsRef = useRef(fromCoords);
  fromCoordsRef.current = fromCoords;
  const toCoordsRef = useRef(toCoords);
  toCoordsRef.current = toCoords;

  // Initialize Mapbox map with robust DOM mounting & lifecycle
  useEffect(() => {
    if (!isOpen) return;

    let isCancelled = false;
    let resizeObserver = null;

    // Ensure CSS is loaded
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

      // Cleanup existing map or markers before re-initializing
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove();
        } catch (e) {}
        mapInstanceRef.current = null;
      }
      if (markerFromRef.current) {
        try { markerFromRef.current.remove(); } catch (e) {}
        markerFromRef.current = null;
      }
      if (markerToRef.current) {
        try { markerToRef.current.remove(); } catch (e) {}
        markerToRef.current = null;
      }
      container.innerHTML = '';

      const mapboxgl = window.mapboxgl;
      mapboxgl.accessToken = MAPBOX_TOKEN;

      const defaultCenter = fromCoordsRef.current || toCoordsRef.current || [80.2427, 13.0505];
      const defaultZoom = fromCoordsRef.current || toCoordsRef.current ? 12 : 5;

      try {
        const map = new mapboxgl.Map({
          container: container,
          style: 'mapbox://styles/mapbox/streets-v12',
          center: defaultCenter,
          zoom: defaultZoom,
          attributionControl: false,
        });

        mapInstanceRef.current = map;

        map.addControl(new mapboxgl.NavigationControl({ showCompass: true }), 'top-right');

        const triggerResize = () => {
          if (!isCancelled && mapInstanceRef.current) {
            try {
              mapInstanceRef.current.resize();
            } catch (e) {}
          }
        };

        // Resize triggers to handle CSS animations and container rendering
        setTimeout(triggerResize, 60);
        setTimeout(triggerResize, 180);
        setTimeout(triggerResize, 350);
        setTimeout(triggerResize, 700);

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => triggerResize());
          resizeObserver.observe(container);
        }

        map.on('load', () => {
          if (isCancelled) return;
          setMapReady(true);
          triggerResize();

          // Add empty route source & layer
          if (!map.getSource('route')) {
            map.addSource('route', {
              type: 'geojson',
              data: {
                type: 'Feature',
                properties: {},
                geometry: { type: 'LineString', coordinates: [] },
              },
            });

            map.addLayer({
              id: 'route-line',
              type: 'line',
              source: 'route',
              layout: {
                'line-join': 'round',
                'line-cap': 'round',
              },
              paint: {
                'line-color': '#3b82f6',
                'line-width': 5,
                'line-opacity': 0.85,
              },
            });
          }

          if (fromCoordsRef.current) {
            updateMarkerOnMap('from', fromCoordsRef.current, map);
          }
          if (toCoordsRef.current) {
            updateMarkerOnMap('to', toCoordsRef.current, map);
          }
          if (fromCoordsRef.current && toCoordsRef.current) {
            fetchAndDrawRoute(fromCoordsRef.current, toCoordsRef.current, map);
          }
        });

        // Click on map to place pin
        map.on('click', async (e) => {
          if (isCancelled) return;
          const coords = [e.lngLat.lng, e.lngLat.lat];
          const mode = activeModeRef.current;

          if (mode === 'from') {
            setFromCoords(coords);
            fromCoordsRef.current = coords;
            updateMarkerOnMap('from', coords, map);
            const loc = await reverseGeocode(coords[0], coords[1]);
            if (loc) setFromText(loc.fullName);

            if (toCoordsRef.current) {
              fetchAndDrawRoute(coords, toCoordsRef.current, map);
            } else {
              setActiveMode('to');
            }
          } else {
            setToCoords(coords);
            toCoordsRef.current = coords;
            updateMarkerOnMap('to', coords, map);
            const loc = await reverseGeocode(coords[0], coords[1]);
            if (loc) setToText(loc.fullName);

            if (fromCoordsRef.current) {
              fetchAndDrawRoute(fromCoordsRef.current, coords, map);
            }
          }
        });
      } catch (err) {
        console.error('Failed to initialize Mapbox:', err);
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
        if (window.mapboxgl) {
          requestAnimationFrame(initMap);
        } else {
          script.addEventListener('load', () => requestAnimationFrame(initMap));
        }
      }
    }

    return () => {
      isCancelled = true;
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove();
        } catch (e) {}
        mapInstanceRef.current = null;
      }
      if (markerFromRef.current) {
        try { markerFromRef.current.remove(); } catch (e) {}
        markerFromRef.current = null;
      }
      if (markerToRef.current) {
        try { markerToRef.current.remove(); } catch (e) {}
        markerToRef.current = null;
      }
      setMapReady(false);
    };
  }, [isOpen]);

  function updateMarkerOnMap(type, coords, map) {
    if (!window.mapboxgl || !map) return;
    const mapboxgl = window.mapboxgl;

    if (type === 'from') {
      if (markerFromRef.current) {
        try { markerFromRef.current.remove(); } catch (e) {}
        markerFromRef.current = null;
      }
      const el = document.createElement('div');
      el.className = styles.markerPinFrom;
      el.innerHTML = `<div style="background:#10b981;color:white;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;box-shadow:0 4px 12px rgba(0,0,0,0.35);border:2.5px solid white;cursor:grab;">A</div>`;

      const marker = new mapboxgl.Marker({ element: el, draggable: true })
        .setLngLat(coords)
        .addTo(map);

      marker.on('dragend', async () => {
        const lngLat = marker.getLngLat();
        const newCoords = [lngLat.lng, lngLat.lat];
        setFromCoords(newCoords);
        fromCoordsRef.current = newCoords;
        const loc = await reverseGeocode(newCoords[0], newCoords[1]);
        if (loc) setFromText(loc.fullName);
        if (toCoordsRef.current) {
          fetchAndDrawRoute(newCoords, toCoordsRef.current, map);
        }
      });

      markerFromRef.current = marker;
    } else {
      if (markerToRef.current) {
        try { markerToRef.current.remove(); } catch (e) {}
        markerToRef.current = null;
      }
      const el = document.createElement('div');
      el.className = styles.markerPinTo;
      el.innerHTML = `<div style="background:#ef4444;color:white;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:14px;box-shadow:0 4px 12px rgba(0,0,0,0.35);border:2.5px solid white;cursor:grab;">B</div>`;

      const marker = new mapboxgl.Marker({ element: el, draggable: true })
        .setLngLat(coords)
        .addTo(map);

      marker.on('dragend', async () => {
        const lngLat = marker.getLngLat();
        const newCoords = [lngLat.lng, lngLat.lat];
        setToCoords(newCoords);
        toCoordsRef.current = newCoords;
        const loc = await reverseGeocode(newCoords[0], newCoords[1]);
        if (loc) setToText(loc.fullName);
        if (fromCoordsRef.current) {
          fetchAndDrawRoute(fromCoordsRef.current, newCoords, map);
        }
      });

      markerToRef.current = marker;
    }
  }


  async function fetchAndDrawRoute(start, end, map) {
    if (!start || !end) return;
    setIsRouting(true);

    try {
      const data = await getDrivingRoute(start, end);
      setDistanceKm(data.distanceKm);
      setDurationText(data.durationText);
      setRouteSummary(data.routeSummary);

      if (map && map.getSource('route') && data.polyline) {
        map.getSource('route').setData({
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: data.polyline,
          },
        });

        // Fit map bounds to route
        const bounds = new window.mapboxgl.LngLatBounds();
        bounds.extend(start);
        bounds.extend(end);
        data.polyline.forEach((pt) => bounds.extend(pt));
        map.fitBounds(bounds, { padding: 50 });
      }
    } catch (err) {
      console.error('Route draw error:', err);
    } finally {
      setIsRouting(false);
    }
  }

  // Handle Location Search Input
  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    setHighlightedIndex(-1);

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    if (!val || val.trim().length < 2) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }

    setIsSearching(true);
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const results = await searchPlaces(val.trim());
        setSuggestions(results || []);
        setShowDropdown((results || []).length > 0);
      } catch (err) {
        console.error('Map location search error:', err);
        setSuggestions([]);
      } finally {
        setIsSearching(false);
      }
    }, 320);
  };

  // Keyboard navigation inside search dropdown
  const handleSearchKeyDown = (e) => {
    if (!showDropdown || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIndex >= 0 && highlightedIndex < suggestions.length) {
        handleSelectPlace(suggestions[highlightedIndex]);
      } else if (suggestions.length > 0) {
        handleSelectPlace(suggestions[0]);
      }
    } else if (e.key === 'Escape') {
      setShowDropdown(false);
    }
  };

  // Handle selecting a place from search dropdown
  const handleSelectPlace = (place) => {
    const coords = place.coords; // [lng, lat]
    const map = mapInstanceRef.current;
    const mode = activeMode;

    if (mode === 'from') {
      setFromCoords(coords);
      setFromText(place.fullName || place.name);

      if (map) {
        updateMarkerOnMap('from', coords, map);
        if (toCoordsRef.current) {
          fetchAndDrawRoute(coords, toCoordsRef.current, map);
        } else {
          map.flyTo({ center: coords, zoom: 12, essential: true });
          setActiveMode('to');
        }
      }
    } else {
      setToCoords(coords);
      setToText(place.fullName || place.name);

      if (map) {
        updateMarkerOnMap('to', coords, map);
        if (fromCoordsRef.current) {
          fetchAndDrawRoute(fromCoordsRef.current, coords, map);
        } else {
          map.flyTo({ center: coords, zoom: 12, essential: true });
        }
      }
    }

    setSearchQuery('');
    setSuggestions([]);
    setShowDropdown(false);
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setSuggestions([]);
    setShowDropdown(false);
    searchInputRef.current?.focus();
  };

  // Clear single marker
  const handleClearMarker = (type) => {
    const map = mapInstanceRef.current;
    if (type === 'from') {
      setFromCoords(null);
      setFromText('');
      if (markerFromRef.current) {
        markerFromRef.current.remove();
        markerFromRef.current = null;
      }
      setActiveMode('from');
    } else {
      setToCoords(null);
      setToText('');
      if (markerToRef.current) {
        markerToRef.current.remove();
        markerToRef.current = null;
      }
      setActiveMode('to');
    }

    // Clear route line & HUD
    if (map && map.getSource('route')) {
      map.getSource('route').setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: [] },
      });
    }
    setDistanceKm(null);
    setDurationText('');
    setRouteSummary('');
  };

  // Switch mode and focus search input
  const handleModeSwitch = (mode) => {
    setActiveMode(mode);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 50);
  };

  // Handle GPS location for "From"
  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) return;
    setIsLocating(true);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = [pos.coords.longitude, pos.coords.latitude];
        setFromCoords(coords);

        if (mapInstanceRef.current) {
          mapInstanceRef.current.flyTo({ center: coords, zoom: 12 });
          updateMarkerOnMap('from', coords, mapInstanceRef.current);
          const loc = await reverseGeocode(coords[0], coords[1]);
          if (loc) setFromText(loc.fullName);

          if (toCoords) {
            fetchAndDrawRoute(coords, toCoords, mapInstanceRef.current);
          } else {
            setActiveMode('to');
          }
        }
        setIsLocating(false);
      },
      (err) => {
        console.warn('Geolocation error:', err);
        setIsLocating(false);
      },
      { timeout: 8000 }
    );
  };

  const handleConfirm = () => {
    if (onApply) {
      onApply({
        fromLocation: fromText,
        fromCoords,
        toLocation: toText,
        toCoords,
        distanceKm,
        durationText,
        routeSummary,
      });
    }
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className={styles.header}>
          <div>
            <h3 className={styles.title}>Select Trip on Map</h3>
            <p className={styles.subtitle}>
              Search places below or tap map to set Origin (A) and Destination (B)
            </p>
          </div>
          <button className={styles.closeBtn} onClick={onClose} title="Close">
            <IconX size={18} />
          </button>
        </div>

        {/* Mode Selector & GPS Toolbar */}
        <div className={styles.toolbar}>
          <div className={styles.modeTabs}>
            <button
              type="button"
              className={`${styles.modeBtn} ${styles.modeBtnFrom} ${
                activeMode === 'from' ? styles.modeBtnActiveFrom : ''
              }`}
              onClick={() => handleModeSwitch('from')}
              title="Select Origin on map or search below"
            >
              <span className={styles.pinDotFrom}>A</span>
              <span className={styles.modeBtnTextDesktop}>1. Set Origin (From)</span>
              <span className={styles.modeBtnTextMobile}>1. Origin (A)</span>
            </button>

            <button
              type="button"
              className={`${styles.modeBtn} ${styles.modeBtnTo} ${
                activeMode === 'to' ? styles.modeBtnActiveTo : ''
              }`}
              onClick={() => handleModeSwitch('to')}
              title="Select Destination on map or search below"
            >
              <span className={styles.pinDotTo}>B</span>
              <span className={styles.modeBtnTextDesktop}>2. Set Destination (To)</span>
              <span className={styles.modeBtnTextMobile}>2. Dest (B)</span>
            </button>
          </div>

          <button
            type="button"
            className={styles.gpsBtn}
            onClick={handleUseCurrentLocation}
            disabled={isLocating}
            title="Use current GPS location for Origin (A)"
          >
            <IconCrosshair size={14} color="var(--primary)" />
            <span>{isLocating ? 'Locating...' : 'Use My GPS'}</span>
          </button>
        </div>

        {/* Location Search Input Section */}
        <div className={styles.searchSection} ref={searchContainerRef}>
          <div className={styles.searchFieldWrapper}>
            <div
              className={`${styles.searchTargetPill} ${
                activeMode === 'from' ? styles.searchTargetPillFrom : styles.searchTargetPillTo
              }`}
              onClick={() => handleModeSwitch(activeMode === 'from' ? 'to' : 'from')}
              title="Tap to toggle between Origin (A) and Destination (B)"
            >
              <span className={activeMode === 'from' ? styles.pinDotMiniFrom : styles.pinDotMiniTo}>
                {activeMode === 'from' ? 'A' : 'B'}
              </span>
              <span>{activeMode === 'from' ? 'Origin' : 'Dest'}</span>
            </div>

            <span className={styles.searchIcon}>
              <IconSearch size={15} />
            </span>

            <input
              ref={searchInputRef}
              type="text"
              className={styles.searchInput}
              placeholder={
                activeMode === 'from'
                  ? 'Search place, city, or address for Origin (A)...'
                  : 'Search place, city, or address for Destination (B)...'
              }
              value={searchQuery}
              onChange={handleSearchChange}
              onKeyDown={handleSearchKeyDown}
              onFocus={() => {
                if (suggestions.length > 0) setShowDropdown(true);
              }}
              autoComplete="off"
            />

            <div className={styles.searchActions}>
              {isSearching && <span className={styles.searchSpinner} />}
              {searchQuery && !isSearching && (
                <button
                  type="button"
                  className={styles.searchClearBtn}
                  onClick={handleClearSearch}
                  title="Clear search"
                >
                  <IconX size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Autocomplete Search Dropdown */}
          {showDropdown && suggestions.length > 0 && (
            <ul className={styles.searchDropdown}>
              {suggestions.map((item, idx) => (
                <li
                  key={item.id || idx}
                  className={`${styles.searchDropdownItem} ${
                    idx === highlightedIndex ? styles.searchDropdownItemActive : ''
                  }`}
                  onClick={() => handleSelectPlace(item)}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                >
                  <div className={styles.searchItemIcon}>
                    <IconMapPin size={15} color={activeMode === 'from' ? '#10b981' : '#ef4444'} />
                  </div>
                  <div className={styles.searchItemContent}>
                    <div className={styles.searchItemName}>{item.name}</div>
                    <div className={styles.searchItemAddress}>{item.fullName}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Selected Locations Summary Bar */}
        <div className={styles.locationBar}>
          <div
            className={`${styles.locItem} ${activeMode === 'from' ? styles.locItemActiveFrom : ''}`}
            onClick={() => handleModeSwitch('from')}
            title="Tap to search or set Origin (A)"
          >
            <span className={styles.locLabelFrom}>A:</span>
            <span className={styles.locValue} title={fromText || ''}>
              {fromText ||
                (fromCoords
                  ? `[${fromCoords[0].toFixed(3)}, ${fromCoords[1].toFixed(3)}]`
                  : 'Tap map or search above')}
            </span>
            {fromCoords && (
              <button
                type="button"
                className={styles.locClearBtn}
                onClick={(e) => {
                  e.stopPropagation();
                  handleClearMarker('from');
                }}
                title="Clear Origin (A)"
              >
                <IconX size={12} />
              </button>
            )}
          </div>

          <div
            className={`${styles.locItem} ${activeMode === 'to' ? styles.locItemActiveTo : ''}`}
            onClick={() => handleModeSwitch('to')}
            title="Tap to search or set Destination (B)"
          >
            <span className={styles.locLabelTo}>B:</span>
            <span className={styles.locValue} title={toText || ''}>
              {toText ||
                (toCoords
                  ? `[${toCoords[0].toFixed(3)}, ${toCoords[1].toFixed(3)}]`
                  : 'Tap map or search above')}
            </span>
            {toCoords && (
              <button
                type="button"
                className={styles.locClearBtn}
                onClick={(e) => {
                  e.stopPropagation();
                  handleClearMarker('to');
                }}
                title="Clear Destination (B)"
              >
                <IconX size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Mapbox Map Container */}
        <div className={styles.mapWrap}>
          <div ref={mapContainerRef} className={styles.mapContainer} />

          {/* Floating Route Distance HUD */}
          {distanceKm && (
            <div className={styles.routeHud}>
              <div className={styles.hudDistance}>
                <span className={styles.hudNumber}>{distanceKm}</span>
                <span className={styles.hudUnit}>KM</span>
              </div>
              <div className={styles.hudMeta}>
                <span className={styles.hudDuration}>⏱️ {durationText}</span>
                <span className={styles.hudRoute}>{routeSummary}</span>
              </div>
            </div>
          )}

          {isRouting && (
            <div className={styles.routingOverlay}>
              <div className={styles.spinner} />
              <span>Calculating route...</span>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className={styles.footer}>
          <div className={styles.footerHint}>
            💡 <em>Tip: Search any city or drag markers A and B to pinpoint site gates.</em>
          </div>

          <div className={styles.footerButtons}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className={styles.applyBtn}
              onClick={handleConfirm}
              disabled={!fromCoords || !toCoords}
            >
              <IconCheckCircle size={16} />
              <span>Apply Route</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
