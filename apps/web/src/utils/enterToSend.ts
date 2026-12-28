import type { KeyboardEvent } from 'react';

// Enter sends the text of a box, and Shift+Enter makes a new line. A held key sends nothing more.
// A touch keyboard has no Shift+Enter, so there Enter makes the new line and the button sends.
export function enterToSend(send: () => void) {
  return (e: KeyboardEvent) => {
    // Safari ends the composition before the keydown, and only the key code 229 still marks it.
    const composing = e.nativeEvent.isComposing || e.keyCode === 229;
    if (e.key !== 'Enter' || e.shiftKey || composing) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    e.preventDefault();
    if (!e.repeat) send();
  };
}
