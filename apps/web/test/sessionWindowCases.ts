import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JSDOM } from 'jsdom';

export const SESSION_LINKS = [
  'https://claude.ai/code/session_demo',
  'https://claude.ai/code/session_demo_2',
];

interface Opened {
  args: unknown[];
  popup: { closed: boolean };
  loads: { href: string; rel: string; target: string; openerCut: boolean }[];
}

// Stands in for the browser: each window.open gives a blank window that records its loads.
function fakeBrowser({ blocked = false } = {}): Opened[] {
  const opened: Opened[] = [];
  const screen = { availLeft: 1920, availTop: 30, availWidth: 1600, availHeight: 1000 };
  Object.defineProperty(window, 'screen', { value: screen, configurable: true });
  window.open = (...args: unknown[]) => {
    const loads: Opened['loads'] = [];
    const blank = new JSDOM('').window;
    const popup = { opener: window as unknown, closed: false, document: blank.document };
    blank.HTMLAnchorElement.prototype.click = function () {
      const { href, rel, target } = this;
      loads.push({ href, rel, target, openerCut: popup.opener === null });
    };
    opened.push({ args, popup, loads });
    return blocked ? null : (popup as unknown as Window);
  };
  return opened;
}

// False when the page took the click over, true when the browser follows the link.
function click(link: HTMLAnchorElement, init: MouseEventInit = {}, type = 'click') {
  const { MouseEvent } = link.ownerDocument.defaultView!;
  return link.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...init }));
}

// `render` shows a link for each of SESSION_LINKS.
export function sessionWindowCases(render: () => void | Promise<void>) {
  const links = async () => {
    await render();
    return SESSION_LINKS.map((href) => {
      const link = document.querySelector<HTMLAnchorElement>(`a[href="${href}"]`);
      assert.ok(link, `no link to ${href}`);
      assert.equal(link.target, '_blank');
      assert.equal(link.rel, 'noopener noreferrer');
      return link;
    });
  };

  it('opens a small window at the right edge of the screen, and keeps the page', async () => {
    const [link] = await links();
    const opened = fakeBrowser();
    const page = window.location.href;
    assert.equal(click(link), false);
    assert.equal(opened.length, 1);
    assert.deepEqual(opened[0].args, [
      'about:blank',
      '_blank',
      'popup,width=480,height=800,left=3040,top=30',
    ]);
    assert.equal(window.location.href, page);
  });

  it('makes the window no larger than the screen', async () => {
    const [link] = await links();
    const opened = fakeBrowser();
    Object.assign(window.screen, { availLeft: 0, availTop: 0, availWidth: 400, availHeight: 600 });
    click(link);
    assert.equal(opened[0].args[2], 'popup,width=400,height=600,left=0,top=0');
  });

  it('cuts the opener before the conversation loads, and sends no referrer', async () => {
    const [link] = await links();
    const opened = fakeBrowser();
    click(link);
    assert.deepEqual(opened[0].loads, [
      { href: SESSION_LINKS[0], rel: 'noreferrer', target: '', openerCut: true },
    ]);
  });

  it('opens a window on each click: a second one, another session, a closed window', async () => {
    const [first, second] = await links();
    const opened = fakeBrowser();
    click(first);
    click(first);
    click(second);
    opened[2].popup.closed = true;
    click(second);
    assert.deepEqual(
      opened.map(({ loads }) => loads.map(({ href }) => href)),
      [[SESSION_LINKS[0]], [SESSION_LINKS[0]], [SESSION_LINKS[1]], [SESSION_LINKS[1]]],
    );
  });

  for (const key of ['ctrlKey', 'metaKey', 'shiftKey', 'altKey']) {
    it(`leaves a click with ${key} to the browser`, async () => {
      const [link] = await links();
      const opened = fakeBrowser();
      assert.equal(click(link, { [key]: true }), true);
      assert.equal(opened.length, 0);
    });
  }

  it('leaves the middle button to the browser', async () => {
    const [link] = await links();
    const opened = fakeBrowser();
    assert.equal(click(link, { button: 1 }, 'auxclick'), true);
    assert.equal(opened.length, 0);
  });

  it('lets the link open its new tab when the window is blocked', async () => {
    const [link] = await links();
    const opened = fakeBrowser({ blocked: true });
    assert.equal(click(link), true);
    assert.equal(opened.length, 1);
  });
}
