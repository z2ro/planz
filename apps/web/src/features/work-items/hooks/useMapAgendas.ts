import { useEffect, useMemo, useState } from 'react';
import type { ProjectDetail } from '@/lib/api/endpoints/projects';
import { useActiveCronSchedules } from '@/services/agentSchedules.service';
import { viewerCan } from '@/utils/permissions';
import { issueAgendas, projectsOnBoard, type AgendaEntry } from '../utils/issueAgenda';

const QUARTER_MS = 15 * 60_000;

// The agenda of each issue on the map, and the projects whose schedules it reads. An entry leaves
// when its time passes.
export function useMapAgendas(project: ProjectDetail, readOnly: boolean) {
  const scheduleProjects = readOnly
    ? []
    : projectsOnBoard(project)
        .filter((own) => viewerCan(own, 'agent_schedules', 'read'))
        .map((own) => own.project);
  const schedules = useActiveCronSchedules(scheduleProjects.map(({ ref }) => ref));
  const [now, setNow] = useState(() => Date.now());
  const agendas = useMemo(
    () => (readOnly ? new Map<number, AgendaEntry[]>() : issueAgendas(project, schedules, now)),
    [project, schedules, now, readOnly],
  );

  useEffect(() => {
    if (agendas.size === 0) return;
    const soonest = Math.min(...[...agendas.values()].map(([first]) => Date.parse(first.time)));
    // In every time zone a day starts on a quarter of an hour, and an entry of the new day then
    // shows only its hour.
    const quarter = QUARTER_MS - (Date.now() % QUARTER_MS);
    const wait = Math.max(0, Math.min(soonest - Date.now(), quarter));
    const timer = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(timer);
  }, [agendas]);

  return { agendas, scheduleProjects };
}
