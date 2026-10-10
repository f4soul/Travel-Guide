import { useState, useEffect, useRef } from 'react';
import { Search, MapPin, Loader2, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { selectList } from '../../lib/motionPresets';

interface OSMSearchBoxProps {
  onPlaceSelect: (location: { lat: number; lng: number; name?: string }) => void;
}

export function OSMSearchBox({ onPlaceSelect }: OSMSearchBoxProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [isFocused, setIsFocused] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!query.trim() || query.trim().length < 3) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const controller = new AbortController();
    const delayFn = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5&addressdetails=1`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setResults(data);
      } catch (e: any) {
        if (e.name !== 'AbortError') {
          console.error("OSM Search Error", e);
        }
      } finally {
        setIsLoading(false);
      }
    }, 450);

    return () => {
      clearTimeout(delayFn);
      controller.abort();
    };
  }, [query]);

  // Handle outside click
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <div className="absolute top-4 left-1/2 -translate-x-1/2 w-[calc(100%-32px)] max-w-sm z-[1000]" ref={dropdownRef}>
      <div className={`relative flex items-center bg-[var(--surface-color)] rounded-2xl shadow-lg border border-[var(--border-color)] overflow-hidden transition-shadow ${isFocused ? 'ring-2 ring-[var(--accent-color)]/20' : ''}`}>
        <div className="pl-4 pr-2 text-[var(--text-muted)]">
          {isLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}
        </div>
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setIsFocused(true)}
          placeholder="Поиск места..."
          className="flex-1 h-12 bg-transparent text-[var(--text-color)] text-[15px] outline-none placeholder:text-[var(--text-color)]/50 w-full"
        />
        {query && (
          <button
            onClick={() => {
              setQuery('');
              setResults([]);
            }}
            className="p-3 text-[var(--text-muted)] hover:text-[var(--text-color)]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <AnimatePresence>
        {isFocused && results.length > 0 && (
          <motion.div
            {...selectList}
            className="absolute top-full left-0 right-0 mt-2 bg-[var(--surface-color)] border border-[var(--border-color)] rounded-xl shadow-xl overflow-hidden max-h-[60vh] overflow-y-auto"
          >
            {results.map((place, idx) => (
              <button
                key={idx}
                onClick={() => {
                  setQuery(place.display_name.split(',')[0]);
                  setIsFocused(false);
                  onPlaceSelect({
                    lat: parseFloat(place.lat),
                    lng: parseFloat(place.lon),
                    name: place.display_name.split(',')[0]
                  });
                }}
                className="w-full text-left px-4 py-3 hover:bg-[var(--highlight-bg)] border-b border-[var(--border-color)] last:border-0 flex items-start gap-3 transition-colors active:bg-[var(--border-color)]"
              >
                <div className="mt-0.5 shrink-0 w-8 h-8 rounded-full bg-[var(--highlight-bg)] flex items-center justify-center text-[var(--text-muted)]">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-medium text-[var(--text-color)] truncate">
                    {place.display_name.split(',')[0]}
                  </div>
                  <div className="text-[13px] text-[var(--text-muted)] truncate">
                    {place.display_name}
                  </div>
                </div>
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
