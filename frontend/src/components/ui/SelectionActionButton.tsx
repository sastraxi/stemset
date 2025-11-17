import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export interface SelectionActionButtonProps {
  mode: "create" | "update";
  onAction: () => void;
  isVisible: boolean;
  isLoading?: boolean;
  variant?: "mobile" | "desktop";
  className?: string;
}

/**
 * Unified button for both "Create Clip" and "Save Changes" actions
 * Handles the common pattern of persisting selection as clip boundaries
 */
export function SelectionActionButton({
  mode,
  onAction,
  isVisible,
  isLoading = false,
  variant = "desktop",
  className,
}: SelectionActionButtonProps) {
  if (!isVisible) return null;

  const text = mode === "create" ? "CREATE CLIP" : "SAVE CHANGES";
  const baseClasses =
    "selection-action-button text-uppercase font-semibold tracking-wider text-sm transition-colors";

  const variantClasses = {
    desktop: "px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-md",
    mobile:
      "w-full px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium",
  };

  return (
    <button
      type="button"
      onClick={onAction}
      disabled={isLoading}
      className={cn(
        baseClasses,
        variantClasses[variant],
        isLoading && "opacity-50 cursor-not-allowed",
        className,
      )}
    >
      {isLoading ? (
        <span className="flex items-center justify-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          {mode === "create" ? "Creating..." : "Saving..."}
        </span>
      ) : (
        text
      )}
    </button>
  );
}
