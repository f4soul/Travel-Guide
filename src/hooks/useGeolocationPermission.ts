import { useState, useEffect, useCallback } from 'react';

export type PermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

/**
 * Hook that tracks geolocation permission state using the Permissions API.
 * Provides methods to check, request, and monitor permission changes.
 * 
 * Key behavior:
 * - On mount, queries navigator.permissions.query({name:'geolocation'})
 * - Listens for permission state changes (e.g. user grants in settings)
 * - Detects PWA standalone mode for platform-specific guidance
 * - requestPermission() calls getCurrentPosition to trigger the browser prompt
 *   (only works when state is 'prompt', NOT when 'denied')
 */
export function useGeolocationPermission() {
  const [permissionState, setPermissionState] = useState<PermissionState>('prompt');
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);

  useEffect(() => {
    // Detect PWA standalone mode
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      ('standalone' in navigator && (navigator as any).standalone === true);
    setIsStandalone(standalone);

    // Detect platform
    const ua = navigator.userAgent;
    const ios = /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
    const android = /Android/.test(ua) && !ios;
    setIsIOS(ios);
    setIsAndroid(android);

    // Check if geolocation is supported at all
    if (!navigator.geolocation) {
      setPermissionState('unsupported');
      return;
    }

    // Query permission state using Permissions API
    const checkPermission = async () => {
      try {
        if (navigator.permissions && navigator.permissions.query) {
          const result = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
          setPermissionState(result.state as PermissionState);

          // Listen for changes (e.g. user changes permission in device settings then returns)
          const handleChange = () => {
            setPermissionState(result.state as PermissionState);
          };
          result.addEventListener('change', handleChange);
          return () => result.removeEventListener('change', handleChange);
        }
      } catch {
        // Permissions API not supported or 'geolocation' not a valid name
        // Fall back: try to detect by calling getCurrentPosition
        // We don't call it here to avoid triggering a prompt — just leave as 'prompt'
      }
    };

    const cleanup = checkPermission();
    return () => {
      cleanup.then(fn => fn?.());
    };
  }, []);

  /**
   * Attempt to request geolocation permission.
   * This ONLY triggers the browser prompt if current state is 'prompt'.
   * If state is 'denied', the browser will NOT show the prompt again —
   * the user must go to device/app settings manually.
   * 
   * Returns the resulting permission state after the attempt.
   */
  const requestPermission = useCallback(async (): Promise<PermissionState> => {
    if (!navigator.geolocation) {
      return 'unsupported';
    }

    return new Promise<PermissionState>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        () => {
          setPermissionState('granted');
          resolve('granted');
        },
        (err) => {
          if (err.code === 1) {
            // PERMISSION_DENIED
            setPermissionState('denied');
            resolve('denied');
          } else {
            // Timeout or position unavailable — permission was likely granted
            // but GPS failed. Don't mark as denied.
            // Re-query the Permissions API if available.
            if (navigator.permissions && navigator.permissions.query) {
              navigator.permissions.query({ name: 'geolocation' as PermissionName }).then(result => {
                setPermissionState(result.state as PermissionState);
                resolve(result.state as PermissionState);
              }).catch(() => resolve('prompt'));
            } else {
              resolve('prompt');
            }
          }
        },
        { enableHighAccuracy: false, timeout: 5000, maximumAge: 300000 }
      );
    });
  }, []);

  /**
   * Re-check permission state. Useful when app returns from background
   * (user might have changed settings).
   */
  const recheckPermission = useCallback(async (): Promise<PermissionState> => {
    try {
      if (navigator.permissions && navigator.permissions.query) {
        const result = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
        setPermissionState(result.state as PermissionState);
        return result.state as PermissionState;
      }
    } catch {
      // ignore
    }
    return permissionState;
  }, [permissionState]);

  /**
   * Whether we can trigger a browser permission prompt.
   * True only when state is 'prompt' (never asked before).
   */
  const canPrompt = permissionState === 'prompt';

  /**
   * Whether geolocation is available (granted or we haven't asked yet).
   */
  const isAvailable = permissionState === 'granted' || permissionState === 'prompt';

  return {
    permissionState,
    isStandalone,
    isIOS,
    isAndroid,
    canPrompt,
    isAvailable,
    requestPermission,
    recheckPermission,
  };
}
