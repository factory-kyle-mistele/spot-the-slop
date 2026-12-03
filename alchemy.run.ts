import * as Cloudflare from '@alchemy.run/cloudflare';
import * as Alchemy from 'alchemy';
import * as Effect from 'effect/Effect';

import Api from './src/worker.ts';

export default Alchemy.Stack(
  'SpotTheSlop',
  {
    providers: Cloudflare.providers(),
    state: Alchemy.localState(),
  },
  Effect.gen(function* () {
    const api = yield* Api;

    const site = yield* Cloudflare.Website.Vite('Website', {
      name: 'spot-the-slop',
      rootDir: './web',
      // /leaderboard and /startgame are client-side routes.
      assets: { notFoundHandling: 'single-page-application' },
      env: { VITE_API_URL: api.url.as<string>() },
    });

    return { api: api.url, site: site.url };
  }),
);
