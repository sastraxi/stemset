import { useCallback, useEffect, useRef } from "react";

export interface UnsavedChangesOptions {
  hasChanges: boolean;
  message?: string;
  enabled?: boolean;
}

/**
 * Hook for tracking and warning about unsaved changes
 * Prevents navigation away from the page and handles React Router navigation
 */
export function useUnsavedChanges({
  hasChanges,
  message = "You have unsaved changes. Are you sure you want to leave?",
  enabled = true,
}: UnsavedChangesOptions) {
  const hasChangesRef = useRef(hasChanges);

  // Update ref when changes state updates
  useEffect(() => {
    hasChangesRef.current = hasChanges;
  }, [hasChanges]);

  // Handle beforeunload event for page navigation
  const handleBeforeUnload = useCallback(
    (e: BeforeUnloadEvent) => {
      if (!enabled || !hasChangesRef.current) {
        return;
      }

      e.preventDefault();
      e.returnValue = message;
      return message;
    },
    [enabled, message],
  );

  // Handle navigation within the app (anchor clicks)
  const handleClick = useCallback(
    (e: MouseEvent) => {
      if (!enabled || !hasChangesRef.current) {
        return;
      }

      const target = e.target as Element;
      const anchor = target.closest("a[href]");

      if (anchor && anchor instanceof HTMLAnchorElement) {
        const href = anchor.href;
        const currentUrl = window.location.href;

        // Only block if it's navigating to a different page
        if (
          href !== currentUrl &&
          !href.startsWith("mailto:") &&
          !href.startsWith("tel:")
        ) {
          if (!confirm(message)) {
            e.preventDefault();
            e.stopPropagation();
          }
        }
      }
    },
    [enabled, message],
  );

  useEffect(() => {
    if (!enabled) return;

    // Add event listeners
    window.addEventListener("beforeunload", handleBeforeUnload);
    document.addEventListener("click", handleClick, true); // Use capture phase

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      document.removeEventListener("click", handleClick, true);
    };
  }, [enabled, handleBeforeUnload, handleClick]);

  // Return whether changes are currently tracked
  return hasChanges;
}
