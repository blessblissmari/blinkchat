export type Status = 'online' | 'away' | 'busy' | 'invisible' | 'offline';

export type Theme =
  | 'msn-classic'
  | 'windows-xp'
  | 'aero'
  | 'pixel-room'
  | 'emo-night'
  | 'cyber-cafe';

export interface Me {
  id: string;
  username: string;
  vanity: string | null;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  mood: string | null;
  status: Status;
  statusText: string | null;
  theme: Theme;
  favGifs: string[];
  badges: string[];
  soundEnabled: boolean;
  isAdmin?: boolean;
  isPlus?: boolean;
}

export interface PublicProfile {
  id: string;
  username: string;
  vanity: string | null;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  mood: string | null;
  status: Status;
  statusText: string | null;
  theme: Theme;
  favGifs: string[];
  badges: string[];
}

export interface Friend {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  status: Status;
  statusText: string | null;
  mood: string | null;
}

export interface FriendRequest {
  id: string;
  requesterId?: string;
  addresseeId?: string;
  requesterUsername?: string;
  requesterDisplayName?: string;
  requesterAvatarUrl?: string | null;
  addresseeUsername?: string;
  addresseeDisplayName?: string;
  createdAt: number;
}

export interface Reaction {
  emoji: string;
  count: number;
  mine: boolean;
}

export interface Message {
  id: string;
  senderId: string;
  body: string;
  kind: 'text' | 'gif' | 'nudge' | 'wink';
  createdAt: number;
  editedAt?: number | null;
  reactions?: Reaction[];
}

export interface RoomMessage extends Message {
  senderUsername?: string;
  senderDisplayName?: string;
  senderAvatarUrl?: string | null;
}

export interface RoomMember {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: 'owner' | 'mod' | 'member';
  status: Status;
  mutedUntil: number | null;
}

export interface RoomInfo {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  theme: Theme;
  visibility: 'invite' | 'hidden';
  ownerId: string;
  slowmodeSeconds: number;
  lockdown: number;
}

export interface RoomAuditEntry {
  id: string;
  actorId: string;
  actorName: string | null;
  targetId: string | null;
  action: string;
  payload: string | null;
  createdAt: number;
}

export interface GuestbookEntry {
  id: string;
  body: string;
  createdAt: number;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarUrl: string | null;
}
