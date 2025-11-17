import { useCallback, useEffect, useRef, useState } from "react";
import { useZoomGestures } from "@/hooks/useZoomGestures";
import { useZoomControls } from "./useZoomControls";
import { type RangeSelectionContextValue } from "@/contexts/RangeSelectionContext";

export type DragMode = "seek" | "select" | null;

export interface CanvasInteractionOptions {
  canvasRef: React.RefObject<HTMLCanvasElement>;
  duration: number;
  onSeek?: (time: number) => void;
  onPreview?: (time: number | null) => void;
  rangeSelection?: RangeSelectionContextValue | null;
  dragThreshold?: number; // Pixels to drag before it counts as a drag (default: 5)
  onRenderRequest?: () => void; // Callback to trigger a canvas re-render
  // Zoom support
  onZoomChange?: (scale: number, offset: number) => void;
  zoomScale?: number;
  zoomOffset?: number;
  enableZoom?: boolean;
}

export interface CanvasInteractionResult {
  isDragging: boolean;
  handleMouseDown: (e: React.MouseEvent | React.TouchEvent) => void;
  handleMouseMove: (e: React.MouseEvent | React.TouchEvent) => void;
  handleMouseUp: () => void;
  // Zoom event handlers (optional)
  handleWheel?: (e: React.WheelEvent) => void;
  handleKeyDown?: (e: React.KeyboardEvent) => void;
}

/**
 * Hook for handling canvas mouse/touch interactions for seeking and range selection
 */
export function useCanvasInteraction({
  canvasRef,
  duration,
  onSeek,
  onPreview,
  rangeSelection,
  dragThreshold = 5,
  onRenderRequest,
  onZoomChange,
  zoomScale = 1.0,
  zoomOffset = 0,
  enableZoom = true,
}: CanvasInteractionOptions): CanvasInteractionResult {
  const [isDragging, setIsDragging] = useState(false);
  const [dragMode, setDragMode] = useState<DragMode>(null);
  const dragStartPos = useRef<{ x: number; time: number } | null>(null);
  const lastPreviewTime = useRef<number | null>(null);

  // Zoom controls for keyboard and wheel
  const zoomControls = useZoomControls({
    onZoomChange,
    minScale: 0.1,
    maxScale: 10,
  });

  // Mobile zoom gestures
  const zoomGestures = useZoomGestures({
    element: canvasRef,
    enabled: enableZoom,
    onZoom: (scale, centerX, _centerY) => {
      // Convert centerX from normalized coordinates to zoom offset
      const viewWidth = 1 / scale;
      const newOffset = centerX - viewWidth / 2;
      const clampedOffset = Math.max(0, Math.min(1 - viewWidth, newOffset));
      onZoomChange?.(scale, clampedOffset);
    },
    onPan: (deltaX, _deltaY) => {
      // Convert pan delta to zoom offset delta
      const viewWidth = 1 / zoomScale;
      const offsetDelta = -deltaX; // Negative because pan left should decrease offset
      const newOffset = Math.max(
        0,
        Math.min(1 - viewWidth, zoomOffset + offsetDelta),
      );
      onZoomChange?.(zoomScale, newOffset);
    },
  });

  // Sync zoom gestures with current scale
  useEffect(() => {
    zoomGestures.setCurrentScale(zoomScale);
  }, [zoomScale, zoomGestures]);

  // Convert client X position to seek time, accounting for zoom
  const getSeekTime = useCallback(
    (clientX: number): number | null => {
      const canvas = canvasRef.current;
      if (!canvas || duration === 0) return null;

      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;

      // Apply zoom transform to get actual time position
      const viewWidth = 1 / zoomScale;
      const localProgress = Math.max(0, Math.min(x / rect.width, 1));
      const globalProgress = zoomOffset + localProgress * viewWidth;

      return Math.max(0, Math.min(globalProgress * duration, duration));
    },
    [canvasRef, duration, zoomScale, zoomOffset],
  );

  const handleMouseDown = useCallback(
    (e: React.MouseEvent | React.TouchEvent) => {
      if (!onSeek) return;

      e.preventDefault();
      setIsDragging(true);
      setDragMode(null);

      const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
      const seekTime = getSeekTime(clientX);

      if (seekTime !== null) {
        dragStartPos.current = { x: clientX, time: seekTime };

        // Start selecting if range selection is available
        if (rangeSelection) {
          rangeSelection.setIsSelecting(true);
        } else {
          onPreview?.(seekTime);
        }
      }
    },
    [onSeek, onPreview, getSeekTime, rangeSelection],
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent | React.TouchEvent) => {
      if (!isDragging) return;

      e.preventDefault();
      const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
      const seekTime = getSeekTime(clientX);

      if (seekTime === null || !dragStartPos.current) return;

      // Determine drag mode if not yet set
      if (dragMode === null) {
        const dragDistance = Math.abs(clientX - dragStartPos.current.x);
        if (dragDistance > dragThreshold) {
          if (rangeSelection) {
            setDragMode("select");
          } else {
            setDragMode("seek");
            onPreview?.(dragStartPos.current.time);
          }
        }
      }

      // Handle based on mode
      if (dragMode === "select" && rangeSelection) {
        rangeSelection.setRange(dragStartPos.current.time, seekTime, duration);
      } else if (dragMode === "seek") {
        lastPreviewTime.current = seekTime;
        onPreview?.(seekTime);
        onRenderRequest?.(); // Request immediate re-render for smooth preview
      }
    },
    [
      isDragging,
      dragMode,
      getSeekTime,
      onPreview,
      rangeSelection,
      dragThreshold,
      onRenderRequest,
    ],
  );

  const handleMouseUp = useCallback(() => {
    if (isDragging) {
      // Click (not drag)
      if (dragMode === null && dragStartPos.current && onSeek) {
        onSeek(dragStartPos.current.time);
        onPreview?.(null);
      }
      // Commit seek
      else if (
        dragMode === "seek" &&
        onSeek &&
        lastPreviewTime.current !== null
      ) {
        onSeek(lastPreviewTime.current);
        lastPreviewTime.current = null;
        onPreview?.(null);
        onRenderRequest?.(); // Clear preview cursor
      }
      // End selection
      else if (dragMode === "select" && rangeSelection) {
        rangeSelection.setIsSelecting(false);
      }

      // Reset state
      setIsDragging(false);
      setDragMode(null);
      dragStartPos.current = null;
    }
  }, [
    isDragging,
    dragMode,
    onSeek,
    onPreview,
    rangeSelection,
    canvasRef,
    onRenderRequest,
  ]);

  // Global event handlers for dragging outside canvas
  useEffect(() => {
    if (!isDragging) return;

    const handleGlobalMouseUp = () => handleMouseUp();

    const handleGlobalMouseMove = (e: MouseEvent) => {
      const seekTime = getSeekTime(e.clientX);
      if (seekTime === null || !dragStartPos.current) return;

      // Determine drag mode
      if (dragMode === null) {
        const dragDistance = Math.abs(e.clientX - dragStartPos.current.x);
        if (dragDistance > dragThreshold) {
          if (rangeSelection) {
            setDragMode("select");
          } else {
            setDragMode("seek");
            onPreview?.(dragStartPos.current.time);
          }
        }
      }

      // Handle based on mode
      if (dragMode === "select" && rangeSelection) {
        rangeSelection.setRange(dragStartPos.current.time, seekTime, duration);
      } else if (dragMode === "seek") {
        lastPreviewTime.current = seekTime;
        onPreview?.(seekTime);
        onRenderRequest?.();
      }
    };

    const handleGlobalTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      const seekTime = getSeekTime(e.touches[0].clientX);
      if (seekTime === null || !dragStartPos.current) return;

      // Determine drag mode
      if (dragMode === null) {
        const dragDistance = Math.abs(
          e.touches[0].clientX - dragStartPos.current.x,
        );
        if (dragDistance > dragThreshold) {
          if (rangeSelection) {
            setDragMode("select");
          } else {
            setDragMode("seek");
            onPreview?.(dragStartPos.current.time);
            onRenderRequest?.();
          }
        }
      }

      // Handle based on mode
      if (dragMode === "select" && rangeSelection) {
        rangeSelection.setRange(dragStartPos.current.time, seekTime, duration);
      } else if (dragMode === "seek") {
        lastPreviewTime.current = seekTime;
        onPreview?.(seekTime);
        onRenderRequest?.();
      }
    };

    const handleGlobalTouchEnd = () => handleMouseUp();

    document.addEventListener("mouseup", handleGlobalMouseUp);
    document.addEventListener("mousemove", handleGlobalMouseMove);
    document.addEventListener("touchend", handleGlobalTouchEnd);
    document.addEventListener("touchmove", handleGlobalTouchMove, {
      passive: false,
    });

    return () => {
      document.removeEventListener("mouseup", handleGlobalMouseUp);
      document.removeEventListener("mousemove", handleGlobalMouseMove);
      document.removeEventListener("touchend", handleGlobalTouchEnd);
      document.removeEventListener("touchmove", handleGlobalTouchMove);
    };
  }, [
    isDragging,
    dragMode,
    getSeekTime,
    handleMouseUp,
    onPreview,
    rangeSelection,
    dragThreshold,
    onRenderRequest,
  ]);

  return {
    isDragging,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    // Zoom event handlers
    handleWheel: enableZoom ? zoomControls.handleWheel : undefined,
    handleKeyDown: enableZoom ? zoomControls.handleKeyDown : undefined,
  };
}
