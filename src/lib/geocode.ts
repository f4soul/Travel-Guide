
const cache = new Map<string, string | null>();
let lastRequestTime = 0;
const DELAY_MS = 1100; // Nominatim requires max 1 req/sec

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export const reverseGeocode = async (lat: number, lng: number): Promise<string | null> => {
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  if (cache.has(cacheKey)) {
    return cache.get(cacheKey)!;
  }

  const now = Date.now();
  const timeSinceLast = now - lastRequestTime;
  if (timeSinceLast < DELAY_MS) {
    await wait(DELAY_MS - timeSinceLast);
  }
  
  lastRequestTime = Date.now(); // update before fetch

  try {
    const geoRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`, {
      headers: { 'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7' },
      signal: AbortSignal.timeout(5000)
    });
    if (geoRes.ok) {
      const geoData = await geoRes.json();
      const name = geoData.address?.amenity || 
                   geoData.address?.building || 
                   geoData.address?.road || 
                   geoData.address?.city || 
                   geoData.address?.town || 
                   geoData.address?.village || 
                   geoData.name;
                   
      cache.set(cacheKey, name || null);
      return name || null;
    }
  } catch (geoErr) {
    console.warn('Failed to fetch location name:', geoErr);
  }
  
  cache.set(cacheKey, null);
  return null;
};
