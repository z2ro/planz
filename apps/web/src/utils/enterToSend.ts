import type { KeyboardEvent } from 'react';

// Enter sends the text of a box, and Shift+Enter makes a new line. A held key sends nothing more.
export function enterToSend(send: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (!e.repeat) send();
  };
}
