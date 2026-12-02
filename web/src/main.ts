import { BrowserHost, BrowserRouter } from '@effect/ui/html';
import * as SecureRandom from 'effect/crypto/SecureRandom';
import * as Effect from 'effect/Effect';
import * as FetchHttpClient from 'effect/http/FetchHttpClient';
import * as Layer from 'effect/Layer';
import * as KeyValueStore from 'effect/persistence/KeyValueStore';
import * as Socket from 'effect/socket/Socket';

import { App, appProps } from './App.ts';
import { AppRoute } from './routes.ts';
import { ApiUrl } from './services/ApiUrl.ts';

const root = document.getElementById('root');

const Main = Effect.gen(function* () {
  if (root === null) {
    return yield* Effect.die('index.html has no #root element');
  }

  return BrowserHost.mount(App, appProps, root);
}).pipe(
  Layer.unwrap,
  Layer.provide([
    BrowserRouter.layer({ routes: AppRoute }),
    ApiUrl.layer,
    FetchHttpClient.layer,
    KeyValueStore.layerStorage(() => localStorage),
    SecureRandom.layerWebCrypto,
    Socket.layerWebSocketConstructorGlobal,
  ]),
);

Layer.launch(Main).pipe(Effect.runFork);
