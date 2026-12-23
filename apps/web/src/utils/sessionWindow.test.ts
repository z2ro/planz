import { afterEach, beforeEach, describe } from 'node:test';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { JSDOM } from 'jsdom';
import { SESSION_LINKS, sessionWindowCases } from '../../test/sessionWindowCases';
import { openSessionWindow } from './sessionWindow';

const replacedGlobals = ['window', 'document'];
let saved: Map<string, PropertyDescriptor | undefined>;

describe('openSessionWindow', () => {
  beforeEach(() => {
    saved = new Map(
      replacedGlobals.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
    );
    const { window } = new JSDOM('', { url: 'http://web.test' });
    for (const [name, value] of Object.entries({ window, document: window.document }))
      Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  });

  afterEach(() => {
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete (globalThis as Record<string, unknown>)[name];
    }
  });

  sessionWindowCases(() => {
    for (const href of SESSION_LINKS) {
      const link = document.createElement('a');
      Object.assign(link, { href, target: '_blank', rel: 'noopener noreferrer' });
      link.addEventListener('click', (event) =>
        openSessionWindow(event as unknown as ReactMouseEvent<HTMLAnchorElement>),
      );
      document.body.append(link);
    }
  });
});
