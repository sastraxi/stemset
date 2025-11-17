import { type RefObject, useCallback, useEffect, useRef } from "react";

export interface ZoomGesturesOptions {
  onZoom: (scale: number, centerX: number, centerY: number) => void;
  onPan: (deltaX: number, deltaY: number) => void;
  element: RefObject<HTMLElement>;
  enabled?: boolean;
}

interface TouchState {
  initialDistance: number;
  initialScale: number;
  initialCenter: { x: number; y: number };
  lastCenter: { x: number; y: number };
}

/**
 * Hook for handling pinch-to-zoom and pan gestures on touch devices
 */
export function useZoomGestures({
  onZoom,
  onPan,
  element,
  enabled = true,
}: ZoomGesturesOptions) {
  const touchStateRef = useRef<TouchState | null>(null);
  const currentScaleRef = useRef(1.0);

  // Calculate distance between two touch points
  const getTouchDistance = useCallback(
    (touch1: Touch, touch2: Touch): number => {
      const dx = touch1.clientX - touch2.clientX;
      const dy = touch1.clientY - touch2.clientY;
      return Math.sqrt(dx * dx + dy * dy);
    },
    [],
  );

  // Calculate center point between two touches
  const getTouchCenter = useCallback(
    (touch1: Touch, touch2: Touch): { x: number; y: number } => {
      return {
        x: (touch1.clientX + touch2.clientX) / 2,
        y: (touch1.clientY + touch2.clientY) / 2,
      };
    },
    [],
  );

  // Convert touch center to normalized coordinates (0-1)
  const getNormalizedCenter = useCallback(
    (center: { x: number; y: number }): { x: number; y: number } => {
      const el = element.current;
      if (!el) return { x: 0.5, y: 0.5 };

      const rect = el.getBoundingClientRect();
      return {
        x: (center.x - rect.left) / rect.width,
        y: (center.y - rect.top) / rect.height,
      };
    },
    [element],
  );

  const handleTouchStart = useCallback(
    (e: TouchEvent) => {
      if (!enabled || e.touches.length !== 2) {
        touchStateRef.current = null;
        return;
      }

      const touch1 = e.touches[0];
      const touch2 = e.touches[1];
      const distance = getTouchDistance(touch1, touch2);
      const center = getTouchCenter(touch1, touch2);

      touchStateRef.current = {
        initialDistance: distance,
        initialScale: currentScaleRef.current,
        initialCenter: center,
        lastCenter: center,
      };

      // Prevent default scrolling/zooming
      e.preventDefault();
    },
    [enabled, getTouchDistance, getTouchCenter],
  );

  const handleTouchMove = useCallback(
    (e: TouchEvent) => {
      if (!enabled || !touchStateRef.current || e.touches.length !== 2) {
        return;
      }

      const touch1 = e.touches[0];
      const touch2 = e.touches[1];
      const distance = getTouchDistance(touch1, touch2);
      const center = getTouchCenter(touch1, touch2);
      const touchState = touchStateRef.current;

      // Calculate zoom scale
      const scaleChange = distance / touchState.initialDistance;
      const newScale = touchState.initialScale * scaleChange;

      // Calculate pan delta
      const panDelta = {
        x: center.x - touchState.lastCenter.x,
        y: center.y - touchState.lastCenter.y,
      };

      // Update last center
      touchState.lastCenter = center;
      currentScaleRef.current = newScale;

      // Get normalized center for zoom
      const normalizedCenter = getNormalizedCenter(center);

      // Trigger callbacks
      onZoom(newScale, normalizedCenter.x, normalizedCenter.y);

      // Only trigger pan if there's significant movement
      if (Math.abs(panDelta.x) > 2 || Math.abs(panDelta.y) > 2) {
        const el = element.current;
        if (el) {
          const rect = el.getBoundingClientRect();
          onPan(panDelta.x / rect.width, panDelta.y / rect.height);
        }
      }

      e.preventDefault();
    },
    [
      enabled,
      getTouchDistance,
      getTouchCenter,
      getNormalizedCenter,
      onZoom,
      onPan,
      element,
    ],
  );

  const handleTouchEnd = useCallback((e: TouchEvent) => {
    if (e.touches.length < 2) {
      touchStateRef.current = null;
    }
  }, []);

  // Set up touch event listeners
  useEffect(() => {
    const el = element.current;
    if (!el || !enabled) return;

    const options: AddEventListenerOptions = { passive: false };

    el.addEventListener("touchstart", handleTouchStart, options);
    el.addEventListener("touchmove", handleTouchMove, options);
    el.addEventListener("touchend", handleTouchEnd, options);

    return () => {
      el.removeEventListener("touchstart", handleTouchStart);
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
    };
  }, [element, enabled, handleTouchStart, handleTouchMove, handleTouchEnd]);

  return {
    // Expose the current scale for external reference
    getCurrentScale: () => currentScaleRef.current,
    setCurrentScale: (scale: number) => {
      currentScaleRef.current = scale;
    },
  };
}
