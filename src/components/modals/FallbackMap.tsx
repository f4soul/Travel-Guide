import { useEffect } from 'react';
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
  return (
    <MapContainer 
      center={[position.lat, position.lng]} 
      zoom={13} 
      maxZoom={19}
      style={{ height: '100%', width: '100%', cursor: isSelectingLocation ? 'crosshair' : 'default' }}
      zoomControl={false}
      attributionControl={false}
    >
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        detectRetina={true}
        maxNativeZoom={19}
        maxZoom={19}
      />
      
      <ChangeView center={position} />
      <MapReadyHandler />
      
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
            {note.text && <div className="text-xs text-gray-500 mt-1 line-clamp-2">{note.text}</div>}
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
