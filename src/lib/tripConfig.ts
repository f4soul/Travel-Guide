export interface TripConfig {
  title: string;
  shortTitle: string;
  subtitle: string;
  accentColor: string;
  accentColorDark: string;
  defaultLocation?: { lat: number; lng: number };
}

export const defaultTripConfig: TripConfig = {
  title: 'Nomadic',
  shortTitle: 'Nomadic',
  subtitle: '',
  accentColor: '#c1440e',
  accentColorDark: '#e35a1c',
};

export function loadTripConfig(): Promise<TripConfig> {
  return Promise.resolve(defaultTripConfig);
}


