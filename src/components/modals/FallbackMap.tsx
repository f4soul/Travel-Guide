import { useEffect, useState, useMemo } from 'react';
import { Plus, Minus } from 'lucide-react';
import { OSMSearchBox } from './OSMSearchBox';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { Note } from '../../store/useDataStore';

const createNotePinIcon = (isSelected: boolean) =>
  L.divIcon({
    className: 'bg-transparent border-0',
    iconSize: [36, 42],
    iconAnchor: [18, 38],
    html: `
      <div style="position:relative;width:36px;height:42px;display:flex;align-items:center;justify-content:center;transform:${isSelected ? 'scale(1.16) translateY(-2px)' : 'scale(1)'};transition:transform 0.2s cubic-bezier(0.22,1,0.36,1);">
        ${isSelected ? '<div style="position:absolute;top:2px;width:32px;height:32px;border-radius:9999px;background:var(--accent-color);opacity:0.28;filter:blur(4px);"></div>' : ''}
        <svg width="30" height="36" viewBox="0 0 30 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 6px rgba(0,0,0,0.28));">
          <path d="M15 1C7.268 1 1 7.268 1 15C1 24.25 15 35 15 35C15 35 29 24.25 29 15C29 7.268 22.732 1 15 1Z" fill="var(--accent-color)" stroke="white" stroke-width="2"/>
          <circle cx="15" cy="14.5" r="4.5" fill="white"/>
        </svg>
      </div>
    `,
  });

const draftPinIcon = L.divIcon({
  className: 'bg-transparent border-0',
  iconSize: [36, 42],
  iconAnchor: [18, 38],
  html: `
    <div style="position:relative;width:36px;height:42px;display:flex;align-items:center;justify-content:center;">
      <svg width="30" height="36" viewBox="0 0 30 36" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 6px rgba(0,0,0,0.28));">
        <path d="M15 1C7.268 1 1 7.268 1 15C1 24.25 15 35 15 35C15 35 29 24.25 29 15C29 7.268 22.732 1 15 1Z" fill="#22c55e" stroke="white" stroke-width="2"/>
        <circle cx="15" cy="14.5" r="4.5" fill="white"/>
      </svg>
    </div>
  `,
});

const userPulseIcon = L.divIcon({
  className: 'bg-transparent border-0',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
  html: `
    <div style="position:relative;width:24px;height:24px;display:flex;align-items:center;justify-content:center;">
      <div class="w-4 h-4 bg-blue-500 rounded-full border-2 border-white shadow-lg ring-4 ring-blue-500/30 animate-pulse"></div>
    </div>
  `,
});

function ChangeView({ center }: { center: { lat: number; lng: number } }) {
  const map = useMap();
  useEffect(() => {
    map.setView([center.lat, center.lng], map.getZoom(), { animate: true });
  }, [center, map]);
  return null;
}

function FitBoundsHandler({
  trigger,
  notesWithLocation,
}: {
  trigger: number;
  notesWithLocation: Note[];
}) {
  const map = useMap();
  useEffect(() => {
    if (!trigger || notesWithLocation.length === 0) return;
    if (notesWithLocation.length === 1) {
      const loc = notesWithLocation[0].location!;
      map.setView([loc.lat, loc.lng], 15, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(
      notesWithLocation.map((n) => [n.location!.lat, n.location!.lng] as [number, number])
    );
    map.fitBounds(bounds, { padding: [52, 52], maxZoom: 15, animate: true });
  }, [trigger, notesWithLocation, map]);
  return null;
}

function MapEvents({
  isSelecting,
  onSelect,
  onClearSelection,
}: {
  isSelecting: boolean;
  onSelect: (lat: number, lng: number) => void;
  onClearSelection: () => void;
}) {
  useMapEvents({
    click(e) {
      if (isSelecting) {
        onSelect(e.latlng.lat, e.latlng.lng);
      } else {
        onClearSelection();
      }
    },
  });
  return null;
}

const FallbackZoomControl = () => {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  const maxZoom = map.getMaxZoom() || 18;
  const minZoom = map.getMinZoom() || 0;

  useEffect(() => {
    const handleZoomEnd = () => setZoom(map.getZoom());
    map.on('zoomend', handleZoomEnd);
    return () => {
      map.off('zoomend', handleZoomEnd);
    };
  }, [map]);

  return (
    <div className="absolute right-3 w-10 z-[400] flex flex-col bg-[var(--surface-color)]/95 backdrop-blur-md rounded-xl shadow-md border border-[var(--border-color)] overflow-hidden top-1/2 -translate-y-1/2 transition-transform duration-200">
      <button
        type="button"
        onClick={() => map.setZoom(map.getZoom() + 1)}
        disabled={zoom >= maxZoom}
        aria-label="Приблизить карту"
        className="w-10 h-10 flex items-center justify-center text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors active:scale-95 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <Plus className="w-4 h-4" />
      </button>
      <div className="h-[1px] w-full bg-[var(--border-color)]" />
      <button
        type="button"
        onClick={() => map.setZoom(map.getZoom() - 1)}
        disabled={zoom <= minZoom}
        aria-label="Отдалить карту"
        className="w-10 h-10 flex items-center justify-center text-[var(--text-color)] hover:bg-[var(--highlight-bg)] transition-colors active:scale-95 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <Minus className="w-4 h-4" />
      </button>
    </div>
  );
};

function MapReadyHandler() {
  const map = useMap();
  useEffect(() => {
    const timeoutId = setTimeout(() => map.invalidateSize(), 350);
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
  selectedNoteId: string | null;
  onSelectNote: (noteId: string | null) => void;
  fitBoundsTrigger: number;
}

export function FallbackMap({
  position,
  userLocation,
  notesWithLocation,
  isSelectingLocation,
  draftLocation,
  setDraftLocation,
  setPosition,
  selectedNoteId,
  onSelectNote,
  fitBoundsTrigger,
}: FallbackMapProps) {
  const mapTilerKey =
    import.meta.env.VITE_MAPTILER_API_KEY || (window as any).process?.env?.MAPTILER_API_KEY;

  const defaultPinIcon = useMemo(() => createNotePinIcon(false), []);
  const selectedPinIcon = useMemo(() => createNotePinIcon(true), []);

  return (
    <div className="relative h-full w-full">
      <MapContainer
        center={[position.lat, position.lng]}
        zoom={13}
        maxZoom={18}
        style={{
          height: '100%',
          width: '100%',
          cursor: isSelectingLocation ? 'crosshair' : 'default',
        }}
        zoomControl={false}
        attributionControl={false}
      >
        <TileLayer
          url={
            mapTilerKey
              ? `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${mapTilerKey}`
              : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
          }
          detectRetina={false}
          maxZoom={18}
          maxNativeZoom={18}
        />

        <ChangeView center={position} />
        <FitBoundsHandler trigger={fitBoundsTrigger} notesWithLocation={notesWithLocation} />
        <MapReadyHandler />
        <FallbackZoomControl />

        <div className="leaflet-top leaflet-left" style={{ width: '100%' }}>
          <div className="leaflet-control" style={{ width: '100%', margin: 0, padding: 0 }}>
            <OSMSearchBox
              onPlaceSelect={(loc: { lat: number; lng: number; name?: string }) => {
                if (isSelectingLocation) {
                  setDraftLocation({ ...loc, source: 'gps' } as any);
                } else {
                  setPosition(loc);
                }
              }}
            />
          </div>
        </div>

        <MapEvents
          isSelecting={isSelectingLocation}
          onSelect={(lat, lng) =>
            setDraftLocation({ lat, lng, name: 'Выбранная точка', source: 'gps' })
          }
          onClearSelection={() => onSelectNote(null)}
        />

        {userLocation && (
          <Marker
            position={[userLocation.lat, userLocation.lng]}
            icon={userPulseIcon}
            zIndexOffset={100}
          />
        )}

        {isSelectingLocation && draftLocation && (
          <Marker
            position={[draftLocation.lat, draftLocation.lng]}
            icon={draftPinIcon}
            zIndexOffset={200}
          />
        )}

        {notesWithLocation.map((note) => {
          const isSelected = selectedNoteId === note.id;
          return (
            <Marker
              key={note.id}
              position={[note.location!.lat, note.location!.lng]}
              icon={isSelected ? selectedPinIcon : defaultPinIcon}
              zIndexOffset={isSelected ? 150 : 50}
              eventHandlers={{
                click: (e) => {
                  L.DomEvent.stopPropagation(e);
                  onSelectNote(note.id);
                  setPosition({ lat: note.location!.lat, lng: note.location!.lng });
                },
              }}
            />
          );
        })}
      </MapContainer>
      <div
        className="absolute left-3 z-[400] text-[10px] text-[var(--text-muted)] bg-[var(--surface-color)]/75 backdrop-blur-sm px-1.5 py-0.5 rounded pointer-events-auto"
        style={{ bottom: 'calc(6px + env(safe-area-inset-bottom, 0px))' }}
      >
        <a
          href="https://www.maptiler.com/copyright/"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:underline"
        >
          © MapTiler
        </a>{' '}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:underline"
        >
          © OpenStreetMap
        </a>
      </div>
    </div>
  );
}
