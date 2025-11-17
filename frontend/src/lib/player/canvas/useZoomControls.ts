import { useCallback, useRef } from "react";

export interface ZoomControlsOptions {
  onZoomChange?: (scale: number, offset: number) => void;
  wheelSensitivity?: number;
  minScale?: number;
  maxScale?: number;
}

export interface ZoomControlsResult {
  handleWheel: (e: React.WheelEvent) => void;
  handleKeyDown: (e: React.KeyboardEvent) => void;
}

/**
 * Hook for handling zoom controls with wheel and keyboard input
 */
export function useZoomControls({
  onZoomChange,
  wheelSensitivity = 0.001,
  minScale = 0.1,
  maxScale = 10,
}: ZoomControlsOptions): ZoomControlsResult {
  const zoomStateRef = useRef({ scale: 1.0, offset: 0 });

  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();

      // Get mouse position relative to the element for center-point zooming
      const rect = e.currentTarget.getBoundingClientRect();
      const centerPoint = (e.clientX - rect.left) / rect.width;

      // Calculate new scale based on wheel direction
      const scaleFactor = 1 - e.deltaY * wheelSensitivity;
      const newScale = Math.max(
        minScale,
        Math.min(maxScale, zoomStateRef.current.scale * scaleFactor),
      );

      // Calculate new offset to maintain center point
      const oldViewWidth = 1 / zoomStateRef.current.scale;
      const newViewWidth = 1 / newScale;
      const centerInView =
        (centerPoint - zoomStateRef.current.offset) / oldViewWidth;
      const newOffset = centerPoint - centerInView * newViewWidth;

      // Clamp offset to valid range
      const clampedOffset = Math.max(0, Math.min(1 - newViewWidth, newOffset));

      // Update state
      zoomStateRef.current = {
        scale: newScale,
        offset: clampedOffset,
      };

      onZoomChange?.(newScale, clampedOffset);
    },
    [onZoomChange, wheelSensitivity, minScale, maxScale],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      // Only handle if not typing in an input
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      let handled = false;

      switch (e.code) {
        case "Equal":
        case "NumpadAdd":
          // Zoom in
          if (e.ctrlKey || e.metaKey) {
            const newScale = Math.min(
              maxScale,
              zoomStateRef.current.scale * 1.5,
            );
            zoomStateRef.current.scale = newScale;
            onZoomChange?.(newScale, zoomStateRef.current.offset);
            handled = true;
          }
          break;
        case "Minus":
        case "NumpadSubtract":
          // Zoom out
          if (e.ctrlKey || e.metaKey) {
            const newScale = Math.max(
              minScale,
              zoomStateRef.current.scale / 1.5,
            );
            zoomStateRef.current.scale = newScale;
            onZoomChange?.(newScale, zoomStateRef.current.offset);
            handled = true;
          }
          break;
        case "Digit0":
        case "Numpad0":
          // Reset zoom
          if (e.ctrlKey || e.metaKey) {
            zoomStateRef.current = { scale: 1.0, offset: 0 };
            onZoomChange?.(1.0, 0);
            handled = true;
          }
          break;
        case "ArrowLeft":
          // Pan left
          if (e.ctrlKey || e.metaKey) {
            const viewWidth = 1 / zoomStateRef.current.scale;
            const panAmount = viewWidth * 0.1; // Pan 10% of visible width
            const newOffset = Math.max(
              0,
              zoomStateRef.current.offset - panAmount,
            );
            zoomStateRef.current.offset = newOffset;
            onZoomChange?.(zoomStateRef.current.scale, newOffset);
            handled = true;
          }
          break;
        case "ArrowRight":
          // Pan right
          if (e.ctrlKey || e.metaKey) {
            const viewWidth = 1 / zoomStateRef.current.scale;
            const panAmount = viewWidth * 0.1; // Pan 10% of visible width
            const newOffset = Math.min(
              1 - viewWidth,
              zoomStateRef.current.offset + panAmount,
            );
            zoomStateRef.current.offset = newOffset;
            onZoomChange?.(zoomStateRef.current.scale, newOffset);
            handled = true;
          }
          break;
      }

      if (handled) {
        e.preventDefault();
      }
    },
    [onZoomChange, minScale, maxScale],
  );

  return {
    handleWheel,
    handleKeyDown,
  };
}
