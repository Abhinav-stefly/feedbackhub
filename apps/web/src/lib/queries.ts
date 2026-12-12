import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import type { Member, Project, Role, Workspace } from './types';

export const useWorkspaces = () =>
  useQuery({
    queryKey: ['workspaces'],
    queryFn: async () => (await api.get<{ workspaces: Workspace[] }>('/api/workspaces')).workspaces,
  });

export const useWorkspace = (id: string) =>
  useQuery({
    queryKey: ['workspace', id],
    queryFn: async () =>
      (await api.get<{ workspace: Workspace }>(`/api/workspaces/${id}`)).workspace,
  });

export const useProjects = (workspaceId: string, includeArchived: boolean) =>
  useQuery({
    queryKey: ['projects', workspaceId, includeArchived],
    queryFn: async () =>
      (
        await api.get<{ projects: Project[] }>(
          `/api/workspaces/${workspaceId}/projects?includeArchived=${includeArchived}`,
        )
      ).projects,
  });

export const useMembers = (workspaceId: string) =>
  useQuery({
    queryKey: ['members', workspaceId],
    queryFn: async () =>
      (await api.get<{ members: Member[] }>(`/api/workspaces/${workspaceId}/members`)).members,
  });

export const useProject = (projectId: string) =>
  useQuery({
    queryKey: ['project', projectId],
    queryFn: () => api.get<{ project: Project; role: Role }>(`/api/projects/${projectId}`),
  });
