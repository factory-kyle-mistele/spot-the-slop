import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';

/** Where a request came from, as Cloudflare reports it on `request.cf`. */
export const Origin = Schema.Struct({ continent: Schema.String, longitude: Schema.FiniteFromString });

export type Origin = typeof Origin.Type;

/** A Worker request that carries its origin. Local dev requests don't. */
export const RequestWithOrigin = Schema.Struct({ cf: Origin });

export type LocationHint = 'wnam' | 'enam' | 'sam' | 'weur' | 'eeur' | 'apac' | 'oc' | 'afr' | 'me';

/** The Durable Object region closest to a request's origin. */
export const locationHint = ({ continent, longitude }: Origin): Option.Option<LocationHint> => {
  switch (continent) {
    case 'NA':
      return Option.some(longitude < -100 ? 'wnam' : 'enam');
    case 'SA':
      return Option.some('sam');
    case 'EU':
      return Option.some(longitude > 20 ? 'eeur' : 'weur');
    case 'AF':
      return Option.some('afr');
    case 'AS':
      return Option.some(longitude < 60 ? 'me' : 'apac');
    case 'OC':
      return Option.some('oc');
    default:
      return Option.none();
  }
};
