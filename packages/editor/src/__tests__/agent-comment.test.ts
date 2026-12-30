import { describe, it, expect } from 'bun:test';
import { readFirstLine, summarySentence } from '../agent-comment';

const sentence = (body: string) => summarySentence(body, 300);

describe('readFirstLine', () => {
  it('tells a summary whatever the order of its mention and marks', () => {
    for (const line of [
      '@zero **Resumo de 30/12**',
      'Resumo de 30/12 @zero',
      '**@zero** Resumo diário',
      '<!-- x --> ## Daily summary',
      'Resumo de 2026-12-30: pronto?',
      'Resumo de 30/12/2026',
      'Resumo de 30 de dezembro',
      'Resumo de 1º de março',
      'Summary of Dec 30',
      'Summary of **December 30**, 2026',
    ])
      expect(readFirstLine(`${line}\n\nText?`)).toEqual({ summary: true, question: null });
  });

  it('takes a first line without a date for a question', () => {
    for (const line of [
      'Resumo de custos: qual plano?',
      'Resumo de 3 planos: qual?',
      'Resumo de 2-3 planos: qual?',
      'Resumo de 3 de maiores custos: qual?',
      'Summary of costs: which plan?',
      'Summary of version 2.0: ship it?',
      'Summary of Decisions 30: which?',
    ])
      for (const ending of ['', '\n\nAprovado = publicar'])
        expect(readFirstLine(`@zero ${line}${ending}`)).toEqual({ summary: false, question: line });
  });

  it('takes a question about a summary for a question', () => {
    expect(readFirstLine('@zero Posso mudar o resumo de 30/12?')).toEqual({
      summary: false,
      question: 'Posso mudar o resumo de 30/12?',
    });
  });
});

describe('summarySentence', () => {
  it('takes the first paragraph alone, as plain text', () => {
    for (const [text, expected] of [
      ['O mapa está\npronto.\n\nSecret', 'O mapa está pronto.'],
      ['O mapa está pronto:\n- Secret', 'O mapa está pronto:'],
      ['O mapa está pronto.\n<!-- Secret', 'O mapa está pronto.'],
      ['O mapa <!-- Secret -->está pronto.', 'O mapa está pronto.'],
      ['**O _mapa_** ~~não~~ está _pronto_.', 'O mapa não está pronto.'],
      [
        'Use `a_b_c` e `*x*`, snake_case_name, 2 * 3 * 4',
        'Use a_b_c e *x*, snake_case_name, 2 * 3 * 4',
      ],
      ['Veja [o **plano**](https://x.test/a_b?c=1) https://x.test/d', 'Veja o plano'],
      ['<b>HTML</b> & mais', '<b>HTML</b> & mais'],
      ['Falta `a?b`? Falta. Qual?', 'Falta a?b? Falta. Qual?'],
      ['---\n\nO mapa está pronto.', 'O mapa está pronto.'],
    ]) {
      expect(sentence(`Resumo de 30/12 @zero\n\n${text}`)).toBe(expected!);
      expect(sentence(`@zero **Resumo de 30/12**\n${text}`)).toBe(expected!);
    }
  });

  it('gives none when another block comes first', () => {
    for (const block of [
      '## Feito',
      'Feito\n---',
      '- item',
      '1. item',
      '| a | b |\n|---|---|',
      'a | b\n--- | ---',
      '> quote',
      '```\ncode\n```',
      '    code',
    ])
      expect(sentence(`Resumo de 30/12: fim @zero\n\n${block}\n\nText.`)).toBe('');
  });

  it('takes the text after the date only when nothing follows the first line', () => {
    for (const [line, expected] of [
      ['Resumo de 30/12: o mapa está pronto', 'o mapa está pronto'],
      ['@zero **Resumo de 30/12** — o mapa está _pronto_', 'o mapa está pronto'],
      ['Resumo diário de 2026-12-30 @zero: o mapa está pronto', 'o mapa está pronto'],
      ['Daily summary for 12/30/2026. Done?', 'Done?'],
      ['Resumo de 30/12 @zero', ''],
      ['Resumo diário', ''],
    ]) {
      expect(sentence(`${line}\n`)).toBe(expected!);
      expect(sentence(`${line}\n@zero\n\nO dia.`)).toBe('O dia.');
    }
  });

  it('ends a long text with the last sentence that fits, when one ends after 80', () => {
    const summary = (text: string) => sentence(`Resumo de 30/12\n\n${text}`);
    const first = `${'a'.repeat(99)}.`;
    const second = `${'😀'.repeat(198)}?`;
    expect(summary(`${first} ${second} More.`)).toBe(`${first} ${second}`);
    expect(summary(`${first} a${second} More.`)).toBe(first);
    expect(summary(`${'a'.repeat(80)}. ${'b'.repeat(300)}`)).toBe(`${'a'.repeat(80)}.`);
    const short = `${'a'.repeat(79)}. ${'b'.repeat(300)}`;
    expect(summary(short)).toBe(short);
    const exact = `${'a'.repeat(100)}. ${'b'.repeat(198)}`;
    expect(summary(exact)).toBe(exact);
  });

  it('reads a very long text of unclosed marks in linear time', () => {
    const start = performance.now();
    for (const mark of ['*a ', '_a ', '__a ', '`', '[', '~', '-', '*', '@a ', '|'])
      sentence(`Resumo de 30/12\n\nx ${mark.repeat(100_000)}`);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
