import { boolean, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { tenants } from './tenants';

// Which of the tenant's LiveHub AI Agents backs their outreach bot — chosen
// from a live list (GET /ai-framework-management/api/v1/agents), not
// inferred, since agent IDs live in a different ID space than the
// campaignDialer bot names already stored on LiveHubCredentials.
export const tenantAiAgentConfig = pgTable('tenant_ai_agent_config', {
  tenantId: uuid('tenant_id')
    .primaryKey()
    .references(() => tenants.id, { onDelete: 'cascade' }),
  agentId: text('agent_id'),
  // Which campaign's prompt/tools/documents are actually live on the agent
  // right now — set on every successful push in OutreachService.setAiContext.
  // Since all of a tenant's campaigns share one agent, only one campaign's
  // settings can be "live" at a time; this lets the UI warn when the
  // campaign being viewed isn't it.
  lastAppliedCampaignId: text('last_applied_campaign_id'),
  // Opt-in — when on, a fixed instruction block is prepended to every
  // campaign's prompt at push time (see MULTILINGUAL_PREAMBLE in
  // OutreachService), telling the agent to follow the caller into French
  // and back without losing context. Off by default since not every
  // tenant's callers will ever speak French.
  multilingualEnabled: boolean('multilingual_enabled').notNull().default(false),
  // Bot connection id (same id space as LiveHubCredentials.outreachBotId,
  // NOT agentId above) for a separate, minimal agent dedicated to one-way
  // notification calls — so its welcome message never carries the main
  // conversational agent's "Am I speaking with the account holder?" opener.
  // Falls back to defaultBotId() in sendNotificationCall when unset.
  notificationBotId: text('notification_bot_id'),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
});
