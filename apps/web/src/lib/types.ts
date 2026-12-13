export type Role = 'OWNER' | 'ADMIN' | 'MEMBER';

export type User = { id: string; email: string; name: string; createdAt: string };

export type Workspace = { id: string; name: string; slug: string; role: Role; createdAt: string };

export type Project = {
  id: string;
  workspaceId: string;
  name: string;
  publicKey: string;
  roadmapPublic: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Member = {
  userId: string;
  email: string;
  name: string;
  role: Role;
  joinedAt: string;
};

/** Admins and owners can change things; plain members can only look. */
export const isAdmin = (role: Role) => role !== 'MEMBER';
export const isOwner = (role: Role) => role === 'OWNER';

export type FeedbackStatus = 'UNDER_REVIEW' | 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'DECLINED';
export type FeedbackType = 'BUG' | 'FEATURE' | 'OTHER';

export const STATUS_LABELS: Record<FeedbackStatus, string> = {
  UNDER_REVIEW: 'Under review',
  PLANNED: 'Planned',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  DECLINED: 'Declined',
};

export const TYPE_LABELS: Record<FeedbackType, string> = {
  BUG: 'Bug',
  FEATURE: 'Feature request',
  OTHER: 'Other',
};

/** One row of the inbox (a short excerpt instead of the full text). */
export type FeedbackRow = {
  id: string;
  projectId: string;
  type: FeedbackType;
  status: FeedbackStatus;
  title: string;
  excerpt: string;
  isPublic: boolean;
  archivedAt: string | null;
  voteCount: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
};

export type FeedbackPage = { items: FeedbackRow[]; page: number; pageSize: number; total: number };

export type FeedbackDetail = Omit<FeedbackRow, 'excerpt'> & { description: string };

export type FeedbackComment = {
  id: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string };
};

export type UpdateNote = { id: string; body: string; createdAt: string };

export type Analytics = {
  range: { days: number; from: string; to: string };
  totals: {
    received: number;
    active: number;
    archived: number;
    public: number;
    votes: number;
    receivedLast7Days: number;
    receivedLast30Days: number;
  };
  byStatus: Record<FeedbackStatus, number>;
  byType: Record<FeedbackType, number>;
  topVoted: { id: string; title: string; status: FeedbackStatus; voteCount: number }[];
  overTime: { date: string; count: number }[];
  recentActivity: {
    kind: 'feedback' | 'comment' | 'update';
    at: string;
    feedbackId: string;
    feedbackTitle: string;
    actor: string | null;
  }[];
};

export type RoadmapItem = {
  id: string;
  type: FeedbackType;
  title: string;
  description: string;
  status: FeedbackStatus;
  voteCount: number;
  createdAt: string;
  updatedAt: string;
  updates: UpdateNote[];
};

export type RoadmapColumn = {
  status: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED';
  total: number;
  hasMore: boolean;
  items: RoadmapItem[];
};

export type Roadmap = { project: { name: string }; columns: RoadmapColumn[] };

export type PublicItem = RoadmapItem & { hasVoted: boolean };
