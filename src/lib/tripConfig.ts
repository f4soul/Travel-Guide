export interface TripConfig {
  title: string;
  shortTitle: string;
  subtitle: string;
  accentColor: string;
  accentColorDark: string;
  guideFile: string;
  defaultLocation?: { lat: number; lng: number };
}

export const defaultTripConfig: TripConfig = {
  title: 'Путеводитель',
  shortTitle: 'Путеводитель',
  subtitle: '',
  accentColor: '#c1440e',
  accentColorDark: '#e35a1c',
  guideFile: '/guide.md',
};

export async function loadTripConfig(): Promise<TripConfig> {
  try {
    const response = await fetch('/trip-config.json');
    if (!response.ok) throw new Error(`Unable to load trip config: ${response.status}`);
    return { ...defaultTripConfig, ...(await response.json()) };
  } catch (error) {
    console.warn('Using the default trip configuration.', error);
    return defaultTripConfig;
  }
}
