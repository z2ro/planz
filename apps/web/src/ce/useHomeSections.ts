'use client';

import { WorkflowIcon } from '@animateicons/react/lucide/workflow-icon';
import { SquareTerminal } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { stillMenuIcon } from '@/lib/menuIcon';
import type { HomeMenu, HomeSection, HomeSections } from '@/utils/homeSections';
import SettingsWorkflowsPreview from '@/features/settings/components/workflows/SettingsWorkflowsPreview';

// The menu is on every page, the conversations only on this one.
const SessionsPage = dynamic(() => import('@/features/sessions/SessionsPage'));

// A self-hosted instance lists the core's menu, with the sessions of the workspace's fronts on the
// rail after the inbox, and a preview of what Pro lists there: the agent workflows of its projects
// after the schedules. The hosted build can return it with spaces, groups and places of its own.
export default function useHomeSections(core: HomeMenu): HomeSections {
  const tNav = useTranslations('nav');
  const t = useTranslations('sections.settings');
  const withSessions = insertAfter(core.sections, 'inbox', {
    slug: 'sessions',
    label: tNav('sessions'),
    icon: stillMenuIcon(SquareTerminal),
    Component: SessionsPage,
  });
  const sections = insertAfter(withSessions, 'schedules', {
    slug: 'workflows',
    label: t('workflows.label'),
    icon: WorkflowIcon,
    group: 'ai-team',
    Component: SettingsWorkflowsPreview,
  });
  return { ...core, sections, pending: false };
}

function insertAfter(sections: HomeSection[], slug: string, section: HomeSection) {
  const at = sections.findIndex((one) => one.slug === slug) + 1;
  return [...sections.slice(0, at), section, ...sections.slice(at)];
}
