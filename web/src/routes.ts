import { Route } from '@effect/ui';

export const AppRoute = Route.union({
  Play: Route.make('/'),
  Leaderboard: Route.make('/leaderboard'),
  StartGame: Route.make('/startgame'),
  NotFound: Route.make('/*'),
});

export type AppRoute = typeof AppRoute.Type;
