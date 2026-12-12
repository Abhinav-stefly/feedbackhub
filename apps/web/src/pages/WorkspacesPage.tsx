import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../components/Toast';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  PageHeader,
  Spinner,
} from '../components/ui';
import { api, describeError, fieldErrors } from '../lib/api';
import { useWorkspaces } from '../lib/queries';
import type { Workspace } from '../lib/types';

export function WorkspacesPage() {
  const { data, isPending, error } = useWorkspaces();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState('');

  const create = useMutation({
    mutationFn: (workspaceName: string) =>
      api.post<{ workspace: Workspace }>('/api/workspaces', { name: workspaceName }),
    onSuccess: () => {
      setName('');
      toast.success('Workspace created');
      void queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    create.mutate(name);
  }

  return (
    <>
      <PageHeader
        title="Your workspaces"
        subtitle="A workspace is a team. Each one holds the projects (products) you collect feedback for."
      />

      {isPending && <Spinner label="Loading workspaces" />}
      {error && <Alert>{describeError(error)}</Alert>}

      {data && data.length === 0 && (
        <EmptyState title="No workspaces yet">
          Create your first workspace below to get started.
        </EmptyState>
      )}
      {data && data.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {data.map((workspace) => (
            <li key={workspace.id}>
              <Link
                to={`/app/workspaces/${workspace.id}`}
                className="block rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-indigo-400"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold">{workspace.name}</span>
                  <Badge
                    tone={
                      workspace.role === 'OWNER'
                        ? 'indigo'
                        : workspace.role === 'ADMIN'
                          ? 'amber'
                          : 'slate'
                    }
                  >
                    {workspace.role.toLowerCase()}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-slate-500">{workspace.slug}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <Card className="mt-8">
        <h2 className="mb-4 text-lg font-semibold">Create a workspace</h2>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {create.error && !fieldErrors(create.error).name && (
            <Alert>{describeError(create.error)}</Alert>
          )}
          <Field
            label="Workspace name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={fieldErrors(create.error).name}
            maxLength={80}
            required
          />
          <Button type="submit" loading={create.isPending}>
            Create workspace
          </Button>
        </form>
      </Card>
    </>
  );
}
