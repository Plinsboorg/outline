import type * as React from "react";

/**
 * Whether the primary pointer is a finger rather than a mouse or pen.
 *
 * @returns true on touch screens.
 */
export const isCoarsePointer = (): boolean =>
  typeof window !== "undefined" &&
  window.matchMedia("(pointer: coarse)").matches;

/**
 * Context menu handler for elements that start a drag on long press. On touch
 * screens a long press also opens the browser's own link menu, which covers
 * the drag, so the menu is suppressed there; mouse right-click is untouched.
 *
 * @param event The context menu event.
 */
export const preventTouchContextMenu = (event: React.MouseEvent) => {
  if (isCoarsePointer()) {
    event.preventDefault();
  }
};
