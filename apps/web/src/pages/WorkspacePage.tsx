import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  PageHeader,
  SelectField,
  Spinner,
} from '../components/ui';
import { api, describeError, fieldErrors } from '../lib/api';
import { useMembers, useProjects, useWorkspace } from '../lib/queries';
import { isAdmin, isOwner, type Member, type Project, type Role } from '../lib/types';

export function WorkspacePage() {
  const { workspaceId = '' } = useParams();
  const workspace = useWorkspace(workspaceId);

  if (workspace.isPending) return <Spinner label="Loading workspace" />;
  if (workspace.error || !workspace.data) {
    return (
      <Alert>
        {describeError(workspace.error)}{' '}
        <Link to="/app" className="underline">
          Back to your workspaces
        </Link>
      </Alert>
    );
  }
  const { name, role } = workspace.data;
  return (
    <>
      <PageHeader
        title={name}
        subtitle={
          <>
            You are {role === 'ADMIN' ? 'an admin' : `a${role === 'OWNER' ? 'n owner' : ' member'}`}{' '}
            of this workspace.
          </>
        }
      />
      <div className="space-y-8">
        <ProjectsSection workspaceId={workspaceId} role={role} />
        <MembersSection workspaceId={workspaceId} role={role} />
      </div>
    </>
  );
}

function ProjectsSection({ workspaceId, role }: { workspaceId: string; role: Role }) {
  const [showArchived, setShowArchived] = useState(false);
  const projects = useProjects(workspaceId, showArchived);
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');

  const create = useMutation({
    mutationFn: (projectName: string) =>
      api.post<{ project: Project }>(`/api/workspaces/${workspaceId}/projects`, {
        name: projectName,
      }),
    onSuccess: () => {
      setName('');
      toast.success('Project created');
      void queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    create.mutate(name);
  }

  return (
    <section aria-labelledby="projects-heading">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="projects-heading" className="text-lg font-semibold">
          Projects
        </h2>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
            className="h-4 w-4"
          />
          Show archived
        </label>
      </div>

      {projects.isPending && <Spinner label="Loading projects" />}
      {projects.error && <Alert>{describeError(projects.error)}</Alert>}
      {projects.data && projects.data.length === 0 && (
        <EmptyState title="No projects yet">
          {isAdmin(role)
            ? 'Create a project to get a widget key.'
            : 'An admin needs to create a project.'}
        </EmptyState>
      )}
      {projects.data && projects.data.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {projects.data.map((project) => (
            <li
              key={project.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex items-center gap-2">
                <Link
                  to={`/app/projects/${project.id}/feedback`}
                  className="font-medium text-indigo-700 hover:underline"
                >
                  {project.name}
                </Link>
                {project.archivedAt && <Badge tone="amber">Archived</Badge>}
                {project.roadmapPublic && !project.archivedAt && (
                  <Badge tone="green">Public roadmap</Badge>
                )}
              </div>
              <div className="flex flex-wrap gap-3 text-sm">
                <Link
                  to={`/app/projects/${project.id}/feedback`}
                  className="text-slate-700 underline"
                >
                  Inbox
                </Link>
                <Link
                  to={`/app/projects/${project.id}/analytics`}
                  className="text-slate-700 underline"
                >
                  Analytics
                </Link>
                <Link
                  to={`/app/projects/${project.id}/install`}
                  className="text-slate-700 underline"
                >
                  Install widget
                </Link>
                <Link
                  to={`/app/projects/${project.id}/settings`}
                  className="text-slate-700 underline"
                >
                  Settings
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}

      {isAdmin(role) && (
        <Card className="mt-4">
          <h3 className="mb-3 font-semibold">New project</h3>
          <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3" noValidate>
            <div className="min-w-60 flex-1">
              <Field
                label="Project name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                error={fieldErrors(create.error).name}
                maxLength={80}
                required
              />
            </div>
            <Button type="submit" loading={create.isPending}>
              Create project
            </Button>
          </form>
          {create.error && !fieldErrors(create.error).name && (
            <div className="mt-3">
              <Alert>{describeError(create.error)}</Alert>
            </div>
          )}
        </Card>
      )}
    </section>
  );
}

function MembersSection({ workspaceId, role }: { workspaceId: string; role: Role }) {
  const members = useMembers(workspaceId);
  const queryClient = useQueryClient();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [newRole, setNewRole] = useState<'MEMBER' | 'ADMIN'>('MEMBER');
  const [toRemove, setToRemove] = useState<Member | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['members', workspaceId] });

  const add = useMutation({
    mutationFn: (value: { email: string; role: string }) =>
      api.post(`/api/workspaces/${workspaceId}/members`, value),
    onSuccess: () => {
      setEmail('');
      toast.success('Member added');
      void refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (member: Member) =>
      api.delete(`/api/workspaces/${workspaceId}/members/${member.userId}`),
    onSuccess: (_data, member) => {
      setToRemove(null);
      toast.success(`${member.name} was removed`);
      void refresh();
    },
  });

  // Admins may remove members; only the owner may remove admins; the owner can never be removed.
  const canRemove = (member: Member) =>
    isAdmin(role) && member.role !== 'OWNER' && (member.role !== 'ADMIN' || isOwner(role));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    add.mutate({ email, role: newRole });
  }

  return (
    <section aria-labelledby="members-heading">
      <h2 id="members-heading" className="mb-3 text-lg font-semibold">
        Members
      </h2>
      {members.isPending && <Spinner label="Loading members" />}
      {members.error && <Alert>{describeError(members.error)}</Alert>}
      {members.data && (
        <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {members.data.map((member) => (
            <li
              key={member.userId}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div>
                <p className="font-medium">{member.name}</p>
                <p className="text-sm text-slate-600">{member.email}</p>
              </div>
              <div className="flex items-center gap-3">
                <Badge
                  tone={
                    member.role === 'OWNER' ? 'indigo' : member.role === 'ADMIN' ? 'amber' : 'slate'
                  }
                >
                  {member.role.toLowerCase()}
                </Badge>
                {canRemove(member) && (
                  <Button
                    variant="secondary"
                    onClick={() => setToRemove(member)}
                    aria-label={`Remove ${member.name}`}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {isAdmin(role) && (
        <Card className="mt-4">
          <h3 className="mb-1 font-semibold">Add a member</h3>
          <p className="mb-3 text-sm text-slate-600">
            They need to have signed up already. Use the email address of their account.
          </p>
          <form
            onSubmit={onSubmit}
            className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end"
            noValidate
          >
            <Field
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={fieldErrors(add.error).email}
              required
            />
            <SelectField
              label="Role"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as 'MEMBER' | 'ADMIN')}
            >
              <option value="MEMBER">Member</option>
              {isOwner(role) && <option value="ADMIN">Admin</option>}
            </SelectField>
            <Button type="submit" loading={add.isPending}>
              Add
            </Button>
          </form>
          {add.error && !fieldErrors(add.error).email && (
            <div className="mt-3">
              <Alert>{describeError(add.error)}</Alert>
            </div>
          )}
        </Card>
      )}

      <ConfirmDialog
        open={toRemove !== null}
        title="Remove this member?"
        confirmLabel="Remove"
        loading={remove.isPending}
        onCancel={() => setToRemove(null)}
        onConfirm={() => toRemove && remove.mutate(toRemove)}
      >
        {toRemove?.name} will immediately lose access to this workspace and all of its projects.
        {remove.error && (
          <p className="mt-2 font-medium text-red-700">{describeError(remove.error)}</p>
        )}
      </ConfirmDialog>
    </section>
  );
}
