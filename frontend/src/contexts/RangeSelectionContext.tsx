import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export interface RangeSelection {
  startSec: number | null;
  endSec: number | null;
}

export interface RangeSelectionContextValue {
  selection: RangeSelection;
  setInPoint: (timeSec: number, duration: number) => void;
  setOutPoint: (timeSec: number, duration: number) => void;
  setRange: (startSec: number, endSec: number, duration: number) => void;
  clearSelection: () => void;
  isSelecting: boolean;
  setIsSelecting: (selecting: boolean) => void;
}

const RangeSelectionContext = createContext<RangeSelectionContextValue | null>(
  null,
);

interface RangeSelectionProviderProps {
  children: ReactNode;
  enabled?: boolean;
}

export function RangeSelectionProvider({
  children,
  enabled = true,
}: RangeSelectionProviderProps) {
  const [selection, setSelection] = useState<RangeSelection>({
    startSec: null,
    endSec: null,
  });
  const [isSelecting, setIsSelecting] = useState(false);

  // Functions no longer depend on duration - clamp when called
  const setInPoint = useCallback(
    (timeSec: number, duration: number) => {
      const clampedTime = Math.max(0, Math.min(duration, timeSec));
      setSelection((prev) => {
        // If out-point exists and new in-point is after it, adjust out-point
        if (prev.endSec !== null && clampedTime > prev.endSec) {
          return {
            startSec: clampedTime,
            endSec: null, // Clear out-point if it would be before in-point
          };
        }
        return {
          startSec: clampedTime,
          endSec: prev.endSec,
        };
      });
    },
    [],
  );

  const setOutPoint = useCallback(
    (timeSec: number, duration: number) => {
      const clampedTime = Math.max(0, Math.min(duration, timeSec));
      setSelection((prev) => {
        // If in-point exists and new out-point is before it, adjust in-point
        if (prev.startSec !== null && clampedTime < prev.startSec) {
          return {
            startSec: null, // Clear in-point if it would be after out-point
            endSec: clampedTime,
          };
        }
        // If in-point exists and new out-point equals it, clear both (zero-length selection)
        if (prev.startSec !== null && clampedTime === prev.startSec) {
          return {
            startSec: null,
            endSec: null,
          };
        }
        return {
          startSec: prev.startSec,
          endSec: clampedTime,
        };
      });
    },
    [],
  );

  const setRange = useCallback(
    (startSec: number, endSec: number, duration: number) => {
      const clampedStart = Math.max(0, Math.min(duration, startSec));
      const clampedEnd = Math.max(0, Math.min(duration, endSec));
      setSelection({
        startSec: Math.min(clampedStart, clampedEnd),
        endSec: Math.max(clampedStart, clampedEnd),
      });
    },
    [],
  );

  const clearSelection = useCallback(() => {
    setSelection({ startSec: null, endSec: null });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Only handle if not typing in an input
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      // TODO: Wire up to current playback position when integrating with RecordingPlayer
      // For now, these will be called with the current playback position from the parent
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled]);

  const value: RangeSelectionContextValue = useMemo(() => ({
    selection,
    setInPoint,
    setOutPoint,
    setRange,
    clearSelection,
    isSelecting,
    setIsSelecting,
  }), [
    selection,
    setInPoint,
    setOutPoint,
    setRange,
    clearSelection,
    isSelecting,
    setIsSelecting,
  ]);

  return (
    <RangeSelectionContext.Provider value={value}>
      {children}
    </RangeSelectionContext.Provider>
  );
}

export function useRangeSelection() {
  const context = useContext(RangeSelectionContext);
  if (!context) {
    return null;
  }
  return context;
}
