import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";

export interface ZoomState {
  scale: number; // 1.0 = default, 2.0 = 200% zoom, 0.5 = 50% zoom
  offset: number; // Pan offset in normalized coordinates (0-1)
  minScale: number; // Minimum zoom level (e.g., 0.1 for 10x zoom out)
  maxScale: number; // Maximum zoom level (e.g., 10 for 1000% zoom in)
}

export interface ZoomActions {
  setZoom: (scale: number, centerPoint?: number) => void;
  pan: (delta: number) => void;
  resetZoom: () => void;
  zoomToFit: () => void;
  zoomToSelection: (startSec: number, endSec: number, duration: number) => void;
  getVisibleRange: (duration: number) => { startSec: number; endSec: number };
  getVisiblePercent: () => number;
}

export interface ZoomContextValue extends ZoomState, ZoomActions {}

const ZoomContext = createContext<ZoomContextValue | null>(null);

interface ZoomProviderProps {
  children: ReactNode;
  recordingId: string;
  initialScale?: number;
  minScale?: number;
  maxScale?: number;
}

// Storage keys for zoom state persistence
const getZoomStorageKeys = (recordingId: string) => ({
  scale: `stemset.zoom.${recordingId}.scale`,
  offset: `stemset.zoom.${recordingId}.offset`,
});

export function ZoomProvider({
  children,
  recordingId,
  initialScale = 1.0,
  minScale = 0.1,
  maxScale = 10,
}: ZoomProviderProps) {
  // Load zoom state from localStorage
  const [zoom, setZoom] = useState<ZoomState>(() => {
    const keys = getZoomStorageKeys(recordingId);
    try {
      const storedScale = localStorage.getItem(keys.scale);
      const storedOffset = localStorage.getItem(keys.offset);
      return {
        scale: storedScale ? parseFloat(storedScale) : initialScale,
        offset: storedOffset ? parseFloat(storedOffset) : 0,
        minScale,
        maxScale,
      };
    } catch (e) {
      console.warn("[ZoomContext] Failed to load zoom state:", e);
      return {
        scale: initialScale,
        offset: 0,
        minScale,
        maxScale,
      };
    }
  });

  // Persist zoom state to localStorage
  const persistZoom = useCallback(
    (newZoom: ZoomState) => {
      const keys = getZoomStorageKeys(recordingId);
      try {
        localStorage.setItem(keys.scale, newZoom.scale.toString());
        localStorage.setItem(keys.offset, newZoom.offset.toString());
      } catch (e) {
        console.warn("[ZoomContext] Failed to persist zoom state:", e);
      }
    },
    [recordingId],
  );

  const setZoomScale = useCallback(
    (scale: number, centerPoint = 0.5) => {
      setZoom(currentZoom => {
        const clampedScale = Math.max(minScale, Math.min(maxScale, scale));

        // Calculate new offset to maintain center point
        const oldViewWidth = 1 / currentZoom.scale;
        const newViewWidth = 1 / clampedScale;
        const centerInView = (centerPoint - currentZoom.offset) / oldViewWidth;
        const newOffset = centerPoint - centerInView * newViewWidth;

        const newZoom = {
          ...currentZoom,
          scale: clampedScale,
          offset: Math.max(0, Math.min(1 - newViewWidth, newOffset)),
        };

        persistZoom(newZoom);
        return newZoom;
      });
    },
    [minScale, maxScale, persistZoom],
  );

  const pan = useCallback(
    (delta: number) => {
      setZoom(currentZoom => {
        const viewWidth = 1 / currentZoom.scale;
        const newOffset = Math.max(
          0,
          Math.min(1 - viewWidth, currentZoom.offset + delta),
        );

        const newZoom = {
          ...currentZoom,
          offset: newOffset,
        };

        persistZoom(newZoom);
        return newZoom;
      });
    },
    [persistZoom],
  );

  const resetZoom = useCallback(() => {
    const newZoom = {
      scale: initialScale,
      offset: 0,
      minScale,
      maxScale,
    };

    setZoom(newZoom);
    persistZoom(newZoom);
  }, [initialScale, minScale, maxScale, persistZoom]);

  const zoomToFit = useCallback(() => {
    const newZoom = {
      scale: 1.0,
      offset: 0,
      minScale,
      maxScale,
    };

    setZoom(newZoom);
    persistZoom(newZoom);
  }, [minScale, maxScale, persistZoom]);

  const zoomToSelection = useCallback(
    (startSec: number, endSec: number, duration: number) => {
      const selectionDuration = endSec - startSec;
      const buffer = Math.min(5, selectionDuration * 0.1); // 5s max buffer or 10% of selection
      const bufferedStart = Math.max(0, startSec - buffer);
      const bufferedEnd = Math.min(duration, endSec + buffer);
      const bufferedDuration = bufferedEnd - bufferedStart;

      const newScale = duration / bufferedDuration;
      const newOffset = bufferedStart / duration;

      const newZoom = {
        scale: Math.max(minScale, Math.min(maxScale, newScale)),
        offset: Math.max(0, Math.min(1 - 1 / newScale, newOffset)),
        minScale,
        maxScale,
      };

      setZoom(newZoom);
      persistZoom(newZoom);
    },
    [minScale, maxScale, persistZoom],
  );

  const getVisibleRange = useCallback(
    (duration: number) => {
      const viewWidth = 1 / zoom.scale;
      const startSec = zoom.offset * duration;
      const endSec = Math.min(duration, (zoom.offset + viewWidth) * duration);
      return { startSec, endSec };
    },
    [zoom.scale, zoom.offset], // Only depend on specific properties
  );

  const getVisiblePercent = useCallback(() => {
    return (1 / zoom.scale) * 100;
  }, [zoom.scale]); // Only depend on scale

  const value: ZoomContextValue = useMemo(() => ({
    scale: zoom.scale,
    offset: zoom.offset,
    minScale: zoom.minScale,
    maxScale: zoom.maxScale,
    setZoom: setZoomScale,
    pan,
    resetZoom,
    zoomToFit,
    zoomToSelection,
    getVisibleRange,
    getVisiblePercent,
  }), [
    zoom.scale,
    zoom.offset,
    zoom.minScale,
    zoom.maxScale,
    setZoomScale,
    pan,
    resetZoom,
    zoomToFit,
    zoomToSelection,
    getVisibleRange,
    getVisiblePercent,
  ]);

  return <ZoomContext.Provider value={value}>{children}</ZoomContext.Provider>;
}

export function useZoom() {
  const context = useContext(ZoomContext);
  if (!context) {
    throw new Error("useZoom must be used within a ZoomProvider");
  }
  return context;
}
