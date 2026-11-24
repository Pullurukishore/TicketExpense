/**
 * Mapbox API Service Client
 * Handles Geocoding (Autocomplete) and Driving Directions with client-side caching.
 */

const MAPBOX_TOKEN =
  process.env.NEXT_PUBLIC_MAPBOX_TOKEN ||
  '';

// Client-side in-memory cache
const geocodeCache = new Map();
const routeCache = new Map();

/**
 * Format duration from seconds to human-readable string
 */
export function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return '0 mins';
  const totalMins = Math.round(seconds / 60);
  if (totalMins < 60) return `${totalMins} mins`;
  const hours = Math.floor(totalMins / 60);
  const remainingMins = totalMins % 60;
  return remainingMins > 0 ? `${hours} hr ${remainingMins} mins` : `${hours} hr`;
}

/**
 * Search places using Mapbox Geocoding API v5
 * @param {string} query - Location text query
 * @returns {Promise<Array>} List of formatted place results
 */
export async function searchPlaces(query) {
  const q = (query || '').trim();
  if (!q || q.length < 2) return [];

  const cacheKey = q.toLowerCase();
  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey);
  }

  try {
    const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
      q
    )}.json?access_token=${MAPBOX_TOKEN}&country=in&types=place,locality,neighborhood,address,poi&limit=6`;

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Mapbox Geocoding error: HTTP ${res.status}`);
    }

    const data = await res.json();
    const features = data.features || [];

    const results = features.map((f) => {
      const [lng, lat] = f.center || [0, 0];
      const context = f.context || [];

      // Extract city / state from context
      const district = context.find((c) => c.id.startsWith('district'))?.text || '';
      const region = context.find((c) => c.id.startsWith('region'))?.text || '';
      const country = context.find((c) => c.id.startsWith('country'))?.text || 'India';

      return {
        id: f.id,
        name: f.text || f.place_name,
        fullName: f.place_name,
        city: district || region,
        state: region,
        country,
        coords: [lng, lat], // [longitude, latitude]
        lng,
        lat,
      };
    });

    // Cache bounded
    if (geocodeCache.size > 500) geocodeCache.clear();
    geocodeCache.set(cacheKey, results);

    return results;
  } catch (err) {
    console.error('searchPlaces error:', err);
    return [];
  }
}

/**
 * Get driving route between two or more points using Mapbox Directions API v5
 * Supports alternative routes and intermediate waypoints.
 * @param {Array<number>} fromCoords - [lng, lat]
 * @param {Array<number>} toCoords - [lng, lat]
 * @param {Array<Array<number>>} [waypoints=[]] - Optional intermediate points [[lng, lat], ...]
 * @returns {Promise<Object>} Route details with alternative routes, distance in km, duration, and summary
 */
export async function getDrivingRoute(fromCoords, toCoords, waypoints = []) {
  if (!fromCoords || !toCoords || fromCoords.length < 2 || toCoords.length < 2) {
    throw new Error('Valid fromCoords and toCoords [lng, lat] are required.');
  }

  const validWaypoints = (waypoints || []).filter((w) => Array.isArray(w) && w.length >= 2);
  const allPoints = [fromCoords, ...validWaypoints, toCoords];
  const coordsStr = allPoints.map((p) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`).join(';');

  const cacheKey = `route:${coordsStr}`;
  if (routeCache.has(cacheKey)) {
    return routeCache.get(cacheKey);
  }

  try {
    const url = `https://api.mapbox.com/directions/v5/mapbox/driving/${coordsStr}?alternatives=true&geometries=geojson&overview=simplified&access_token=${MAPBOX_TOKEN}`;

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Mapbox Directions error: HTTP ${res.status}`);
    }

    const data = await res.json();
    if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
      throw new Error(data.message || 'No driving route found between these locations.');
    }

    const parsedRoutes = data.routes.map((r, index) => {
      const distanceMeters = r.distance || 0;
      const durationSec = r.duration || 0;
      const distanceKm = +(distanceMeters / 1000).toFixed(1);
      const durationText = formatDuration(durationSec);

      const legSummaries = (r.legs || [])
        .map((l) => l.summary)
        .filter(Boolean);

      const legText = legSummaries.join(' / ');
      const summary = legText ? `via ${legText}` : `Route ${index + 1}`;

      return {
        id: index,
        distanceKm,
        distanceMeters,
        durationSeconds: durationSec,
        durationText,
        routeSummary: summary,
        polyline: r.geometry?.coordinates || [],
      };
    });

    const primaryRoute = parsedRoutes[0];
    const result = {
      routes: parsedRoutes,
      primaryRoute,
      distanceKm: primaryRoute.distanceKm,
      distanceMeters: primaryRoute.distanceMeters,
      durationSeconds: primaryRoute.durationSeconds,
      durationText: primaryRoute.durationText,
      routeSummary: primaryRoute.routeSummary,
      polyline: primaryRoute.polyline,
      allPoints,
      from: { lng: fromCoords[0], lat: fromCoords[1] },
      to: { lng: toCoords[0], lat: toCoords[1] },
    };

    if (routeCache.size > 500) routeCache.clear();
    routeCache.set(cacheKey, result);

    return result;
  } catch (err) {
    console.error('getDrivingRoute error:', err);
    throw err;
  }
}

/**
 * Reverse geocode coordinates [lng, lat] to a readable address using Mapbox
 * @param {number} lng
 * @param {number} lat
 * @returns {Promise<Object>}
 */
export async function reverseGeocode(lng, lat) {
  if (lng === undefined || lat === undefined) return null;
  const cacheKey = `rev:${lng.toFixed(4)},${lat.toFixed(4)}`;
  if (geocodeCache.has(cacheKey)) {
    return geocodeCache.get(cacheKey);
  }

  try {
    const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${MAPBOX_TOKEN}&limit=1`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const feat = data.features?.[0];

    if (feat) {
      const context = feat.context || [];
      const district = context.find((c) => c.id.startsWith('district'))?.text || '';
      const region = context.find((c) => c.id.startsWith('region'))?.text || '';

      const result = {
        name: feat.text || feat.place_name,
        fullName: feat.place_name,
        city: district || region,
        state: region,
        coords: [lng, lat],
        lng,
        lat,
      };

      if (geocodeCache.size > 500) geocodeCache.clear();
      geocodeCache.set(cacheKey, result);
      return result;
    }
  } catch (err) {
    console.error('reverseGeocode error:', err);
  }

  return {
    name: `Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    fullName: `Pinned Location (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
    coords: [lng, lat],
    lng,
    lat,
  };
}

