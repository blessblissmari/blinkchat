import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    username: text('username').notNull().unique(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    passwordSalt: text('password_salt').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    usernameIdx: uniqueIndex('users_username_idx').on(t.username),
  }),
);

export const profiles = sqliteTable('profiles', {
  userId: text('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  avatarUrl: text('avatar_url'),
  bio: text('bio'),
  mood: text('mood'),
  status: text('status').notNull().default('online'),
  statusText: text('status_text'),
  theme: text('theme').notNull().default('msn-classic'),
  favGifs: text('fav_gifs').notNull().default('[]'),
  badges: text('badges').notNull().default('[]'),
  soundEnabled: integer('sound_enabled').notNull().default(1),
  vanity: text('vanity'),
  updatedAt: integer('updated_at').notNull(),
});

export const friendships = sqliteTable(
  'friendships',
  {
    id: text('id').primaryKey(),
    requesterId: text('requester_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    addresseeId: text('addressee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    state: text('state').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    pair: uniqueIndex('friendships_pair_idx').on(t.requesterId, t.addresseeId),
    addressee: index('friendships_addressee_idx').on(t.addresseeId, t.state),
    requester: index('friendships_requester_idx').on(t.requesterId, t.state),
  }),
);

export const directMessages = sqliteTable(
  'direct_messages',
  {
    id: text('id').primaryKey(),
    channelId: text('channel_id').notNull(),
    senderId: text('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    recipientId: text('recipient_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    kind: text('kind').notNull().default('text'),
    createdAt: integer('created_at').notNull(),
    editedAt: integer('edited_at'),
    deletedAt: integer('deleted_at'),
  },
  (t) => ({
    channel: index('dm_channel_created_idx').on(t.channelId, t.createdAt),
  }),
);

export const rooms = sqliteTable('rooms', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  theme: text('theme').notNull().default('msn-classic'),
  visibility: text('visibility').notNull().default('invite'),
  slowmodeSeconds: integer('slowmode_seconds').notNull().default(0),
  lockdown: integer('lockdown').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const roomAudit = sqliteTable(
  'room_audit',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    actorId: text('actor_id').notNull(),
    targetId: text('target_id'),
    action: text('action').notNull(),
    payload: text('payload'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    roomCreated: index('room_audit_room_created_idx').on(t.roomId, t.createdAt),
  }),
);

export const roomMembers = sqliteTable(
  'room_members',
  {
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull().default('member'),
    joinedAt: integer('joined_at').notNull(),
    mutedUntil: integer('muted_until'),
    banned: integer('banned').notNull().default(0),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.roomId, t.userId] }),
    userIdx: index('room_members_user_idx').on(t.userId),
  }),
);

export const roomMessages = sqliteTable(
  'room_messages',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    senderId: text('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    kind: text('kind').notNull().default('text'),
    createdAt: integer('created_at').notNull(),
    editedAt: integer('edited_at'),
    deletedAt: integer('deleted_at'),
  },
  (t) => ({
    room: index('rm_room_created_idx').on(t.roomId, t.createdAt),
  }),
);

export const messageReactions = sqliteTable(
  'message_reactions',
  {
    scope: text('scope').notNull(),
    messageId: text('message_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    emoji: text('emoji').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.scope, t.messageId, t.userId, t.emoji] }),
    msg: index('message_reactions_msg_idx').on(t.scope, t.messageId),
  }),
);

export const roomWall = sqliteTable(
  'room_wall',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id')
      .notNull()
      .references(() => rooms.id, { onDelete: 'cascade' }),
    authorId: text('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    content: text('content').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    room: index('room_wall_room_idx').on(t.roomId, t.createdAt),
  }),
);

export const guestbook = sqliteTable(
  'guestbook',
  {
    id: text('id').primaryKey(),
    profileUserId: text('profile_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    authorId: text('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    body: text('body').notNull(),
    createdAt: integer('created_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (t) => ({
    profile: index('guestbook_profile_idx').on(t.profileUserId, t.createdAt),
  }),
);

export const invites = sqliteTable('invites', {
  code: text('code').primaryKey(),
  roomId: text('room_id')
    .notNull()
    .references(() => rooms.id, { onDelete: 'cascade' }),
  createdBy: text('created_by')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  usesLeft: integer('uses_left').notNull().default(1),
  expiresAt: integer('expires_at'),
});

export const reports = sqliteTable(
  'reports',
  {
    id: text('id').primaryKey(),
    reporterId: text('reporter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    targetUserId: text('target_user_id'),
    targetRoomId: text('target_room_id'),
    targetMessageId: text('target_message_id'),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('open'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    status: index('reports_status_idx').on(t.status, t.createdAt),
  }),
);

export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    createdAt: integer('created_at').notNull(),
    lastSeenAt: integer('last_seen_at').notNull(),
  },
  (t) => ({
    user: index('push_subscriptions_user_idx').on(t.userId),
  }),
);

export const blocks = sqliteTable(
  'blocks',
  {
    blockerId: text('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: text('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.blockerId, t.blockedId] }),
  }),
);

export const badges = sqliteTable('badges', {
  id: text('id').primaryKey(),
  label: text('label').notNull(),
  description: text('description'),
  emoji: text('emoji'),
  kind: text('kind').notNull().default('classic'),
  createdAt: integer('created_at').notNull(),
});

export const badgeAudit = sqliteTable(
  'badge_audit',
  {
    id: text('id').primaryKey(),
    actorId: text('actor_id').notNull(),
    targetId: text('target_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    badgeId: text('badge_id').notNull(),
    action: text('action').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    target: index('badge_audit_target_idx').on(t.targetId),
    actor: index('badge_audit_actor_idx').on(t.actorId),
  }),
);
