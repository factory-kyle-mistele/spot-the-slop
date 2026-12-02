import { Router, UiSchema } from '@effect/ui';
import { Html } from '@effect/ui/html';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { LeaderboardPage } from './pages/LeaderboardPage.ts';
import { PlayPage } from './pages/PlayPage.ts';
import { StartGamePage } from './pages/StartGamePage.ts';
import { AppRoute } from './routes.ts';

export const AppMessage = UiSchema.TaggedEnum({
  ChangedRoute: { route: AppRoute },
});

const AppProps = Schema.Struct({ route: AppRoute, joinUrl: Schema.String });

export const appProps = Effect.gen(function* () {
  const route = yield* Router.currentRoute(AppRoute);

  return { route, joinUrl: `${window.location.origin}/` };
});

export const App = Html.component({
  name: 'App',
  props: AppProps,
  model: AppRoute,
  message: AppMessage,
}).make({
  init: ($) => $.props.route,

  update: ($, { route }) => route,

  subscriptions: ({ model }) => [Router.subscription(AppRoute, model, (route) => AppMessage.ChangedRoute({ route }))],

  view: (h, route) =>
    AppRoute.match(route, {
      Play: () => PlayPage(h, {}),
      Leaderboard: () => LeaderboardPage(h, { props: { joinUrl: h.props.joinUrl } }),
      StartGame: () => StartGamePage(h, {}),
      NotFound: () =>
        h.main
          .class('screen')
          .children(
            h.h1.class('title').children('Not found'),
            h.a.attr('href', AppRoute.Play.href()).class('link').children('Play Spot the Slop'),
          ),
    }),
});
