import { Component, Subscription, UiSchema } from '@effect/ui';
import { Html } from '@effect/ui/html';
import * as Arr from 'effect/Array';
import * as Effect from 'effect/Effect';
import { pipe } from 'effect/Function';
import * as Schema from 'effect/Schema';
import * as Stream from 'effect/Stream';
import * as Str from 'effect/String';

import { BoardView, type Standing } from '../../../src/domain/Protocol.ts';
import { QrCode } from '../components/QrCode.ts';
import { percentOf } from '../components/Score.ts';
import { BoardFeed } from '../services/BoardFeed.ts';

const shownRows = 10;

export const LeaderboardMessage = UiSchema.TaggedEnum({
  ReceivedBoard: { board: BoardView },
});

const boardUpdates = Stream.unwrap(
  Effect.gen(function* () {
    const feed = yield* BoardFeed;

    return feed.boards;
  }),
).pipe(Stream.map((board) => LeaderboardMessage.ReceivedBoard({ board })));

// A view-transition-name must be a CSS identifier, and player ids come from browsers.
const transitionName = (id: string) => `player-${Str.replace(/[^a-zA-Z0-9_-]/g, '_')(id)}`;

const displayUrl = (url: string) => pipe(url, Str.replace(/^https?:\/\//, ''), Str.replace(/\/$/, ''));

const Row = <M>(h: Html.H<M>, standing: Standing, rank: number) =>
  h.li
    .key(standing.id)
    .class('row')
    .style({ viewTransitionName: transitionName(standing.id) })
    .children(
      h.span.class('rank').children(String(rank)),
      h.span.class('name').children(standing.name),
      h.span
        .class('bar')
        .children(
          h.span
            .class('bar-fill')
            .style({ width: `${standing.total === 0 ? 0 : (standing.answered / standing.total) * 100}%` }),
        ),
      h.span.class('points').children(`${percentOf(standing.score, standing.total)}%`),
    );

export const LeaderboardPageNoDeps = Html.component({
  name: 'LeaderboardPage',
  props: Schema.Struct({ joinUrl: Schema.String }),
  model: Schema.Struct({ board: Schema.NullOr(BoardView) }),
  message: LeaderboardMessage,
  restore: false,
}).make({
  init: () => ({ board: null }),

  update: {
    // Rows carry view-transition names, so the browser slides each one to its new rank.
    ReceivedBoard: ($, { board }) => $.evolve({ board }).viewTransition(['rank']),
  },

  subscriptions: () => [Subscription.make('board', boardUpdates)],

  view: (h, model) => {
    const standings = model.board?.standings ?? [];

    // Until the socket brings the first board, the page knows nothing, so it says so instead of "0 players".
    const ranking = () => {
      if (model.board === null) {
        return h.p.class('waiting').children('Connecting…');
      }

      if (standings.length === 0) {
        return h.p.class('waiting').children('Waiting for players…');
      }

      return h.ol
        .class('rows')
        .children(Arr.map(Arr.take(standings, shownRows), (standing, index) => Row(h, standing, index + 1)));
    };

    return h.main
      .class('leaderboard')
      .children(
        h.section
          .class('join-panel')
          .children(
            h.h1.class('title').children('Spot the Slop'),
            QrCode(h, h.props.joinUrl),
            h.p.class('join-url').children(displayUrl(h.props.joinUrl)),
            model.board !== null &&
              h.p
                .class('player-count')
                .children(`${standings.length} ${standings.length === 1 ? 'player' : 'players'}`),
          ),
        h.section.class('ranking').children(ranking()),
      );
  },
});

export const LeaderboardPage = LeaderboardPageNoDeps.pipe(Component.provide(BoardFeed.layer));
