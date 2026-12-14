import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createContext, runInContext } from 'node:vm';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

export function loadEngine(root = ROOT) {
  const context = createContext();
  for (const source of ['personal/web/engine.js', 'personal/learning/features.js']) {
    const filename = join(root, source);
    runInContext(readFileSync(filename, 'utf8'), context, { filename });
  }

  return {
    plan: context.plan,
    apply: context.apply,
    validate: context.validate,
    teacherAnalytics: context.teacherAnalytics,
    teacherAdaptive: context.teacherAdaptive,
    teacherAssignments: context.teacherAssignments,
    teacherCalendarWeek: context.teacherCalendarWeek,
  };
}
