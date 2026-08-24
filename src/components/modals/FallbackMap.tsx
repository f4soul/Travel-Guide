import { useEffect, useState } from 'react';
import { Plus, Minus } from 'lucide-react';
import { OSMSearchBox } from './OSMSearchBox';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { GeolocationResult } from '../../hooks/useGeolocation';
import { Note } from '../../store/useDataStore';

// Fix Leaflet default icon issues in React
import iconUrl from 'leaflet/dist/images/marker-icon.png';
import iconRetinaUrl from 'leaflet/dist/images/marker-icon-2x.png';
import shadowUrl from 'leaflet/dist/images/marker-shadow.png';

L.Icon.Default.mergeOptions({
  iconRetinaUrl,
  iconUrl,
  shadowUrl,
});

const redIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const greenIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

const blueIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/0.7.7/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41]
});

function ChangeView({ center }: { center: { lat: number; lng: number } }) {
  const map = useMap();
  useEffect(() => {
    map.setView([center.lat, center.lng]);
  }, [center, map]);
  return null;
}

function MapEvents({ 
  isSelecting, 
  onSelect 
}: { 
  isSelecting: boolean; 
  onSelect: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      if (isSelecting) {
        onSelect(e.latlng.lat, e.latlng.lng);
      }
    }
  });
  return null;
}

const FallbackZoomControl = ({ isSelectingLocation }: { isSelectingLocation: boolean }) => {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  const maxZoom = map.getMaxZoom() || 18;
  const minZoom = map.getMinZoom() || 0;

  useEffect(() => {
    const handleZoomEnd = () => setZoom(map.getZoom());
    map.on('zoomend', handleZoomEnd);
    return () => { map.off('zoomend', handleZoomEnd); };
  }, [map]);

  return (
    <div 
      className="absolute right-3 w-11 z-[400] flex flex-col transition-transform duration-300 ease-in-out bg-[var(--surface-color)] rounded-xl shadow-md border border-[var(--border-color)] overflow-hidden"
      style={{ 
        bottom: '160px', 
        transform: isSelectingLocation ? 'translateY(-136px)' : 'translateY(0)' 
      }}
    >
      <button 
        type="button"
        onClick={() => map.setZoom(map.getZoom() + 1)}
        disabled={zoom >= maxZoom}
        className="w-full aspect-square flex items-center justify-center text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors active:scale-95 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <Plus className="w-4 h-4" />
      </button>
      <div className="h-[1px] w-full bg-[var(--border-color)]" />
      <button 
        type="button"
        onClick={() => map.setZoom(map.getZoom() - 1)}
        disabled={zoom <= minZoom}
        className="w-full aspect-square flex items-center justify-center text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors active:scale-95 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <Minus className="w-4 h-4" />
      </button>
    </div>
  );
};

function MapReadyHandler() {
  const map = useMap();
  useEffect(() => {
    // Recalculate immediately after mount, with some delay 
    // to allow the panel opening animation to finish
    const timeoutId = setTimeout(() => map.invalidateSize(), 350);

    // Additionally monitor actual changes to the map container size using ResizeObserver.
    // This covers any case: animations, screen rotation, keyboard appearing on mobile, etc.
    const container = map.getContainer();
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(container);

    return () => {
      clearTimeout(timeoutId);
      resizeObserver.disconnect();
    };
  }, [map]);
  return null;
}

interface FallbackMapProps {
  position: { lat: number; lng: number };
  userLocation: GeolocationResult | null;
  notesWithLocation: Note[];
  isSelectingLocation: boolean;
  draftLocation: GeolocationResult | null;
  setDraftLocation: (loc: GeolocationResult) => void;
  setPosition: (loc: { lat: number; lng: number }) => void;
}

export function FallbackMap({ 
  position, 
  userLocation, 
  notesWithLocation, 
  isSelectingLocation, 
  draftLocation, 
  setDraftLocation,
    setPosition
}: FallbackMapProps) {
  const mapTilerKey = import.meta.env.VITE_MAPTILER_API_KEY || (window as any).process?.env?.MAPTILER_API_KEY;

  if (!mapTilerKey) {
    return (
      <div className="flex flex-col items-center justify-center h-full w-full bg-[var(--surface-color)] p-6 text-center z-[1000]">
        <div className="bg-[var(--highlight-bg)] p-6 rounded-2xl max-w-sm border border-[var(--border-color)]">
          <h3 className="text-xl font-bold text-[var(--text-color)] mb-2">Карта недоступна</h3>
          <p className="text-[var(--text-muted)] text-sm mb-4">Для работы резервной карты требуется API ключ MapTiler.</p>
          <code className="text-xs bg-black/5 dark:bg-white/10 px-2 py-1 rounded text-red-500 font-mono">VITE_MAPTILER_API_KEY</code>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <MapContainer 
        center={[position.lat, position.lng]} 
        zoom={13} 
        maxZoom={18}
        style={{ height: '100%', width: '100%', cursor: isSelectingLocation ? 'crosshair' : 'default' }}
        zoomControl={false}
        attributionControl={false}
      >
        <TileLayer
          url={`https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${mapTilerKey}`}
          detectRetina={false}
          maxZoom={18}
          maxNativeZoom={18}
        />
        
        <ChangeView center={position} />
        <MapReadyHandler />
        <FallbackZoomControl isSelectingLocation={isSelectingLocation} />
        
        <div className="leaflet-top leaflet-left" style={{ width: '100%' }}>
          <div className="leaflet-control" style={{ width: '100%', margin: 0, padding: 0 }}>
            <OSMSearchBox 
              onPlaceSelect={(loc: {lat: number, lng: number, name?: string}) => { 
                if (isSelectingLocation) { 
                  setDraftLocation({...loc, source: 'gps'} as any); 
                } else { 
                  setPosition(loc); 
                } 
              }} 
            />
          </div>
        </div>
        
        <MapEvents 
          isSelecting={isSelectingLocation} 
          onSelect={(lat, lng) => setDraftLocation({ lat, lng, name: "Выбранная точка", source: 'gps' })} 
        />

        {userLocation && (
          <Marker position={[userLocation.lat, userLocation.lng]} icon={blueIcon}>
            <Popup>Мое местоположение</Popup>
          </Marker>
        )}

        {isSelectingLocation && draftLocation && (
          <Marker position={[draftLocation.lat, draftLocation.lng]} icon={greenIcon} />
        )}

        {notesWithLocation.map(note => (
          <Marker 
            key={note.id} 
            position={[note.location!.lat, note.location!.lng]} 
            icon={redIcon}
          >
            <Popup>
              <div className="font-medium text-sm">{note.location?.name || 'Локация заметки'}</div>
              {note.text && <div className="text-xs text-[var(--text-muted)] mt-1 line-clamp-2">{note.text}</div>}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      <div className="absolute bottom-1 left-2 z-[400] text-[8px] text-[var(--text-muted)] opacity-50 pointer-events-none select-none mix-blend-difference">
        © MapTiler © OSM
      </div>
    </div>
  );
}
