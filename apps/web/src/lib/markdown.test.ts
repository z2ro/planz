import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { Parser } from 'marked';
import { spyOn } from '../../test/sessionTalk';
import { markdownNodes, markdownSegments, renderMarkdown, sanitizeHtml } from './markdown';

const spec =
  '{"type":"bar","x":"week","series":[{"key":"created"}],"data":[{"week":"W1","created":3}]}';

const kinds = (value: string) => markdownSegments(value).map((s) => s.kind);

describe('markdownSegments', () => {
  it('keeps plain markdown as one segment', () => {
    assert.deepEqual(kinds('# Title\n\ntext'), ['markdown']);
  });

  it('splits a chart fence out of the text around it', () => {
    const segments = markdownSegments(`before\n\n\`\`\`chart\n${spec}\n\`\`\`\n\nafter`);
    assert.deepEqual(
      segments.map((s) => s.kind),
      ['markdown', 'chart', 'markdown'],
    );
    assert.equal(segments[1].kind === 'chart' && segments[1].spec.type, 'bar');
  });

  it('reports an unclosed fence as pending, so a streaming spec is not shown raw', () => {
    assert.deepEqual(kinds('text\n\n```chart\n{"type":"bar"'), ['markdown', 'pending']);
  });

  it('draws a fence a model left a stray token in', () => {
    assert.deepEqual(kinds(`\`\`\`chart\n${spec}</br>\n\`\`\``), ['chart']);
  });

  it('draws a spec the model tagged as json or left untagged', () => {
    assert.deepEqual(kinds(`\`\`\`json\n${spec}\n\`\`\``), ['chart']);
    assert.deepEqual(kinds(`\`\`\`\n${spec}\n\`\`\``), ['chart']);
  });

  it('draws a spec written on the fence line itself', () => {
    assert.deepEqual(kinds(`\`\`\`chart ${spec}\n\`\`\``), ['chart']);
    assert.deepEqual(kinds(`\`\`\`chart ${spec}\`\`\``), ['chart']);
  });

  it('leaves an unclosed untagged fence as markdown, so code being typed still shows', () => {
    assert.deepEqual(kinds('text\n\n```js\nconst a = 1;'), ['markdown']);
  });

  it('leaves a fence whose body is not a spec as markdown', () => {
    assert.deepEqual(kinds('```chart\n{ broken\n```'), ['markdown']);
  });

  it('reads several fences in one answer', () => {
    assert.deepEqual(kinds(`\`\`\`chart\n${spec}\n\`\`\`\ngap\n\`\`\`chart\n${spec}\n\`\`\``), [
      'chart',
      'markdown',
      'chart',
    ]);
  });

  it('keeps every fence as code without agent blocks', () => {
    const text = `\`\`\`chart\n${spec}\n\`\`\`\n\`\`\`issue-import\n{"importId":"draft-1"}\n\`\`\``;
    const segments = markdownSegments(text, { agentBlocks: false });
    assert.deepEqual(
      segments.map((s) => s.kind),
      ['markdown'],
    );
  });
});

describe('sanitizeHtml image style', () => {
  const overlay =
    '<img src="/a.png" style="position:fixed;inset:0;width:100vw;height:100vh;z-index:9999">';

  it('drops an image style that would lay the image over the page', () => {
    assert.equal(sanitizeHtml(overlay), '<img src="/a.png">');
    assert.equal(
      sanitizeHtml(`<p>${overlay}</p>`, { newTabLinks: true }),
      '<p><img src="/a.png"></p>',
    );
  });

  it('keeps the sizing of an image', () => {
    assert.equal(
      sanitizeHtml('<img src="/a.png" style="width: 320px; max-width: 100%">'),
      '<img src="/a.png" style="width: 320px; max-width: 100%">',
    );
  });

  it('applies to a raw <img> in markdown text', () => {
    assert.equal(renderMarkdown(`text\n\n${overlay}`), '<p>text</p>\n<img src="/a.png">');
  });
});

describe('markdownNodes of an untrusted text', () => {
  const html = (value: string) => {
    const nodes = markdownNodes(value, { newTabLinks: true, untrusted: true });
    const box = nodes[0].ownerDocument!.createElement('div');
    box.append(...nodes);
    return box;
  };

  it('shows HTML as the text it is', () => {
    for (const source of [
      '<script>alert(1)</script>',
      'a <img src=x onerror=alert(1)> b',
      '<style>@import url(https://example.test/a.css);</style>',
      '<div style="background:url(https://example.test/a.png)">x</div>',
      '<video poster="https://example.test/a.png" src="https://example.test/a.mp4"></video>',
      '<svg><image href="https://example.test/a.png"/></svg>',
      '<iframe src="javascript:alert(1)"></iframe>',
      '<form action="https://example.test"><button>go</button></form>',
    ]) {
      const box = html(source);
      assert.equal(box.textContent?.trim(), source);
      const tags = [...box.querySelectorAll('*')].map((each) => each.tagName);
      assert.deepEqual(
        tags.filter((tag) => tag !== 'P' && tag !== 'A'),
        [],
        source,
      );
    }
  });

  it('keeps only the tags of markdown when HTML gets past the parser', () => {
    const past =
      '<p>a <b>b</b> <img alt="x"></p><style>@import "https://example.test/a.css";</style>' +
      '<form><button>go</button></form><svg></svg><div>c</div>';
    const parser = spyOn(Parser, 'parse').mockImplementation((() => past) as never);
    try {
      const box = html('any');
      assert.deepEqual(
        [...box.querySelectorAll('*')].map((each) => each.tagName),
        ['P'],
      );
      assert.ok(!box.textContent?.includes('@import'));
    } finally {
      parser.mockRestore();
    }
  });

  it('shows an image as its source, and loads nothing', () => {
    const source = '![a "b"](https://example.test/a.png)';
    const box = html(`see ${source}\n\n![ref]\n\n[ref]: https://example.test/b.png`);
    assert.equal(box.querySelector('img, [src]'), null);
    assert.ok(box.textContent?.includes(`see ${source}`));
    assert.ok(box.textContent?.includes('![ref]'));
    const tagged = '![<b>a</b>](https://example.test/a.png)';
    assert.equal(html(tagged).textContent?.trim(), tagged);
  });

  it('keeps the address of web and mail links only', () => {
    const hrefs = (source: string) =>
      [...html(source).querySelectorAll('a')].map((a) => a.getAttribute('href'));
    for (const address of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'java&#115;cript:alert(1)',
      'data:text/html,x',
      'vbscript:x',
      '/protected-media/issues/1/session-talk',
      '//example.test/x',
      'src/a.ts',
    ])
      assert.deepEqual(hrefs(`[x](${address})`), [null], address);
    assert.deepEqual(hrefs('[x](https://example.test/a) <mailto:a@example.test>'), [
      'https://example.test/a',
      'mailto:a@example.test',
    ]);
    assert.equal(html('[x](https://example.test/a)').querySelector('a')?.target, '_blank');
  });

  it('keeps the rest of markdown', () => {
    const box = html('3. **a**\n4. b\n\n- [x] done\n\n| a |\n|--:|\n| 1 |\n\n```ts\n<b>\n```');
    assert.equal(box.querySelector('ol')?.getAttribute('start'), '3');
    assert.equal(box.querySelector('strong')?.textContent, 'a');
    assert.equal(box.querySelector('input')?.getAttribute('type'), 'checkbox');
    assert.equal(box.querySelector('td')?.getAttribute('align'), 'right');
    assert.equal(box.querySelector('code')?.className, 'language-ts');
    assert.equal(box.querySelector('code')?.textContent, '<b>\n');
  });

  it('does not turn a file marker into a link', () => {
    const marker = '[file: "a.csv" (attachment id: 123e4567-e89b-42d3-a456-426614174000)]';
    const [segment] = markdownSegments(marker, { agentBlocks: false, untrusted: true });
    assert.ok(segment.kind === 'markdown');
    assert.equal(
      segment.nodes
        .map((node) => node.textContent)
        .join('')
        .trim(),
      marker,
    );
  });
});
