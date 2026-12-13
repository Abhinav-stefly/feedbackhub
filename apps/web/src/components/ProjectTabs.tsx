import { Link } from 'react-router-dom';
import type { Project } from '../lib/types';

type Tab = 'inbox' | 'analytics' | 'install' | 'settings';

/** The tab bar shown on every project page. */
export function ProjectTabs({ project, current }: { project: Project; current: Tab }) {
  const tabs: { id: Tab; label: string; to: string }[] = [
    { id: 'inbox', label: 'Inbox', to: `/app/projects/${project.id}/feedback` },
    { id: 'analytics', label: 'Analytics', to: `/app/projects/${project.id}/analytics` },
    { id: 'install', label: 'Install widget', to: `/app/projects/${project.id}/install` },
    { id: 'settings', label: 'Settings', to: `/app/projects/${project.id}/settings` },
  ];
  return (
    <nav aria-label="Project" className="mb-6 flex flex-wrap gap-1 border-b border-slate-200">
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          to={tab.to}
          aria-current={tab.id === current ? 'page' : undefined}
          className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${
            tab.id === current
              ? 'border-indigo-600 text-indigo-700'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          {tab.label}
        </Link>
      ))}
      {project.roadmapPublic && !project.archivedAt && (
        <a
          href={`/roadmap/${project.publicKey}`}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto px-3 py-2 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          Public roadmap &#8599; <span className="sr-only">(opens in a new tab)</span>
        </a>
      )}
    </nav>
  );
}
