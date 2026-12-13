import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ProjectTabs } from '../components/ProjectTabs';
import { StatusBadge } from '../components/StatusBadge';
import { Alert, Card, PageHeader, SelectField, Spinner } from '../components/ui';
import { describeError } from '../lib/api';
import { useAnalytics } from '../lib/feedbackQueries';
import { formatDateTime } from '../lib/format';
import { useProject } from '../lib/queries';
import {
  STATUS_LABELS,
  TYPE_LABELS,
  type Analytics,
  type FeedbackStatus,
  type FeedbackType,
  type Project,
} from '../lib/types';

export function AnalyticsPage() {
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
  return <AnalyticsBody project={project.data.project} />;
}

function AnalyticsBody({ project }: { project: Project }) {
  const [days, setDays] = useState(30);
  const query = useAnalytics(project.id, days);

  return (
    <>
      <PageHeader title={project.name} subtitle="Analytics">
        <div className="w-44">
          <SelectField
            label="Chart range"
            value={String(days)}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </SelectField>
        </div>
      </PageHeader>
      <ProjectTabs project={project} current="analytics" />

      {query.isPending && <Spinner label="Loading analytics" />}
      {query.error && <Alert>{describeError(query.error)}</Alert>}
      {query.data && <AnalyticsView data={query.data} />}
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="mt-1 text-3xl font-bold tracking-tight">{value}</dd>
    </div>
  );
}

function BarList({
  title,
  entries,
}: {
  title: string;
  entries: { label: string; value: number }[];
}) {
  const max = Math.max(1, ...entries.map((entry) => entry.value));
  return (
    <Card>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      <ul className="space-y-3">
        {entries.map((entry) => (
          <li key={entry.label}>
            <div className="flex justify-between text-sm">
              <span>{entry.label}</span>
              <span className="font-medium">{entry.value}</span>
            </div>
            <div className="mt-1 h-2 rounded bg-slate-100" aria-hidden="true">
              <div
                className="h-2 rounded bg-indigo-500"
                style={{ width: `${(entry.value / max) * 100}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** A bar chart drawn with plain SVG, plus a table version for screen readers and exact numbers. */
function DayChart({ data }: { data: { date: string; count: number }[] }) {
  const width = 600;
  const height = 140;
  const max = Math.max(1, ...data.map((day) => day.count));
  const barWidth = width / Math.max(1, data.length);
  const total = data.reduce((sum, day) => sum + day.count, 0);
  const first = data[0]?.date ?? '';
  const last = data[data.length - 1]?.date ?? '';

  return (
    <Card>
      <h2 className="mb-1 text-lg font-semibold">Feedback received per day</h2>
      <p className="mb-3 text-sm text-slate-600">
        {total} {total === 1 ? 'item' : 'items'} between {first} and {last} (UTC days).
      </p>
      <svg
        viewBox={`0 0 ${width} ${height + 24}`}
        role="img"
        aria-label={`Bar chart of feedback received per day, ${total} in total from ${first} to ${last}.`}
        className="w-full"
      >
        <line x1="0" y1={height} x2={width} y2={height} stroke="#cbd5e1" />
        {data.map((day, index) => {
          const barHeight = (day.count / max) * height;
          return (
            <rect
              key={day.date}
              x={index * barWidth + 1}
              y={height - barHeight}
              width={Math.max(1, barWidth - 2)}
              height={barHeight}
              className="fill-indigo-500"
            >
              <title>
                {day.date}: {day.count}
              </title>
            </rect>
          );
        })}
        <text x="0" y={height + 16} fontSize="11" fill="#475569">
          {first}
        </text>
        <text x={width} y={height + 16} fontSize="11" fill="#475569" textAnchor="end">
          {last}
        </text>
      </svg>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium text-indigo-700">
          View the numbers as a table
        </summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Feedback received per day</caption>
            <thead>
              <tr className="border-b border-slate-200">
                <th scope="col" className="py-1 pr-4">
                  Day
                </th>
                <th scope="col" className="py-1">
                  Received
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((day) => (
                <tr key={day.date} className="border-b border-slate-100">
                  <td className="py-1 pr-4">{day.date}</td>
                  <td className="py-1">{day.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  );
}

function describeActivity(event: Analytics['recentActivity'][number]): string {
  if (event.kind === 'comment') return `${event.actor ?? 'Someone'} commented on`;
  if (event.kind === 'update') return 'Public update posted on';
  return 'New feedback:';
}

function AnalyticsView({ data }: { data: Analytics }) {
  const { totals } = data;
  return (
    <div className="space-y-6">
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Total received (all time)" value={totals.received} />
        <Stat label="Active items" value={totals.active} />
        <Stat label="Archived items" value={totals.archived} />
        <Stat label="Public items" value={totals.public} />
        <Stat label="Votes on active items" value={totals.votes} />
        <Stat label="Received in the last 7 days" value={totals.receivedLast7Days} />
      </dl>

      <DayChart data={data.overTime} />

      <div className="grid gap-6 lg:grid-cols-2">
        <BarList
          title="Active items by status"
          entries={(Object.keys(STATUS_LABELS) as FeedbackStatus[]).map((status) => ({
            label: STATUS_LABELS[status],
            value: data.byStatus[status],
          }))}
        />
        <BarList
          title="Active items by type"
          entries={(Object.keys(TYPE_LABELS) as FeedbackType[]).map((type) => ({
            label: TYPE_LABELS[type],
            value: data.byType[type],
          }))}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Most-voted feature requests</h2>
          {data.topVoted.length === 0 ? (
            <p className="text-sm text-slate-600">No feature request has any votes yet.</p>
          ) : (
            <ol className="space-y-3">
              {data.topVoted.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3">
                  <div>
                    <Link
                      to={`/app/feedback/${item.id}`}
                      className="font-medium text-indigo-700 hover:underline"
                    >
                      {item.title}
                    </Link>
                    <div className="mt-1">
                      <StatusBadge status={item.status} />
                    </div>
                  </div>
                  <span className="text-sm font-semibold">
                    {item.voteCount} {item.voteCount === 1 ? 'vote' : 'votes'}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-semibold">Recent activity</h2>
          {data.recentActivity.length === 0 ? (
            <p className="text-sm text-slate-600">Nothing has happened yet.</p>
          ) : (
            <ul className="space-y-3">
              {data.recentActivity.map((event, index) => (
                <li key={`${event.kind}-${event.at}-${index}`} className="text-sm">
                  {describeActivity(event)}{' '}
                  <Link
                    to={`/app/feedback/${event.feedbackId}`}
                    className="font-medium text-indigo-700 hover:underline"
                  >
                    {event.feedbackTitle}
                  </Link>
                  <span className="block text-xs text-slate-500">{formatDateTime(event.at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
