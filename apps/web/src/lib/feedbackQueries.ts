import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from './api';
import { publicApi } from './publicApi';
import type {
  Analytics,
  FeedbackComment,
  FeedbackDetail,
  FeedbackPage,
  PublicItem,
  Role,
  Roadmap,
  UpdateNote,
} from './types';

/** Empty string means "not filtering by this". */
export type InboxFilters = {
  status: string;
  type: string;
  visibility: string;
  archived: string;
  q: string;
  sort: string;
  page: number;
};

export function useInbox(projectId: string, filters: InboxFilters) {
  return useQuery({
    queryKey: ['inbox', projectId, filters],
    queryFn: () => {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) {
        if (value !== '') query.set(key, String(value));
      }
      query.set('pageSize', '20');
      return api.get<FeedbackPage>(`/api/projects/${projectId}/feedback?${query.toString()}`);
    },
    placeholderData: keepPreviousData, // keep showing the old page while the next one loads
  });
}

export const useFeedback = (id: string) =>
  useQuery({
    queryKey: ['feedback', id],
    queryFn: () => api.get<{ feedback: FeedbackDetail; role: Role }>(`/api/feedback/${id}`),
  });

export const useComments = (id: string) =>
  useQuery({
    queryKey: ['comments', id],
    queryFn: async () =>
      (await api.get<{ comments: FeedbackComment[] }>(`/api/feedback/${id}/comments`)).comments,
  });

export const useUpdates = (id: string) =>
  useQuery({
    queryKey: ['updates', id],
    queryFn: () =>
      api.get<{ updates: UpdateNote[]; visibleToPublic: boolean }>(`/api/feedback/${id}/updates`),
  });

export const useAnalytics = (projectId: string, days: number) =>
  useQuery({
    queryKey: ['analytics', projectId, days],
    queryFn: () => api.get<Analytics>(`/api/projects/${projectId}/analytics?days=${days}`),
  });

export const useRoadmap = (publicKey: string) =>
  useQuery({
    queryKey: ['roadmap', publicKey],
    queryFn: () => publicApi.get<Roadmap>(`/api/public/projects/${publicKey}/roadmap`),
  });

export const usePublicItem = (publicKey: string, itemId: string, voterId: string) =>
  useQuery({
    queryKey: ['public-item', publicKey, itemId],
    queryFn: async () =>
      (
        await publicApi.get<{ item: PublicItem }>(
          `/api/public/projects/${publicKey}/feedback/${itemId}`,
          voterId,
        )
      ).item,
  });
