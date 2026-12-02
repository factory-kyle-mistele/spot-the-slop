import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';
import * as Str from 'effect/String';

const Env = Schema.Struct({ VITE_API_URL: Schema.String });

/** Where the game's Worker listens, such as `http://localhost:1337`. Alchemy sets VITE_API_URL in dev and deploys. */
export class ApiUrl extends Context.Service<ApiUrl>()('spot-the-slop/web/src/services/ApiUrl', {
  make: Schema.decodeUnknownEffect(Env)(import.meta.env).pipe(
    Effect.map((env) => Str.replace(/\/$/, '')(env.VITE_API_URL)),
  ),
}) {
  static readonly layer = Layer.effect(this, this.make);
}
