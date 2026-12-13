import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { StatusBadge, TypeBadge } from '../components/StatusBadge';
import { TextareaField } from '../components/TextareaField';
import { useToast } from '../components/Toast';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  SelectField,
  Spinner,
} from '../components/ui';
import { api, describeError, fieldErrors } from '../lib/api';
import { useComments, useFeedback, useUpdates } from '../lib/feedbackQueries';
import { formatDateTime } from '../lib/format';
import {
  STATUS_LABELS,
  TYPE_LABELS,
  isAdmin,
  type FeedbackComment,
  type FeedbackDetail,
  type FeedbackStatus,
  type FeedbackType,
  type Role,
  type UpdateNote,
} from '../lib/types';

export function FeedbackDetailPage() {
  const { feedbackId = '' } = useParams();
  const query = useFeedback(feedbackId);
  if (query.isPending) return <Spinner label="Loading feedback" />;
  if (query.error || !query.data) {
    return (
      <Alert>
        {describeError(query.error)}{' '}
        <Link to="/app" className="underline">
          Back to your workspaces
        </Link>
      </Alert>
    );
  }
  return (
    <DetailBody
      key={query.data.feedback.id}
      feedback={query.data.feedback}
      role={query.data.role}
    />
  );
}

function DetailBody({ feedback, role }: { feedback: FeedbackDetail; role: Role }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const admin = isAdmin(role);
  const archived = feedback.archivedAt !== null;
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(feedback.title);
  const [description, setDescription] = useState(feedback.description);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['feedback', feedback.id] });
    void queryClient.invalidateQueries({ queryKey: ['inbox'] });
    void queryClient.invalidateQueries({ queryKey: ['analytics'] });
  };

  const patch = useMutation({
    mutationFn: (changes: Record<string, unknown>) =>
      api.patch(`/api/feedback/${feedback.id}`, changes),
    onSuccess: (_data, changes) => {
      toast.success('Saved');
      if ('title' in changes) setEditing(false);
      refresh();
    },
  });
  const archiveItem = useMutation({
    mutationFn: (value: boolean) =>
      api.post(`/api/feedback/${feedback.id}/${value ? 'archive' : 'unarchive'}`),
    onSuccess: (_data, value) => {
      setConfirmArchive(false);
      toast.success(value ? 'Item archived' : 'Item restored');
      refresh();
    },
  });

  function onSaveText(event: FormEvent) {
    event.preventDefault();
    patch.mutate({ title, description });
  }

  const textErrors = fieldErrors(patch.error);
  const locked = !admin || archived;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-4 text-sm">
        <Link
          to={`/app/projects/${feedback.projectId}/feedback`}
          className="text-slate-700 underline"
        >
          &larr; Back to the inbox
        </Link>
      </nav>

      {archived && (
        <div className="mb-4">
          <Alert tone="info">
            This item is archived. It is hidden from lists and from customers. Restore it to change
            it.
          </Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Card>
            {editing ? (
              <form onSubmit={onSaveText} className="space-y-4" noValidate>
                <Field
                  label="Title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  error={textErrors.title}
                  maxLength={120}
                />
                <TextareaField
                  label="Description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  error={textErrors.description}
                  maxLength={2000}
                  rows={6}
                />
                {patch.error && !textErrors.title && !textErrors.description && (
                  <Alert>{describeError(patch.error)}</Alert>
                )}
                <div className="flex gap-3">
                  <Button type="submit" loading={patch.isPending}>
                    Save changes
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setEditing(false);
                      setTitle(feedback.title);
                      setDescription(feedback.description);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            ) : (
              <>
                <h1 className="text-2xl font-bold tracking-tight">{feedback.title}</h1>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <StatusBadge status={feedback.status} />
                  <TypeBadge type={feedback.type} />
                  {feedback.isPublic ? <Badge tone="green">Public</Badge> : <Badge>Private</Badge>}
                  {archived && <Badge tone="amber">Archived</Badge>}
                </div>
                <p className="mt-4 whitespace-pre-wrap text-slate-800">{feedback.description}</p>
                <p className="mt-4 text-xs text-slate-500">
                  Received {formatDateTime(feedback.createdAt)} &middot; {feedback.voteCount}{' '}
                  {feedback.voteCount === 1 ? 'vote' : 'votes'}
                </p>
                {!locked && (
                  <div className="mt-4">
                    <Button variant="secondary" onClick={() => setEditing(true)}>
                      Edit title and description
                    </Button>
                  </div>
                )}
              </>
            )}
          </Card>

          <CommentsSection feedbackId={feedback.id} role={role} readOnly={archived} />
          <UpdatesSection feedbackId={feedback.id} role={role} readOnly={archived} />
        </div>

        <aside aria-label="Triage" className="space-y-4">
          <Card>
            <h2 className="mb-3 text-lg font-semibold">Triage</h2>
            {patch.error && !editing && (
              <div className="mb-3">
                <Alert>{describeError(patch.error)}</Alert>
              </div>
            )}
            <div className="space-y-4">
              <SelectField
                label="Status"
                value={feedback.status}
                disabled={locked || patch.isPending}
                onChange={(e) => patch.mutate({ status: e.target.value as FeedbackStatus })}
              >
                {(Object.keys(STATUS_LABELS) as FeedbackStatus[]).map((status) => (
                  <option key={status} value={status}>
                    {STATUS_LABELS[status]}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label="Type"
                value={feedback.type}
                disabled={locked || patch.isPending}
                onChange={(e) => patch.mutate({ type: e.target.value as FeedbackType })}
              >
                {(Object.keys(TYPE_LABELS) as FeedbackType[]).map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABELS[type]}
                  </option>
                ))}
              </SelectField>
              <div>
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    className="h-5 w-5"
                    checked={feedback.isPublic}
                    disabled={locked || patch.isPending}
                    onChange={(e) => patch.mutate({ isPublic: e.target.checked })}
                  />
                  <span className="font-medium">Visible to customers</span>
                </label>
                <p className="mt-1 text-xs text-slate-600">
                  Public items appear in the widget&apos;s ideas list and, when planned, in progress
                  or completed, on the public roadmap (if the roadmap is switched on).
                </p>
              </div>
              {!admin && (
                <p className="text-sm text-slate-600">
                  You can read and comment. Admins can change status and visibility.
                </p>
              )}
            </div>
          </Card>

          {admin && (
            <Card>
              <h2 className="mb-1 text-lg font-semibold">{archived ? 'Restore' : 'Archive'}</h2>
              <p className="mb-3 text-sm text-slate-600">
                {archived
                  ? 'Bring this item back into lists.'
                  : 'Hide this item. Votes and comments are kept, and you can restore it later.'}
              </p>
              {archiveItem.error && (
                <div className="mb-3">
                  <Alert>{describeError(archiveItem.error)}</Alert>
                </div>
              )}
              {archived ? (
                <Button
                  variant="secondary"
                  loading={archiveItem.isPending}
                  onClick={() => archiveItem.mutate(false)}
                >
                  Restore item
                </Button>
              ) : (
                <Button variant="danger" onClick={() => setConfirmArchive(true)}>
                  Archive item
                </Button>
              )}
            </Card>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={confirmArchive}
        title="Archive this item?"
        confirmLabel="Archive"
        loading={archiveItem.isPending}
        onCancel={() => setConfirmArchive(false)}
        onConfirm={() => archiveItem.mutate(true)}
      >
        It disappears from the inbox and from the customer-facing board and roadmap. Nothing is
        deleted.
      </ConfirmDialog>
    </>
  );
}

function CommentsSection({
  feedbackId,
  role,
  readOnly,
}: {
  feedbackId: string;
  role: Role;
  readOnly: boolean;
}) {
  const comments = useComments(feedbackId);
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [body, setBody] = useState('');
  const [toDelete, setToDelete] = useState<FeedbackComment | null>(null);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['comments', feedbackId] });
    void queryClient.invalidateQueries({ queryKey: ['feedback', feedbackId] });
    void queryClient.invalidateQueries({ queryKey: ['inbox'] });
  };

  const add = useMutation({
    mutationFn: (text: string) => api.post(`/api/feedback/${feedbackId}/comments`, { body: text }),
    onSuccess: () => {
      setBody('');
      toast.success('Comment added');
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (comment: FeedbackComment) => api.delete(`/api/comments/${comment.id}`),
    onSuccess: () => {
      setToDelete(null);
      toast.success('Comment deleted');
      refresh();
    },
  });

  // You may delete your own comments; admins and owners may delete anyone's.
  const canDelete = (comment: FeedbackComment) => comment.author.id === user?.id || isAdmin(role);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    add.mutate(body);
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold">Internal comments</h2>
      <p className="mb-4 text-sm text-slate-600">Only your team sees these. Customers never do.</p>

      {comments.isPending && <Spinner label="Loading comments" />}
      {comments.error && <Alert>{describeError(comments.error)}</Alert>}
      {comments.data && comments.data.length === 0 && <EmptyState title="No comments yet" />}
      {comments.data && comments.data.length > 0 && (
        <ul className="space-y-3">
          {comments.data.map((comment) => (
            <li key={comment.id} className="rounded-lg bg-slate-50 p-3">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium">
                  {comment.author.name}{' '}
                  <span className="font-normal text-slate-500">
                    &middot; {formatDateTime(comment.createdAt)}
                  </span>
                </p>
                {canDelete(comment) && !readOnly && (
                  <Button
                    variant="secondary"
                    onClick={() => setToDelete(comment)}
                    aria-label={`Delete comment by ${comment.author.name}`}
                  >
                    Delete
                  </Button>
                )}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{comment.body}</p>
            </li>
          ))}
        </ul>
      )}

      {!readOnly && (
        <form onSubmit={onSubmit} className="mt-4 space-y-3" noValidate>
          <TextareaField
            label="Add a comment"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            error={fieldErrors(add.error).body}
            maxLength={2000}
            rows={3}
          />
          {add.error && !fieldErrors(add.error).body && <Alert>{describeError(add.error)}</Alert>}
          <Button type="submit" loading={add.isPending} disabled={body.trim() === ''}>
            Add comment
          </Button>
        </form>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Delete this comment?"
        confirmLabel="Delete"
        loading={remove.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
      >
        This cannot be undone.
        {remove.error && (
          <p className="mt-2 font-medium text-red-700">{describeError(remove.error)}</p>
        )}
      </ConfirmDialog>
    </Card>
  );
}

function UpdatesSection({
  feedbackId,
  role,
  readOnly,
}: {
  feedbackId: string;
  role: Role;
  readOnly: boolean;
}) {
  const updates = useUpdates(feedbackId);
  const queryClient = useQueryClient();
  const toast = useToast();
  const admin = isAdmin(role);
  const [body, setBody] = useState('');
  const [toDelete, setToDelete] = useState<UpdateNote | null>(null);

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['updates', feedbackId] });

  const add = useMutation({
    mutationFn: (text: string) => api.post(`/api/feedback/${feedbackId}/updates`, { body: text }),
    onSuccess: () => {
      setBody('');
      toast.success('Public update posted');
      refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (note: UpdateNote) => api.delete(`/api/updates/${note.id}`),
    onSuccess: () => {
      setToDelete(null);
      toast.success('Update deleted');
      refresh();
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    add.mutate(body);
  }

  return (
    <Card>
      <h2 className="text-lg font-semibold">Public updates</h2>
      <p className="mb-3 text-sm text-slate-600">
        Short notes for customers, like &quot;Shipping next week&quot;.
      </p>
      {updates.data && (
        <div className="mb-4">
          <Alert tone={updates.data.visibleToPublic ? 'success' : 'info'}>
            {updates.data.visibleToPublic
              ? 'Customers can see these notes right now.'
              : 'Customers cannot see these notes yet. Make this item visible to customers (and keep it unarchived) first.'}
          </Alert>
        </div>
      )}

      {updates.isPending && <Spinner label="Loading updates" />}
      {updates.error && <Alert>{describeError(updates.error)}</Alert>}
      {updates.data && updates.data.updates.length === 0 && (
        <EmptyState title="No public updates yet" />
      )}
      {updates.data && updates.data.updates.length > 0 && (
        <ul className="space-y-3">
          {updates.data.updates.map((note) => (
            <li key={note.id} className="rounded-lg bg-indigo-50 p-3">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs text-slate-600">{formatDateTime(note.createdAt)}</p>
                {admin && !readOnly && (
                  <Button
                    variant="secondary"
                    onClick={() => setToDelete(note)}
                    aria-label="Delete this public update"
                  >
                    Delete
                  </Button>
                )}
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-900">{note.body}</p>
            </li>
          ))}
        </ul>
      )}

      {admin && !readOnly && (
        <form onSubmit={onSubmit} className="mt-4 space-y-3" noValidate>
          <Field
            label="New public update"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            error={fieldErrors(add.error).body}
            maxLength={500}
          />
          {add.error && !fieldErrors(add.error).body && <Alert>{describeError(add.error)}</Alert>}
          <Button type="submit" loading={add.isPending} disabled={body.trim() === ''}>
            Post update
          </Button>
        </form>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Delete this public update?"
        confirmLabel="Delete"
        loading={remove.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={() => toDelete && remove.mutate(toDelete)}
      >
        Customers will stop seeing it immediately.
        {remove.error && (
          <p className="mt-2 font-medium text-red-700">{describeError(remove.error)}</p>
        )}
      </ConfirmDialog>
    </Card>
  );
}
