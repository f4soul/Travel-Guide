import { useEffect, useState } from 'react';
import { Plus, Minus, ChevronRight } from 'lucide-react';
import { OSMSearchBox } from './OSMSearchBox';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { Note } from '../../store/useDataStore';
import { useUiStore } from '../../store/useUiStore';
import { scrollToAndHighlight } from '../../lib/scroll';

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
        bottom: '220px', 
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
  userLocation: { lat: number; lng: number } | null;
  notesWithLocation: Note[];
  isSelectingLocation: boolean;
  draftLocation: { lat: number; lng: number; name?: string; source?: string } | null;
  setDraftLocation: (loc: { lat: number; lng: number; name?: string; source?: string }) => void;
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
  const closePanel = useUiStore((s) => s.closePanel);
  const mapTilerKey = import.meta.env.VITE_MAPTILER_API_KEY || (window as any).process?.env?.MAPTILER_API_KEY;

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
          url={mapTilerKey ? `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${mapTilerKey}` : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"}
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
              <div className="font-medium text-sm text-gray-900">{note.location?.name || 'Локация заметки'}</div>
              {note.text && <div className="text-xs text-gray-700 mt-1 line-clamp-2">{note.text}</div>}
              {note.sectionId && (
                <button
                  type="button"
                  onClick={() => {
                    closePanel();
                    setTimeout(() => {
                      const el = document.getElementById(note.sectionId!) || document.querySelector(`[data-legacy-id="${note.sectionId}"]`);
                      if (el) {
                        scrollToAndHighlight(el as HTMLElement, 100);
                      }
                    }, 150);
                  }}
                  className="mt-2 text-left text-xs text-[var(--accent-color)] hover:underline flex items-center justify-between w-full font-medium cursor-pointer bg-transparent border-0 p-0"
                >
                  <span>Открыть секцию гида</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              )}
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      <div className="absolute bottom-2 left-2 z-[400] text-[10px] text-[var(--text-color)] bg-white/70 dark:bg-black/50 px-1.5 py-0.5 rounded pointer-events-auto">
        <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener noreferrer" className="hover:underline">© MapTiler</a> 
        {" "} <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="hover:underline">© OpenStreetMap contributors</a>
      </div>
    </div>
  );
}
