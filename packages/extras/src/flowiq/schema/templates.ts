/**
 * extras/flowiq/schema/templates.ts
 *
 * Ready-made schemas for the DB Schema Designer, written in the compact DSL of model.ts (one table per line).
 * They load instantly without a model call and follow the conventions the lint checks for: UUID keys, NOT NULL by
 * default, money as decimal, timestamps with time zones, indexed foreign keys, composite keys on link tables.
 */
import { dslToSchema, type Schema } from './model';

export interface SchemaTemplate {
  id: string;
  label: string;
  blurb: string;
  build: () => Schema;
}

const TS = 'created_at timestamptz default now | updated_at timestamptz default now';

const ECOMMERCE = `
customers: id uuid pk default uuid | email varchar(255) unique | full_name varchar(120) | phone varchar(32) null | ${TS}
addresses: id uuid pk default uuid | customer_id uuid -> customers.id cascade | line1 varchar(200) | city varchar(100) | postal_code varchar(20) | country char(2) | is_default bool default false
categories: id uuid pk default uuid | parent_id uuid null -> categories.id setnull | name varchar(100) | slug varchar(120) unique
products: id uuid pk default uuid | category_id uuid null -> categories.id setnull | sku varchar(64) unique | name varchar(200) | description text null | price decimal(10,2) | stock int default 0 | status enum(draft,active,archived) default draft | ${TS}
orders: id uuid pk default uuid | customer_id uuid -> customers.id restrict | shipping_address_id uuid null -> addresses.id setnull | status enum(pending,paid,shipped,delivered,cancelled,refunded) default pending | total decimal(12,2) | currency char(3) default EUR | placed_at timestamptz default now | @index(customer_id,placed_at)
order_items: order_id uuid pk -> orders.id cascade | product_id uuid pk -> products.id restrict | quantity int | unit_price decimal(10,2)
payments: id uuid pk default uuid | order_id uuid -> orders.id cascade | provider varchar(40) | provider_ref varchar(120) unique | amount decimal(12,2) | status enum(authorized,captured,failed,refunded) | created_at timestamptz default now
reviews: id uuid pk default uuid | product_id uuid -> products.id cascade | customer_id uuid -> customers.id cascade | rating smallint | body text null | created_at timestamptz default now | @unique(product_id,customer_id)`;

const SAAS = `
organizations: id uuid pk default uuid | name varchar(160) | slug varchar(80) unique | plan enum(free,pro,business,enterprise) default free | ${TS}
users: id uuid pk default uuid | email varchar(255) unique | name varchar(120) | avatar_url text null | last_seen_at timestamptz null | ${TS}
memberships: organization_id uuid pk -> organizations.id cascade | user_id uuid pk -> users.id cascade | role enum(owner,admin,member,viewer) default member | joined_at timestamptz default now
projects: id uuid pk default uuid | organization_id uuid -> organizations.id cascade | name varchar(160) | archived_at timestamptz null | ${TS} | @unique(organization_id,name)
tasks: id uuid pk default uuid | project_id uuid -> projects.id cascade | assignee_id uuid null -> users.id setnull | title varchar(240) | status enum(todo,in_progress,in_review,done) default todo | priority smallint default 2 | due_on date null | ${TS} | @index(project_id,status)
subscriptions: id uuid pk default uuid | organization_id uuid unique -> organizations.id cascade | stripe_subscription_id varchar(120) unique | status enum(trialing,active,past_due,canceled) | seats int default 1 | current_period_end timestamptz
invoices: id uuid pk default uuid | organization_id uuid -> organizations.id cascade | number varchar(40) unique | amount_due decimal(12,2) | status enum(draft,open,paid,void) | issued_at timestamptz default now
audit_log: id bigserial pk | organization_id uuid -> organizations.id cascade | actor_id uuid null -> users.id setnull | action varchar(80) | target varchar(200) | metadata jsonb null | at timestamptz default now | @index(organization_id,at)`;

const SOCIAL = `
users: id uuid pk default uuid | handle varchar(30) unique | email varchar(255) unique | display_name varchar(80) | bio text null | avatar_url text null | verified bool default false | ${TS}
posts: id uuid pk default uuid | author_id uuid -> users.id cascade | reply_to_id uuid null -> posts.id setnull | body text | visibility enum(public,followers,private) default public | like_count int default 0 | ${TS} | @index(author_id,created_at)
media: id uuid pk default uuid | post_id uuid -> posts.id cascade | kind enum(image,video,gif) | url text | width int null | height int null
likes: user_id uuid pk -> users.id cascade | post_id uuid pk -> posts.id cascade | created_at timestamptz default now
follows: follower_id uuid pk -> users.id cascade | followee_id uuid pk -> users.id cascade | created_at timestamptz default now
notifications: id uuid pk default uuid | user_id uuid -> users.id cascade | kind enum(like,reply,follow,mention) | actor_id uuid -> users.id cascade | post_id uuid null -> posts.id cascade | read_at timestamptz null | created_at timestamptz default now | @index(user_id,read_at)`;

const CMS = `
authors: id uuid pk default uuid | email varchar(255) unique | name varchar(120) | bio text null | ${TS}
categories: id uuid pk default uuid | name varchar(100) unique | slug varchar(120) unique
posts: id uuid pk default uuid | author_id uuid -> authors.id restrict | category_id uuid null -> categories.id setnull | title varchar(240) | slug varchar(260) unique | excerpt text null | body text | status enum(draft,scheduled,published,archived) default draft | published_at timestamptz null | ${TS}
tags: id uuid pk default uuid | name varchar(60) unique
post_tags: post_id uuid pk -> posts.id cascade | tag_id uuid pk -> tags.id cascade
comments: id uuid pk default uuid | post_id uuid -> posts.id cascade | parent_id uuid null -> comments.id cascade | author_name varchar(120) | body text | approved bool default false | created_at timestamptz default now`;

const CRM = `
accounts: id uuid pk default uuid | name varchar(200) | domain varchar(200) null unique | industry varchar(80) null | owner_id uuid -> users.id restrict | ${TS}
users: id uuid pk default uuid | email varchar(255) unique | name varchar(120) | role enum(rep,manager,admin) default rep
contacts: id uuid pk default uuid | account_id uuid null -> accounts.id setnull | email varchar(255) unique | name varchar(120) | title varchar(120) null | phone varchar(32) null | ${TS}
pipelines: id uuid pk default uuid | name varchar(120) unique
stages: id uuid pk default uuid | pipeline_id uuid -> pipelines.id cascade | name varchar(80) | position smallint | win_probability smallint default 0 | @unique(pipeline_id,position)
deals: id uuid pk default uuid | account_id uuid -> accounts.id cascade | stage_id uuid -> stages.id restrict | owner_id uuid -> users.id restrict | name varchar(200) | amount decimal(14,2) | currency char(3) default USD | expected_close date null | closed_at timestamptz null | ${TS} | @index(stage_id,expected_close)
activities: id uuid pk default uuid | deal_id uuid null -> deals.id cascade | contact_id uuid null -> contacts.id cascade | user_id uuid -> users.id restrict | kind enum(call,email,meeting,note,task) | subject varchar(240) | due_at timestamptz null | done_at timestamptz null | created_at timestamptz default now`;

const CHAT = `
users: id uuid pk default uuid | handle varchar(40) unique | display_name varchar(80) | status enum(online,away,offline) default offline | last_seen_at timestamptz null | created_at timestamptz default now
channels: id uuid pk default uuid | name varchar(80) | kind enum(public,private,direct) default public | topic text null | created_by uuid -> users.id restrict | created_at timestamptz default now
channel_members: channel_id uuid pk -> channels.id cascade | user_id uuid pk -> users.id cascade | role enum(owner,admin,member) default member | muted bool default false | joined_at timestamptz default now
messages: id uuid pk default uuid | channel_id uuid -> channels.id cascade | author_id uuid -> users.id cascade | thread_id uuid null -> messages.id cascade | body text | edited_at timestamptz null | created_at timestamptz default now | @index(channel_id,created_at)
reactions: message_id uuid pk -> messages.id cascade | user_id uuid pk -> users.id cascade | emoji varchar(32) pk
read_receipts: channel_id uuid pk -> channels.id cascade | user_id uuid pk -> users.id cascade | last_read_message_id uuid null -> messages.id setnull | read_at timestamptz default now`;

const AI_APP = `
workspaces: id uuid pk default uuid | name varchar(160) | ${TS}
documents: id uuid pk default uuid | workspace_id uuid -> workspaces.id cascade | title varchar(300) | source_url text null | mime_type varchar(120) | checksum char(64) | status enum(queued,indexing,ready,failed) default queued | ${TS}
chunks: id uuid pk default uuid | document_id uuid -> documents.id cascade | position int | content text | token_count int | embedding vector(1536) | @unique(document_id,position)
conversations: id uuid pk default uuid | workspace_id uuid -> workspaces.id cascade | title varchar(200) null | model varchar(80) | ${TS}
messages: id uuid pk default uuid | conversation_id uuid -> conversations.id cascade | role enum(system,user,assistant,tool) | content text | input_tokens int default 0 | output_tokens int default 0 | latency_ms int null | created_at timestamptz default now | @index(conversation_id,created_at)
citations: message_id uuid pk -> messages.id cascade | chunk_id uuid pk -> chunks.id cascade | score float
feedback: id uuid pk default uuid | message_id uuid -> messages.id cascade | rating smallint | comment text null | created_at timestamptz default now`;

export const SCHEMA_TEMPLATES: SchemaTemplate[] = [
  { id: 'ecommerce', label: 'E-commerce', blurb: 'Customers, catalogue, orders, payments and reviews', build: () => dslToSchema('E-commerce', ECOMMERCE) },
  { id: 'saas', label: 'Multi-tenant SaaS', blurb: 'Organisations, roles, projects, billing and an audit log', build: () => dslToSchema('Multi-tenant SaaS', SAAS) },
  { id: 'ai-app', label: 'AI assistant (RAG)', blurb: 'Documents, vector chunks, conversations, citations', build: () => dslToSchema('AI assistant (RAG)', AI_APP) },
  { id: 'social', label: 'Social network', blurb: 'Posts, replies, media, likes, follows, notifications', build: () => dslToSchema('Social network', SOCIAL) },
  { id: 'chat', label: 'Real-time chat', blurb: 'Channels, members, threads, reactions, read receipts', build: () => dslToSchema('Real-time chat', CHAT) },
  { id: 'crm', label: 'CRM', blurb: 'Accounts, contacts, pipelines, deals and activities', build: () => dslToSchema('CRM', CRM) },
  { id: 'cms', label: 'Blog / CMS', blurb: 'Authors, posts, categories, tags and comments', build: () => dslToSchema('Blog / CMS', CMS) },
];
