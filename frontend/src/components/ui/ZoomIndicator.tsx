import { useZoom } from "@/contexts/ZoomContext";
import { cn } from "@/lib/utils";

export interface ZoomIndicatorProps {
  className?: string;
  position?: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  showPercentage?: boolean;
}

/**
 * Shows the current zoom level and visible percentage of the recording
 */
export function ZoomIndicator({
  className,
  position = "top-left",
  showPercentage = true,
}: ZoomIndicatorProps) {
  const zoom = useZoom();

  if (!zoom || zoom.scale === 1.0) {
    return null; // Don't show indicator at 100% zoom
  }

  const visiblePercent = zoom.getVisiblePercent();
  const zoomPercent = zoom.scale * 100;

  const positionClasses = {
    "top-left": "top-2 left-2",
    "top-right": "top-2 right-2",
    "bottom-left": "bottom-2 left-2",
    "bottom-right": "bottom-2 right-2",
  };

  return (
    <div
      className={cn(
        "zoom-indicator",
        "absolute z-10 px-2 py-1 rounded text-xs font-mono",
        "bg-black/80 text-white pointer-events-none",
        "backdrop-blur-sm border border-white/20",
        positionClasses[position],
        className,
      )}
    >
      {showPercentage ? (
        <span>{visiblePercent.toFixed(0)}% visible</span>
      ) : (
        <span>{zoomPercent.toFixed(0)}% zoom</span>
      )}
    </div>
  );
}
