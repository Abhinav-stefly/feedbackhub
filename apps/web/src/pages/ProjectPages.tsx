import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { CopyButton } from '../components/CopyButton';
import { useToast } from '../components/Toast';
import { Alert, Badge, Button, Card, Field, PageHeader, Spinner } from '../components/ui';
import { api, describeError, fieldErrors } from '../lib/api';
import { useProject } from '../lib/queries';
import { isAdmin, isOwner, type Project, type Role } from '../lib/types';
import { ProjectTabs } from '../components/ProjectTabs';

function useLoadedProject() {
  const { projectId = '' } = useParams();
  return { projectId, query: useProject(projectId) };
}

function Missing({ error }: { error: unknown }) {
  return (
    <Alert>
      {describeError(error)}{' '}
      <Link to="/app" className="underline">
        Back to your workspaces
      </Link>
    </Alert>
  );
}

function Breadcrumb({ project, current }: { project: Project; current: string }) {
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-slate-600">
        <Link to={`/app/workspaces/${project.workspaceId}`} className="underline">
          Workspace
        </Link>{' '}
        / <span>{project.name}</span> / <span aria-current="page">{current}</span>
      </nav>
      <ProjectTabs project={project} current={current === 'Settings' ? 'settings' : 'install'} />
    </>
  );
}

export function ProjectSettingsPage() {
  const { query } = useLoadedProject();
  if (query.isPending) return <Spinner label="Loading project" />;
  if (query.error || !query.data) return <Missing error={query.error} />;
  return (
    <SettingsBody key={query.data.project.id} project={query.data.project} role={query.data.role} />
  );
}

function SettingsBody({ project, role }: { project: Project; role: Role }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(project.name);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const archived = project.archivedAt !== null;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['project', project.id] });
    void queryClient.invalidateQueries({ queryKey: ['projects'] });
  };

  const rename = useMutation({
    mutationFn: (value: string) => api.patch(`/api/projects/${project.id}`, { name: value }),
    onSuccess: () => {
      toast.success('Project renamed');
      refresh();
    },
  });
  const roadmap = useMutation({
    mutationFn: (value: boolean) =>
      api.patch(`/api/projects/${project.id}`, { roadmapPublic: value }),
    onSuccess: (_data, value) => {
      toast.success(value ? 'The public roadmap is now on' : 'The public roadmap is now off');
      refresh();
    },
  });
  const archive = useMutation({
    mutationFn: (value: boolean) =>
      api.post(`/api/projects/${project.id}/${value ? 'archive' : 'unarchive'}`),
    onSuccess: (_data, value) => {
      setConfirmArchive(false);
      toast.success(value ? 'Project archived' : 'Project restored');
      refresh();
    },
  });

  function onRename(event: FormEvent) {
    event.preventDefault();
    rename.mutate(name);
  }

  return (
    <>
      <Breadcrumb project={project} current="Settings" />
      <PageHeader title={`${project.name} settings`}>
        <Link
          to={`/app/projects/${project.id}/install`}
          className="text-sm font-medium text-indigo-700 underline"
        >
          Widget install guide
        </Link>
      </PageHeader>
      {archived && (
        <div className="mb-4">
          <Alert tone="info">
            This project is archived. Its widget key is switched off and nothing can be edited.
            Restore it to continue.
          </Alert>
        </div>
      )}

      <div className="space-y-6">
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Name</h2>
          <form onSubmit={onRename} className="flex flex-wrap items-end gap-3" noValidate>
            <div className="min-w-60 flex-1">
              <Field
                label="Project name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!isAdmin(role) || archived}
                error={fieldErrors(rename.error).name}
                maxLength={80}
              />
            </div>
            {isAdmin(role) && !archived && (
              <Button
                type="submit"
                loading={rename.isPending}
                disabled={name.trim() === project.name}
              >
                Save name
              </Button>
            )}
          </form>
          {rename.error && !fieldErrors(rename.error).name && (
            <div className="mt-3">
              <Alert>{describeError(rename.error)}</Alert>
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-1 text-lg font-semibold">Public key</h2>
          <p className="mb-3 text-sm text-slate-600">
            This identifies the project to the widget. It is not a secret: it goes in your
            website&apos;s HTML and can only send feedback and read what you publish.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="rounded-lg bg-slate-100 px-3 py-2 text-sm" data-testid="public-key">
              {project.publicKey}
            </code>
            <CopyButton text={project.publicKey} />
          </div>
        </Card>

        <Card>
          <h2 className="mb-1 text-lg font-semibold">Public roadmap</h2>
          <p className="mb-3 text-sm text-slate-600">
            When on, customers can see the items you publish, grouped as planned, in progress and
            completed, and vote on them in the widget.
          </p>
          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={project.roadmapPublic}
              disabled={!isOwner(role) || archived || roadmap.isPending}
              onChange={(e) => roadmap.mutate(e.target.checked)}
            />
            <span className="font-medium">Make the public roadmap visible</span>
            {project.roadmapPublic ? <Badge tone="green">On</Badge> : <Badge>Off</Badge>}
          </label>
          {!isOwner(role) && (
            <p className="mt-2 text-sm text-slate-600">Only the workspace owner can change this.</p>
          )}
          {roadmap.error && (
            <div className="mt-3">
              <Alert>{describeError(roadmap.error)}</Alert>
            </div>
          )}
        </Card>

        {isAdmin(role) && (
          <Card>
            <h2 className="mb-1 text-lg font-semibold">
              {archived ? 'Restore project' : 'Archive project'}
            </h2>
            <p className="mb-3 text-sm text-slate-600">
              {archived
                ? 'Restoring switches the widget key back on.'
                : 'Archiving switches the widget key off and freezes the project. Nothing is deleted, and you can restore it at any time.'}
            </p>
            {archive.error && (
              <div className="mb-3">
                <Alert>{describeError(archive.error)}</Alert>
              </div>
            )}
            {archived ? (
              <Button
                variant="secondary"
                loading={archive.isPending}
                onClick={() => archive.mutate(false)}
              >
                Restore project
              </Button>
            ) : (
              <Button variant="danger" onClick={() => setConfirmArchive(true)}>
                Archive project
              </Button>
            )}
          </Card>
        )}
      </div>

      <ConfirmDialog
        open={confirmArchive}
        title="Archive this project?"
        confirmLabel="Archive"
        loading={archive.isPending}
        onCancel={() => setConfirmArchive(false)}
        onConfirm={() => archive.mutate(true)}
      >
        The widget on your website will stop accepting feedback until you restore the project.
      </ConfirmDialog>
    </>
  );
}

const OPTIONS = [
  ['data-project-key', 'Required. Your public project key (shown above).'],
  [
    'data-api-url',
    'Where your FeedbackHub API lives. Defaults to the server that serves widget.js.',
  ],
  ['data-position', 'bottom-right (default) or bottom-left.'],
  ['data-color', 'Accent colour as #rrggbb. The text colour adapts automatically.'],
  ['data-label', 'Button text, up to 24 characters. Default: Feedback.'],
] as const;

export function InstallPage() {
  const { query } = useLoadedProject();
  if (query.isPending) return <Spinner label="Loading project" />;
  if (query.error || !query.data) return <Missing error={query.error} />;
  const { project } = query.data;

  // When the dashboard is served by the real server, widget.js lives at the same address,
  // and the widget talks to the server it was loaded from, so no other setting is needed.
  const host = import.meta.env.PROD ? window.location.origin : 'https://YOUR-HOST';
  const snippet = `<script
  src="${host}/widget.js"
  data-project-key="${project.publicKey}"
  defer
></script>`;
  return (
    <>
      <Breadcrumb project={project} current="Install widget" />
      <PageHeader
        title="Install the feedback widget"
        subtitle="Paste one script tag into any website. No framework needed."
      />
      {project.archivedAt && (
        <div className="mb-4">
          <Alert tone="info">
            This project is archived, so the widget will not work until it is restored.
          </Alert>
        </div>
      )}

      <div className="space-y-6">
        <Card>
          <h2 className="mb-2 text-lg font-semibold">
            1. Add this before the closing &lt;/body&gt; tag
          </h2>
          <pre
            tabIndex={0}
            aria-label="Widget install snippet"
            className="overflow-x-auto rounded-lg bg-slate-900 p-4 text-sm text-slate-100"
          >
            {snippet}
          </pre>
          <div className="mt-3">
            <CopyButton text={snippet} label="Copy snippet" />
          </div>
          <p className="mt-3 text-sm text-slate-600">
            {import.meta.env.PROD ? (
              <>
                The widget talks to the same server it is loaded from, so no other setting is
                needed.
              </>
            ) : (
              <>
                Replace <code>YOUR-HOST</code> with the address of your deployed FeedbackHub.
              </>
            )}
          </p>
        </Card>

        <Card>
          <h2 className="mb-2 text-lg font-semibold">2. Check it works</h2>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
            <li>Open your website. A &quot;Feedback&quot; button appears in the corner.</li>
            <li>Send a test message through it.</li>
            <li>
              It shows up in this project&apos;s inbox, private and marked &quot;Under review&quot;.
            </li>
          </ol>
        </Card>

        <Card>
          <h2 className="mb-3 text-lg font-semibold">Options</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Widget options</caption>
              <thead>
                <tr className="border-b border-slate-200">
                  <th scope="col" className="py-2 pr-4 font-semibold">
                    Attribute
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    Meaning
                  </th>
                </tr>
              </thead>
              <tbody>
                {OPTIONS.map(([attribute, meaning]) => (
                  <tr key={attribute} className="border-b border-slate-100">
                    <td className="py-2 pr-4 font-mono text-xs">{attribute}</td>
                    <td className="py-2 text-slate-700">{meaning}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
