export const reverseGeocode = async (lat: number, lng: number): Promise<string | null> => {
  try {
    const geoRes = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`, {
      headers: { 'Accept-Language': 'ru-RU,ru;q=0.9,en-US;q=0.8,en;q=0.7' }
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
      return name || null;
    }
  } catch (geoErr) {
    console.warn('Failed to fetch location name:', geoErr);
  }
  return null;
};
