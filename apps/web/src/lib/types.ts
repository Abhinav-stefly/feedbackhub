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
