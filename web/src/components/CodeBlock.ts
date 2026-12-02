import type { Html } from '@effect/ui/html';
import * as Arr from 'effect/Array';

import type { CodeLines } from '../../../src/domain/Code.ts';

/** A highlighted snippet. Colors come from Shiki at build time, so the page needs no highlighter. */
export const CodeBlock = <M>(h: Html.H<M>, code: CodeLines) =>
  h.pre
    .class('code')
    .children(
      h.code(
        Arr.map(code, (line) =>
          h.span
            .class('line')
            .children(Arr.map(line, (token) => h.span.style({ color: token.color }).children(token.content))),
        ),
      ),
    );
