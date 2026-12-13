import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMemo, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { StatusBadge, TypeBadge } from '../components/StatusBadge';
import { Alert, Badge, Button, Card, Spinner } from '../components/ui';
import { ApiError, describeError } from '../lib/api';
import { usePublicItem, useRoadmap } from '../lib/feedbackQueries';
import { formatDate } from '../lib/format';
import { publicApi } from '../lib/publicApi';
import { STATUS_LABELS } from '../lib/types';
import { getVoterId } from '../lib/voter';

/** The frame for pages customers see: no login, no team navigation. */
function PublicShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-baseline justify-between gap-4 px-4 py-4">
          <h1 className="text-xl font-bold">{title}</h1>
          <span className="text-sm text-slate-500">Product roadmap</span>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-sm text-slate-500">
        Powered by FeedbackHub
      </footer>
    </div>
  );
}

function unavailableMessage(error: unknown): string {
  return error instanceof ApiError && error.status === 404
    ? "This roadmap isn't available. It may be switched off, or the link may be wrong."
    : describeError(error);
}

export function PublicRoadmapPage() {
  const { publicKey = '' } = useParams();
  const query = useRoadmap(publicKey);

  if (query.isPending) {
    return (
      <PublicShell title="Roadmap">
        <Spinner label="Loading the roadmap" />
      </PublicShell>
    );
  }
  if (query.error || !query.data) {
    return (
      <PublicShell title="Roadmap">
        <Alert>{unavailableMessage(query.error)}</Alert>
      </PublicShell>
    );
  }

  const { project, columns } = query.data;
  return (
    <PublicShell title={project.name}>
      <div className="grid gap-6 md:grid-cols-3">
        {columns.map((column) => (
          <section key={column.status} aria-labelledby={`col-${column.status}`}>
            <h2
              id={`col-${column.status}`}
              className="mb-3 flex items-center gap-2 text-lg font-semibold"
            >
              {STATUS_LABELS[column.status]} <Badge>{column.total}</Badge>
            </h2>
            {column.items.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
                Nothing here yet.
              </p>
            ) : (
              <ul className="space-y-3">
                {column.items.map((item) => (
                  <li key={item.id}>
                    <Link
                      to={`/roadmap/${publicKey}/items/${item.id}`}
                      className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm hover:border-indigo-400"
                    >
                      <p className="font-medium">{item.title}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <TypeBadge type={item.type} />
                        <span className="text-xs text-slate-600">
                          {item.voteCount} {item.voteCount === 1 ? 'vote' : 'votes'}
                        </span>
                      </div>
                      {item.updates[0] && (
                        <p className="mt-2 line-clamp-2 text-sm text-slate-700">
                          <span className="font-medium">Latest update:</span> {item.updates[0].body}
                        </p>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {column.hasMore && (
              <p className="mt-2 text-sm text-slate-600">
                and {column.total - column.items.length} more
              </p>
            )}
          </section>
        ))}
      </div>
    </PublicShell>
  );
}

export function PublicItemPage() {
  const { publicKey = '', itemId = '' } = useParams();
  const voterId = useMemo(() => getVoterId(), []);
  const query = usePublicItem(publicKey, itemId, voterId);
  const queryClient = useQueryClient();

  const vote = useMutation({
    mutationFn: (value: boolean) =>
      publicApi.send(
        value ? 'PUT' : 'DELETE',
        `/api/public/projects/${publicKey}/feedback/${itemId}/vote`,
        voterId,
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['public-item', publicKey, itemId] }),
  });

  const back = (
    <p className="mb-4 text-sm">
      <Link to={`/roadmap/${publicKey}`} className="text-slate-700 underline">
        &larr; Back to the roadmap
      </Link>
    </p>
  );

  if (query.isPending) {
    return (
      <PublicShell title="Roadmap">
        {back}
        <Spinner label="Loading" />
      </PublicShell>
    );
  }
  if (query.error || !query.data) {
    return (
      <PublicShell title="Roadmap">
        {back}
        <Alert>{unavailableMessage(query.error)}</Alert>
      </PublicShell>
    );
  }

  const item = query.data;
  return (
    <PublicShell title="Roadmap">
      {back}
      <article className="max-w-3xl space-y-6">
        <Card>
          <h2 className="text-2xl font-bold tracking-tight">{item.title}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StatusBadge status={item.status} />
            <TypeBadge type={item.type} />
            <span className="text-xs text-slate-500">Requested {formatDate(item.createdAt)}</span>
          </div>
          <p className="mt-4 whitespace-pre-wrap text-slate-800">{item.description}</p>
          <div className="mt-5 flex items-center gap-4">
            <Button
              variant={item.hasVoted ? 'primary' : 'secondary'}
              aria-pressed={item.hasVoted}
              loading={vote.isPending}
              onClick={() => vote.mutate(!item.hasVoted)}
            >
              {item.hasVoted ? 'You voted' : 'Vote for this'}
            </Button>
            <span className="text-sm text-slate-700">
              {item.voteCount} {item.voteCount === 1 ? 'vote' : 'votes'}
            </span>
          </div>
          {vote.error && (
            <div className="mt-3">
              <Alert>{describeError(vote.error)}</Alert>
            </div>
          )}
        </Card>

        <Card>
          <h3 className="mb-3 text-lg font-semibold">Updates</h3>
          {item.updates.length === 0 ? (
            <p className="text-sm text-slate-600">No updates yet.</p>
          ) : (
            <ul className="space-y-3">
              {item.updates.map((note) => (
                <li key={note.id} className="rounded-lg bg-indigo-50 p-3">
                  <p className="text-xs text-slate-600">{formatDate(note.createdAt)}</p>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-slate-900">{note.body}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </article>
    </PublicShell>
  );
}
