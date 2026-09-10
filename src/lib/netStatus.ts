import { useState, useEffect } from 'react';

export type NetworkStatusState = 'online' | 'reconnecting' | 'offline';

export interface NetworkStatus {
  status: NetworkStatusState;
  isOnline: boolean;
  label: string;
}

export function useNetStatus(): NetworkStatus {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });
  const [isReconnecting, setIsReconnecting] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      setIsReconnecting(true);
      setIsOnline(true);
      // Brief reconnection verification window
      const timer = setTimeout(() => {
        setIsReconnecting(false);
      }, 1500);
      return () => clearTimeout(timer);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setIsReconnecting(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  let status: NetworkStatusState = 'online';
  let label = 'В сети: данные синхронизированы';

  if (!isOnline) {
    status = 'offline';
    label = 'Офлайн: режим чтения из кэша';
  } else if (isReconnecting) {
    status = 'reconnecting';
    label = 'Восстановление подключения…';
  }

  return { status, isOnline, label };
}
