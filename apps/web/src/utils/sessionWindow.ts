import type { MouseEvent } from 'react';

const WIDTH = 480;
const HEIGHT = 800;

// The click handler of a session link: opens the conversation in a small window at the right edge
// of the screen. A click with a modifier key, or a blocked window, is left to the link itself.
// Each click opens its own window: Chromium does not focus a window whose opener is cut.
export function openSessionWindow(event: MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  // Not in the DOM types. They place the window on the screen of the page, not on the first one.
  const screen = window.screen as Screen & { availLeft: number; availTop: number };
  const width = Math.min(WIDTH, screen.availWidth);
  const height = Math.min(HEIGHT, screen.availHeight);
  const left = screen.availLeft + screen.availWidth - width;
  // With noopener in the features the result is null even when the window opens.
  const popup = window.open(
    'about:blank',
    '_blank',
    `popup,width=${width},height=${height},left=${left},top=${screen.availTop}`,
  );
  if (!popup) return;
  event.preventDefault();
  popup.opener = null;
  // location.replace would send the address of this page as the referrer.
  const link = popup.document.createElement('a');
  link.href = event.currentTarget.href;
  link.rel = 'noreferrer';
  link.click();
}
