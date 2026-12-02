import type { Html } from '@effect/ui/html';
import * as Arr from 'effect/Array';
import * as Str from 'effect/String';

import type { CodeLines, Token } from '../../../src/domain/Code.ts';

const lineText = (line: ReadonlyArray<Token>) =>
  Arr.join(
    Arr.map(line, (token) => token.content),
    '',
  );

const indentOf = (text: string) => text.length - Str.trimStart(text).length;

/**
 * A highlighted snippet. Colors come from Shiki at build time, so the page needs no highlighter.
 * `--cols` lets CSS shrink the font until the longest line fits; `--indent` keeps wrapped lines under their own line.
 */
export const CodeBlock = <M>(h: Html.H<M>, code: CodeLines) => {
  const texts = Arr.map(code, lineText);
  const columns = Arr.reduce(texts, 1, (widest, text) => Math.max(widest, text.length));

  return h.pre
    .class('code')
    .style({ '--cols': String(columns) })
    .children(
      h.code(
        Arr.map(code, (line, index) =>
          h.span
            .class('line')
            .style({ '--indent': String(indentOf(texts[index] ?? '')) })
            .children(Arr.map(line, (token) => h.span.style({ color: token.color }).children(token.content))),
        ),
      ),
    );
};
