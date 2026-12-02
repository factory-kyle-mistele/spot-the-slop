import { describe, expect, it } from '@effect/vitest';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

import { locationHint, RequestWithOrigin } from '../src/domain/Location.ts';

describe('locationHint', () => {
  it('places a game started in Italy in western Europe', () => {
    expect(locationHint({ continent: 'EU', longitude: 12.5 })).toStrictEqual(Option.some('weur'));
  });

  it('splits North America at the Rockies', () => {
    expect(locationHint({ continent: 'NA', longitude: -122.4 })).toStrictEqual(Option.some('wnam'));
    expect(locationHint({ continent: 'NA', longitude: -74 })).toStrictEqual(Option.some('enam'));
  });

  it('gives no hint for Antarctica', () => {
    expect(locationHint({ continent: 'AN', longitude: 0 })).toStrictEqual(Option.none());
  });

  it('reads the origin from a Cloudflare request and finds none on a plain one', () => {
    const decode = Schema.decodeUnknownOption(RequestWithOrigin);

    expect(decode({ cf: { continent: 'EU', longitude: '9.19' } })).toStrictEqual(
      Option.some({ cf: { continent: 'EU', longitude: 9.19 } }),
    );
    expect(decode(new Request('http://localhost/'))).toStrictEqual(Option.none());
  });
});
