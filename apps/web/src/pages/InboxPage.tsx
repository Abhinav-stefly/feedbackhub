import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ProjectTabs } from '../components/ProjectTabs';
import { StatusBadge, TypeBadge } from '../components/StatusBadge';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Field,
  PageHeader,
  SelectField,
  Spinner,
} from '../components/ui';
import { describeError } from '../lib/api';
import { useInbox, type InboxFilters } from '../lib/feedbackQueries';
import { formatDate } from '../lib/format';
import { useProject } from '../lib/queries';
import {
  STATUS_LABELS,
  TYPE_LABELS,
  type FeedbackStatus,
  type FeedbackType,
  type Project,
} from '../lib/types';

export function InboxPage() {
  const { projectId = '' } = useParams();
  const project = useProject(projectId);
  if (project.isPending) return <Spinner label="Loading project" />;
  if (project.error || !project.data) {
    return (
      <Alert>
        {describeError(project.error)}{' '}
        <Link to="/app" className="underline">
          Back to your workspaces
        </Link>
      </Alert>
    );
  }
  return <InboxBody project={project.data.project} />;
}

function InboxBody({ project }: { project: Project }) {
  const [params, setParams] = useSearchParams();

  // The filters live in the URL, so a view can be bookmarked, shared, and the Back button works.
  const filters: InboxFilters = {
    status: params.get('status') ?? '',
    type: params.get('type') ?? '',
    visibility: params.get('visibility') ?? '',
    archived: params.get('archived') ?? 'active',
    q: params.get('q') ?? '',
    sort: params.get('sort') ?? 'recent',
    page: Math.max(1, Number(params.get('page')) || 1),
  };
  const inbox = useInbox(project.id, filters);
  const [text, setText] = useState(filters.q);

  function update(changes: Record<string, string>) {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        for (const [key, value] of Object.entries(changes)) {
          if (value === '') next.delete(key);
          else next.set(key, value);
        }
        if (!('page' in changes)) next.delete('page'); // any filter change goes back to page 1
        return next;
      },
      { replace: true },
    );
  }

  // Wait until the person stops typing before searching.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (text !== filters.q) update({ q: text });
    }, 300);
    return () => clearTimeout(timer);
  }, [text]);

  const hasFilters = Boolean(
    filters.status ||
    filters.type ||
    filters.visibility ||
    filters.q ||
    filters.archived !== 'active',
  );
  const total = inbox.data?.total ?? 0;
  const pageSize = inbox.data?.pageSize ?? 20;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <>
      <PageHeader title={project.name} subtitle="Feedback inbox" />
      <ProjectTabs project={project} current="inbox" />

      <form
        onSubmit={(event) => event.preventDefault()}
        className="mb-6 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3"
        aria-label="Filter feedback"
      >
        <Field
          label="Search"
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={100}
        />
        <SelectField
          label="Status"
          value={filters.status}
          onChange={(e) => update({ status: e.target.value })}
        >
          <option value="">All statuses</option>
          {(Object.keys(STATUS_LABELS) as FeedbackStatus[]).map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Type"
          value={filters.type}
          onChange={(e) => update({ type: e.target.value })}
        >
          <option value="">All types</option>
          {(Object.keys(TYPE_LABELS) as FeedbackType[]).map((type) => (
            <option key={type} value={type}>
              {TYPE_LABELS[type]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Visibility"
          value={filters.visibility}
          onChange={(e) => update({ visibility: e.target.value })}
        >
          <option value="">Public and private</option>
          <option value="public">Public only</option>
          <option value="private">Private only</option>
        </SelectField>
        <SelectField
          label="Show"
          value={filters.archived}
          onChange={(e) => update({ archived: e.target.value === 'active' ? '' : e.target.value })}
        >
          <option value="active">Active items</option>
          <option value="archived">Archived items</option>
          <option value="all">Everything</option>
        </SelectField>
        <SelectField
          label="Sort by"
          value={filters.sort}
          onChange={(e) => update({ sort: e.target.value === 'recent' ? '' : e.target.value })}
        >
          <option value="recent">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="updated">Recently updated</option>
          <option value="votes">Most votes</option>
        </SelectField>
      </form>

      {inbox.isPending && <Spinner label="Loading feedback" />}
      {inbox.error && <Alert>{describeError(inbox.error)}</Alert>}

      {inbox.data &&
        inbox.data.items.length === 0 &&
        (hasFilters ? (
          <EmptyState title="No feedback matches these filters">
            <Button
              variant="secondary"
              onClick={() => {
                setText('');
                setParams({}, { replace: true });
              }}
            >
              Clear filters
            </Button>
          </EmptyState>
        ) : (
          <EmptyState title="No feedback yet">
            Install the widget on your website and customers can start sending feedback.{' '}
            <Link
              to={`/app/projects/${project.id}/install`}
              className="font-medium text-indigo-700 underline"
            >
              Installation guide
            </Link>
          </EmptyState>
        ))}

      {inbox.data && inbox.data.items.length > 0 && (
        <>
          <p className="mb-2 text-sm text-slate-600" aria-live="polite">
            {total} {total === 1 ? 'item' : 'items'}
          </p>
          <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {inbox.data.items.map((row) => (
              <li key={row.id}>
                <Link to={`/app/feedback/${row.id}`} className="block px-4 py-3 hover:bg-slate-50">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{row.title}</span>
                    <StatusBadge status={row.status} />
                    <TypeBadge type={row.type} />
                    {row.isPublic ? <Badge tone="green">Public</Badge> : <Badge>Private</Badge>}
                    {row.archivedAt && <Badge tone="amber">Archived</Badge>}
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-600">{row.excerpt}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {row.voteCount} {row.voteCount === 1 ? 'vote' : 'votes'} &middot;{' '}
                    {row.commentCount} {row.commentCount === 1 ? 'comment' : 'comments'} &middot;{' '}
                    {formatDate(row.createdAt)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>

          <nav aria-label="Pagination" className="mt-4 flex items-center justify-between">
            <Button
              variant="secondary"
              disabled={filters.page <= 1}
              onClick={() => update({ page: String(filters.page - 1) })}
            >
              Previous
            </Button>
            <span className="text-sm text-slate-600">
              Page {filters.page} of {pages}
            </span>
            <Button
              variant="secondary"
              disabled={filters.page >= pages}
              onClick={() => update({ page: String(filters.page + 1) })}
            >
              Next
            </Button>
          </nav>
        </>
      )}
    </>
  );
}
