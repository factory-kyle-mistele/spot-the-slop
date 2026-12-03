import type { Html } from '@effect/ui/html';

import type { Project } from '../../../src/domain/Protocol.ts';

const projects: Record<Project, { readonly name: string; readonly logo: string }> = {
  alchemy: { name: 'Alchemy', logo: '/logos/alchemy.svg' },
  executor: { name: 'Executor', logo: '/logos/executor.png' },
  opencode: { name: 'opencode', logo: '/logos/opencode.svg' },
  t3code: { name: 'T3 Code', logo: '/logos/t3code.svg' },
  // distilled is part of Alchemy, so it shows as Alchemy.
  distilled: { name: 'Alchemy', logo: '/logos/alchemy.svg' },
  humanlayer: { name: 'HumanLayer', logo: '/logos/humanlayer.svg' },
};

/** The project a snippet comes from: its logo in white, then its name. */
export const ProjectBadge = <M>(h: Html.H<M>, project: Project) =>
  h.span
    .class('project', `project-${project}`)
    .children(
      h.span.class('project-logo').style({ '--logo': `url(${projects[project].logo})` }),
      h.span.class('project-name').children(`from ${projects[project].name}`),
    );
