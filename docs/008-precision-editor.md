# PRECISION EDITOR Implementation Plan

## Overview
This document outlines the implementation plan for the PRECISION EDITOR feature, which enables zoom controls and clip range editing in the RecordingPlayer interface.

## Core Requirements
1. **Zoom Controls**: Mouse wheel (desktop) and pinch (mobile) zoom in/out of the RecordingPlayer interface
2. **Full Recording View**: When viewing clips, show the full recording duration with initial selection set to clip boundaries
3. **Selection Editing**: Allow modifying clip boundaries directly in the interface
4. **Unsaved Changes State**: Track and prevent navigation when clip boundaries are modified
5. **Persistent Save**: Save button to persist modified clip ranges to the database
6. **UI Consistency**: Match existing design patterns for mobile/desktop menu items

## Architecture Analysis

### Current State
- **RecordingPlayer**: Unified player for recordings and clips
  - When `clip` prop provided: plays time-bounded segment (startTimeSec to endTimeSec)
  - When `clip` absent: plays full recording with range selection capability
- **Range Selection**: Handled by `RangeSelectionContext` (desktop only, disabled on mobile)
- **Canvas Interaction**: `useCanvasInteraction` handles seeking and range selection
- **Clip API**: Full CRUD operations available via `updateClipEndpoint`

### Key Components
- **RecordingPlayer** (`/frontend/src/components/player/RecordingPlayer.tsx`)
- **StemPlayer** (`/frontend/src/components/player/StemPlayer.tsx`) 
- **RangeSelectionContext** (`/frontend/src/contexts/RangeSelectionContext.tsx`)
- **Canvas Interaction** (`/frontend/src/lib/player/canvas/useCanvasInteraction.ts`)
- **Waveform Components** (`/frontend/src/lib/player/waveforms/`)

## Implementation Tree

```
frontend/src/
├── contexts/
│   ├── RangeSelectionContext.tsx                    [MODIFY] - Add zoom state and actions
│   └── ZoomContext.tsx                             [CREATE] - New zoom context for waveform scaling
├── components/
│   ├── player/
│   │   ├── RecordingPlayer.tsx                     [MODIFY] - Add unified selection action logic
│   │   └── StemPlayer.tsx                          [MODIFY] - Pass zoom props to waveforms
│   ├── common/
│   │   ├── SongMetadata.tsx                        [MODIFY] - Use unified selection action button
│   │   └── RecordingMenu.tsx                       [MODIFY] - Support unified selection action
│   └── ui/
│       └── SelectionActionButton.tsx               [CREATE] - Unified create/save button component
├── lib/
│   └── player/
│       ├── canvas/
│       │   ├── useCanvasInteraction.ts             [MODIFY] - Add wheel/pinch zoom handlers
│       │   ├── useZoomControls.ts                  [CREATE] - Zoom logic using native feel
│       │   └── waveformUtils.ts                    [MODIFY] - Add zoom-aware rendering utilities
│       └── waveforms/
│           ├── CompositeWaveform.tsx               [MODIFY] - Apply zoom transform to rendering
│           └── SplitWaveforms.tsx                  [MODIFY] - Apply zoom transform to rendering
├── hooks/
│   ├── useUnsavedChanges.ts                        [CREATE] - Track and warn about unsaved changes
│   ├── useUpdateClip.ts                            [MODIFY] - Add optimistic updates
│   └── useZoomGestures.ts                          [CREATE] - Mobile pinch gesture handling
└── api/
    └── generated/                                  [NO CHANGE] - Clip update API already exists
```

## Implementation Details

### 1. Zoom Infrastructure

#### ZoomContext (`contexts/ZoomContext.tsx`)
```typescript
interface ZoomState {
  scale: number;        // 1.0 = default, 2.0 = 200% zoom, 0.5 = 50% zoom
  offset: number;       // Pan offset in normalized coordinates (0-1)
  minScale: number;     // Minimum zoom level (e.g., 0.1 for 10x zoom out)
  maxScale: number;     // Maximum zoom level (e.g., 10 for 1000% zoom in)
}

interface ZoomActions {
  setZoom: (scale: number, centerPoint?: number) => void;
  pan: (delta: number) => void;
  resetZoom: () => void;
  zoomToFit: () => void;
  zoomToSelection: (startSec: number, endSec: number) => void;
}
```

#### useZoomControls (`lib/player/canvas/useZoomControls.ts`)
```typescript
interface ZoomControlsOptions {
  onZoomChange?: (scale: number, offset: number) => void;
  wheelSensitivity?: number;
  minScale?: number;
  maxScale?: number;
}

// Handles:
// - Native zoom animations for standards compliance
// - Zoom bounds enforcement
// - Center-point-based zooming
```

#### useZoomGestures (`hooks/useZoomGestures.ts`)
```typescript
interface ZoomGesturesOptions {
  onZoom: (scale: number, centerX: number, centerY: number) => void;
  onPan: (deltaX: number, deltaY: number) => void;
  element: RefObject<HTMLElement>;
}

// Handles:
// - Pinch-to-zoom on touch devices
// - Two-finger pan gestures
// - Gesture momentum with native iOS/Android inertia
```

### 2. Modified RecordingPlayer Behavior

#### When Viewing Clips
- **Current**: Plays only clip segment (startTimeSec to endTimeSec), no selection capability
- **New**: Show full recording duration with initial selection set to clip boundaries
- **Selection Editing**: Enable range selection modification 
- **Unsaved Changes**: Track when selection differs from original clip boundaries
- **Action Button**: Show "SAVE CHANGES" when boundaries are modified

#### When Viewing Recordings  
- **Current**: Plays full recording with optional range selection and "CREATE CLIP" button
- **New**: Identical behavior, ensuring consistency
- **Action Button**: Show "CREATE CLIP" when selection exists

```typescript
// RecordingPlayer.tsx modifications
interface RecordingPlayerProps {
  // ... existing props
  enablePrecisionEditing?: boolean; // Enable clip boundary editing
}

// Inside RecordingPlayerInner:
const originalClipRange = clip ? { 
  startSec: clip.startTimeSec, 
  endSec: clip.endTimeSec 
} : null;

const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

// Track when selection differs from original clip
useEffect(() => {
  if (clip && rangeSelection?.selection) {
    const { startSec, endSec } = rangeSelection.selection;
    const changed = startSec !== clip.startTimeSec || endSec !== clip.endTimeSec;
    setHasUnsavedChanges(changed);
  }
}, [rangeSelection?.selection, clip]);

// Unified action button logic
const hasSelection = rangeSelection?.selection.startSec !== null && 
                   rangeSelection?.selection.endSec !== null;
const showActionButton = (!clip && hasSelection) || (clip && hasUnsavedChanges);
const actionMode = clip ? 'update' : 'create';
```

### 3. Unified Selection Action Button

#### Core Insight: Create and Save are the Same Feature
Both "Create Clip" and "Save Changes" represent the same fundamental action: **persisting the current selection as clip boundaries**. The only difference is whether we're creating a new clip or updating an existing one.

**Unified Button Logic**:
- **Recording view + selection**: Show "CREATE CLIP" (calls create clip API)
- **Clip view + modified selection**: Show "SAVE CHANGES" (calls update clip API) 
- **No selection or unmodified clip**: Hide button

#### Simplified Component (`components/ui/SelectionActionButton.tsx`)
```typescript
interface SelectionActionButtonProps {
  mode: 'create' | 'update';
  onAction: () => void;
  isVisible: boolean;
  isLoading?: boolean;
  variant?: 'mobile' | 'desktop';
}

// Button text determined by mode:
// create: "CREATE CLIP"
// update: "SAVE CHANGES"
```

#### Integration Logic
```typescript
// Single unified handler in RecordingPlayer
const handleSelectionAction = async () => {
  if (!rangeSelection?.selection) return;
  
  const { startSec, endSec } = rangeSelection.selection;
  
  if (clip) {
    // Update existing clip
    await updateClipMutation.mutateAsync({
      path: { clip_id: clip.id },
      body: { start_time_sec: startSec, end_time_sec: endSec },
    });
  } else {
    // Create new clip (existing logic)
    onCreateClip?.();
  }
};

// Unified visibility logic
const hasSelection = rangeSelection?.selection.startSec !== null && 
                   rangeSelection?.selection.endSec !== null;
const hasChanges = clip && hasUnsavedChanges;
const showButton = (!clip && hasSelection) || (clip && hasChanges);
const buttonMode = clip ? 'update' : 'create';
```

### 4. Canvas Rendering Modifications

#### Zoom-Aware Waveform Rendering
```typescript
// waveformUtils.ts additions
interface ZoomTransform {
  scale: number;
  offsetPx: number;
}

function applyZoomTransform(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  zoom: ZoomTransform
): void {
  // Apply transform matrix for zoomed rendering
  ctx.setTransform(zoom.scale, 0, 0, 1, zoom.offsetPx, 0);
}

function calculateVisibleTimeRange(
  duration: number,
  zoom: ZoomTransform,
  canvasWidth: number
): { startTime: number; endTime: number } {
  // Calculate which portion of the audio is visible given zoom/pan
}
```

#### Waveform Component Updates
```typescript
// CompositeWaveform.tsx modifications
export interface CompositeWaveformProps {
  // ... existing props
  zoom?: ZoomTransform;
}

// Apply zoom transform before rendering:
if (zoom) {
  applyZoomTransform(ctx, canvas, zoom);
}
```

### 5. Unsaved Changes Protection

#### useUnsavedChanges Hook (`hooks/useUnsavedChanges.ts`)
```typescript
interface UnsavedChangesOptions {
  hasChanges: boolean;
  message?: string;
}

// Handles:
// - beforeunload event listener
// - React Router navigation blocking
// - Custom warning messages
```

### 6. Mobile Considerations

#### Pinch Gesture Implementation
- Use standard Touch Events API
- Implement native feel, however that is done by standard
- Respect system accessibility settings for reduced motion
- Maintain 60fps performance during gestures

#### Touch Interaction Updates
```typescript
// Update useCanvasInteraction to handle:
// - Pinch-to-zoom (preventDefault during zoom)
// - Single finger pan when zoomed
// - Two-finger pan for navigation
// - Distinguish between zoom/pan/seek gestures
```

### 6. Database Integration

#### Unified Selection Persistence Flow
```typescript
const persistSelection = async () => {
  if (!rangeSelection?.selection) return;
  
  const { startSec, endSec } = rangeSelection.selection;
  
  try {
    if (clip) {
      // Update existing clip boundaries
      await updateClipMutation.mutateAsync({
        path: { clip_id: clip.id },
        body: {
          start_time_sec: startSec,
          end_time_sec: endSec,
        },
      });
      setHasUnsavedChanges(false);
      toast.success('Clip boundaries saved');
    } else {
      // Create new clip (delegates to existing create clip modal/logic)
      onCreateClip?.(); // Opens existing CreateClipModal with current selection
    }
  } catch (error) {
    const action = clip ? 'save clip boundaries' : 'create clip';
    toast.error(`Failed to ${action}`);
  }
};
```

### 7. UI/UX Design Consistency

#### Unified Action Button Styling
```css
/* Match existing button patterns from MetadataEditor */
.selection-action-button {
  text-transform: uppercase;
  font-weight: 600;
  letter-spacing: 0.05em;
}

/* Mobile: Full width bottom button */
@media (max-width: 768px) {
  .selection-action-button-mobile {
    position: fixed;
    bottom: 1rem;
    left: 1rem;
    right: 1rem;
    z-index: 50;
  }
}

/* Desktop: Inline with menu */
@media (min-width: 769px) {
  .selection-action-button-desktop {
    /* Match RecordingMenu button styles */
  }
}
```

### Zoom Indicators
```css
.zoom-indicator {
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
  background: rgba(0, 0, 0, 0.8);
  padding: 0.25rem 0.5rem;
  border-radius: 0.25rem;
  font-size: 0.75rem;
  color: white;
  pointer-events: none;
}
```

## Performance Considerations

### Zoom Optimization
- **Throttled Rendering**: Limit canvas updates during zoom to 60fps max
- **Level-of-Detail**: Render fewer waveform details at high zoom levels
- **Viewport Culling**: Only render visible portions of waveforms when zoomed
- **Memory Management**: Efficiently handle large waveform images

### Mobile Performance
- **Touch Event Optimization**: Use passive listeners where possible
- **Hardware Acceleration**: Leverage CSS transforms for smooth animations
- **Memory Awareness**: Monitor memory usage during pinch operations

## Testing Strategy

### Unit Tests
- ZoomContext state management
- Canvas interaction event handling
- Unsaved changes detection logic

### Integration Tests  
- RecordingPlayer with clip precision editing
- Save functionality with API calls
- Navigation blocking with unsaved changes

### E2E Tests
- Complete clip editing workflow
- Zoom in/out on various devices
- Mobile pinch gestures
- Keyboard shortcuts (if implemented)

## Rollout Plan

### Phase 1: Core Infrastructure
1. Implement ZoomContext and useZoomControls
2. Add zoom support to canvas rendering
3. Update waveform components for zoom

### Phase 2: Selection Action Unification
1. Implement unified SelectionActionButton component
2. Modify RecordingPlayer for precision editing
3. Implement unsaved changes tracking
4. Unify create/save action logic

### Phase 3: Mobile Optimization
1. Implement pinch gesture handling
2. Optimize touch interactions
3. Add mobile-specific UI improvements

### Phase 4: Polish & Performance
1. Add zoom indicators and visual feedback
2. Performance optimization
3. Comprehensive testing
4. Documentation updates

## Success Criteria

### Functional Requirements
- ✅ Users can zoom in/out using mouse wheel (desktop)
- ✅ Users can pinch-to-zoom (mobile)  
- ✅ Clip boundaries are editable when viewing clips
- ✅ Unsaved changes are tracked and persist navigation warnings
- ✅ Unified action button appears for both create and save scenarios
- ✅ Button text clearly indicates action ("CREATE CLIP" vs "SAVE CHANGES")
- ✅ Single button logic handles both creation and updates seamlessly
- ✅ Changes persist to database successfully

### Performance Requirements
- ✅ Zoom interactions maintain 60fps
- ✅ Waveform rendering remains smooth during zoom
- ✅ Memory usage stays reasonable during extended zoom sessions
- ✅ Mobile gestures feel responsive and native

### UX Requirements  
- ✅ UI matches existing design patterns
- ✅ Button placement is intuitive and context-aware (mobile vs desktop)
- ✅ Button text clearly indicates action ("CREATE CLIP" vs "SAVE CHANGES")
- ✅ Zoom behavior feels natural and expected
- ✅ Error states are handled gracefully
- ✅ Accessibility requirements are met
