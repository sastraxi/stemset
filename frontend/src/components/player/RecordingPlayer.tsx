import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import type { StemResponse } from "@/api/generated";
import { CreateClipModal } from "@/components/modals/CreateClipModal";
import {
  RangeSelectionProvider,
  useRangeSelection,
} from "@/contexts/RangeSelectionContext";
import { useZoom, ZoomProvider } from "@/contexts/ZoomContext";
import { useUpdateClip } from "@/hooks/queries";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { StemPlayer, type StemPlayerHandle } from "./StemPlayer";

/**
 * Custom hook to manage clip boundary changes and unsaved state
 */
function useClipBoundaryState(clip?: { id: string; startTimeSec: number; endTimeSec: number }) {
  const rangeSelection = useRangeSelection();

  // Single source of truth: derive unsaved changes from selection vs clip boundaries
  // No useState needed - this is pure derived state
  return useMemo(() => {
    if (!clip || !rangeSelection?.selection) return false;
    
    const { startSec, endSec } = rangeSelection.selection;
    if (startSec === null || endSec === null) return false;
    
    return (
      Math.abs(startSec - clip.startTimeSec) > 0.01 || // 10ms tolerance
      Math.abs(endSec - clip.endTimeSec) > 0.01
    );
  }, [clip?.id, clip?.startTimeSec, clip?.endTimeSec, rangeSelection?.selection?.startSec, rangeSelection?.selection?.endSec]);
}

/**
 * Custom hook to handle zoom and selection initialization
 */
function usePlayerInitialization(
  clip: { id: string; startTimeSec: number; endTimeSec: number } | undefined,
  duration: number | undefined
) {
  const rangeSelection = useRangeSelection();
  const zoomContext = useZoom();
  const lastInitRef = useRef<{ clipId?: string; duration?: number; timestamp?: number }>({});
  
  // Initialize when clip or duration changes
  useEffect(() => {
    if (!duration) return;
    
    // Check if we need to reinitialize
    const needsInit = 
      lastInitRef.current.clipId !== clip?.id || 
      lastInitRef.current.duration !== duration;
      
    if (!needsInit) return;
    
    // Prevent rapid re-initialization
    const now = Date.now();
    if (lastInitRef.current.timestamp && (now - lastInitRef.current.timestamp) < 100) {
      return;
    }
    
    if (clip && rangeSelection && zoomContext) {
      // CLIP MODE: Set initial selection and zoom
      rangeSelection.setRange(clip.startTimeSec, clip.endTimeSec, duration);
      zoomContext.zoomToSelection(clip.startTimeSec, clip.endTimeSec, duration);
    } else if (!clip && zoomContext) {
      // RECORDING MODE: Reset to full view
      zoomContext.resetZoom();
    }
    
    // Update ref to prevent re-initialization
    lastInitRef.current = { clipId: clip?.id, duration, timestamp: now };
  }, [clip?.id, clip?.startTimeSec, clip?.endTimeSec, duration]); // Proper dependencies
}
/**
 * RecordingPlayer - Unified player for recordings and clips.
 *
 * When clip is provided:
 * - Shows full recording duration with initial selection set to clip boundaries
 * - Enables precision editing of clip boundaries
 * - Tracks unsaved changes and prevents navigation
 * - Shows "SAVE CHANGES" button when boundaries are modified
 *
 * When clip is absent:
 * - Plays full recording
 * - Saves/loads playback position
 * - Includes range selection and clip creation
 * - Shows "CREATE CLIP" button when selection exists
 */
interface RecordingPlayerProps {
  recordingId: string;
  stemsData: StemResponse[];
  profileName: string;
  fileName: string;
  clip?: {
    id: string;
    startTimeSec: number;
    endTimeSec: number;
  };
  onLoadingChange?: (isLoading: boolean) => void;
  onDurationChange?: (duration: number) => void;
  onCurrentTimeChange?: (currentTime: number) => void;
  onCreateClipChange?: (
    handler: (() => void) | null,
    hasSelection: boolean,
  ) => void;
  duration?: number;
}

// Inner component that uses the RangeSelectionContext and ZoomContext
function RecordingPlayerInner(
  props: RecordingPlayerProps & { disableSelection?: boolean },
  ref: React.ForwardedRef<StemPlayerHandle>,
) {
  const {
    recordingId,
    profileName,
    clip,
    disableSelection,
    duration,
  } = props;
  const [currentTime, setCurrentTime] = useState(0);
  const [isLooping, setIsLooping] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const stemPlayerRef = useRef<StemPlayerHandle>(null);
  const seekingInternallyRef = useRef(false);

  // Range selection context
  const rangeSelection = useRangeSelection();

  // Zoom context
  const zoomContext = useZoom();

  // Update clip mutation
  const updateClipMutation = useUpdateClip();

  // Custom hooks for state management
  const hasUnsavedChanges = useClipBoundaryState(clip);
  usePlayerInitialization(clip, duration);

  // Unsaved changes protection
  useUnsavedChanges({
    hasChanges: hasUnsavedChanges,
    message: "You have unsaved clip changes. Are you sure you want to leave?",
    enabled: !!clip,
  });

  // Expose StemPlayer handle to parent
  useImperativeHandle(ref, () => {
    if (!stemPlayerRef.current) {
      throw new Error("StemPlayer ref is null");
    }
    return stemPlayerRef.current;
  }, []);

  // Derive selection state from range selection
  const hasSelection = useMemo(
    () =>
      rangeSelection
        ? rangeSelection.selection.startSec !== null &&
          rangeSelection.selection.endSec !== null
        : false,
    [rangeSelection?.selection?.startSec, rangeSelection?.selection?.endSec]
  );

  // Unified selection action handler (stable function)
  const handleSelectionAction = useCallback(() => {
    if (clip && hasUnsavedChanges) {
      // Inline handleSaveChanges to avoid circular dependency
      if (!rangeSelection?.selection) return;
      const { startSec, endSec } = rangeSelection.selection;
      if (startSec === null || endSec === null) return;
      
      updateClipMutation.mutateAsync({
        path: { clip_id: clip.id },
        body: {
          start_time_sec: startSec,
          end_time_sec: endSec,
        },
      }).then(() => {
        toast.success("Clip boundaries saved");
      }).catch((error) => {
        console.error("Failed to update clip:", error);
        toast.error("Failed to save clip boundaries");
      });
    } else if (!clip && hasSelection) {
      setModalOpen(true);
    }
  }, [clip?.id, hasUnsavedChanges, hasSelection, rangeSelection?.selection?.startSec, rangeSelection?.selection?.endSec, updateClipMutation]);

  // Notify parent of action handler and button state
  useEffect(() => {
    const shouldShowButton = (!clip && hasSelection) || (clip && hasUnsavedChanges);
    props.onCreateClipChange?.(handleSelectionAction, shouldShowButton || false);
  }, [handleSelectionAction, hasSelection, hasUnsavedChanges, clip?.id, props.onCreateClipChange]);

  // When a selection is made, if the cursor is outside of it, move it to the start.
  useEffect(() => {
    if (!rangeSelection?.selection || rangeSelection.isSelecting) return;

    const { startSec, endSec } = rangeSelection.selection;
    if (startSec !== null && endSec !== null) {
      if (currentTime < startSec || currentTime > endSec) {
        stemPlayerRef.current?.seek(startSec);
      }
    }
  }, [rangeSelection?.selection?.startSec, rangeSelection?.selection?.endSec, rangeSelection?.isSelecting]); // Removed currentTime to prevent infinite loop

  // No keyboard handling here - StemPlayer handles spacebar, L for loop, etc.

  const handleCurrentTimeChange = useCallback((newTime: number) => {
    // If we are internally seeking, don't process this time update as a new event
    if (seekingInternallyRef.current) {
      seekingInternallyRef.current = false; // Reset the flag
      return;
    }

    // Always update internal and external time
    setCurrentTime(newTime);
    props.onCurrentTimeChange?.(newTime);

    // Use current selection for looping
    const activeSelection =
      hasSelection &&
      rangeSelection &&
      rangeSelection.selection.startSec !== null &&
      rangeSelection.selection.endSec !== null
        ? {
            startSec: rangeSelection.selection.startSec,
            endSec: rangeSelection.selection.endSec,
          }
        : null;

    // 1. Handle selection-based looping/stopping
    if (activeSelection) {
      if (newTime >= activeSelection.endSec) {
        seekingInternallyRef.current = true; // Set flag before seeking
        if (isLooping) {
          stemPlayerRef.current?.seek(activeSelection.startSec);
        } else {
          stemPlayerRef.current?.pause();
          stemPlayerRef.current?.seek(activeSelection.startSec);
        }
        return; // Stop further processing
      }
    }

    // 2. Handle whole-track looping if no selection is active
    if (isLooping && !activeSelection) {
      const loopStartTime = clip?.startTimeSec ?? 0;
      const loopEndTime = clip?.endTimeSec ?? duration;

      if (loopEndTime && newTime >= loopEndTime - 0.1) {
        seekingInternallyRef.current = true; // Set flag before seeking
        stemPlayerRef.current?.seek(loopStartTime);
      }
    }
  }, [
    props.onCurrentTimeChange,
    hasSelection,
    rangeSelection?.selection?.startSec,
    rangeSelection?.selection?.endSec,
    isLooping,
    clip?.startTimeSec,
    clip?.endTimeSec,
    duration
  ]);

  // Calculate visible time range for zoom (memoized)
  const visibleRange = useMemo(
    () => (zoomContext && duration ? zoomContext.getVisibleRange(duration) : null),
    [zoomContext?.scale, zoomContext?.offset, duration]
  );

  // Use zoom bounds to constrain visible area (precision editing always enabled for clips)
  const startTimeSec = visibleRange?.startSec;
  const endTimeSec = visibleRange?.endSec;

  return (
    <div className="relative">
      <StemPlayer
        ref={stemPlayerRef}
        {...props}
        onDurationChange={props.onDurationChange}
        onCurrentTimeChange={handleCurrentTimeChange}
        // Use zoom bounds to constrain visible area
        startTimeSec={startTimeSec}
        endTimeSec={endTimeSec}
        // Position persistence: disabled for clips since they support precision editing
        disablePositionPersistence={!!clip}
        // Loop and selection props
        isLooping={isLooping}
        onToggleLoop={() => setIsLooping((prev) => !prev)}
        hasSelection={hasSelection}
        disableSelection={disableSelection && !clip}
        selection={rangeSelection?.selection}
      />

      {/* Create Clip Modal - only for recordings */}
      {!clip &&
        hasSelection &&
        rangeSelection &&
        rangeSelection.selection.startSec !== null &&
        rangeSelection.selection.endSec !== null && (
          <CreateClipModal
            open={modalOpen}
            onOpenChange={setModalOpen}
            startSec={rangeSelection.selection.startSec}
            endSec={rangeSelection.selection.endSec}
            recordingId={recordingId}
            profileName={profileName}
          />
        )}
    </div>
  );
}

const RecordingPlayerInnerWithRef = forwardRef(RecordingPlayerInner);

export const RecordingPlayer = forwardRef<
  StemPlayerHandle,
  RecordingPlayerProps
>((props, ref) => {
  const [duration, setDuration] = useState(0);

  // Stable duration change handler - DO NOT include duration in deps!
  const handleDurationChange = useCallback((newDuration: number) => {
    setDuration(newDuration);
    props.onDurationChange?.(newDuration);
  }, [props.onDurationChange]);

  // Always wrap in both ZoomProvider and RangeSelectionProvider
  // Enable range selection for both recordings and clips
  const enableRangeSelection = true;

  return (
    <ZoomProvider recordingId={props.recordingId}>
      <RangeSelectionProvider
        enabled={enableRangeSelection} // Now enabled on mobile too
      >
        <RecordingPlayerInnerWithRef
          {...props}
          ref={ref}
          duration={duration}
          onDurationChange={handleDurationChange}
          disableSelection={false} // Never disable selection now
        />
      </RangeSelectionProvider>
    </ZoomProvider>
  );
});

RecordingPlayer.displayName = "RecordingPlayer";
