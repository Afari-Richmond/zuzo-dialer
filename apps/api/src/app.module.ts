import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './db/database.module';
import { HealthModule } from './modules/health/health.module';
import { PlatformAuthModule } from './modules/platform/platform-auth/platform-auth.module';
import { TenantAuthModule } from './modules/tenant/tenant-auth/tenant-auth.module';
import { TenantsModule } from './modules/platform/tenants/tenants.module';
import { PlatformAdminsModule } from './modules/platform/platform-admins/platform-admins.module';
import { PlatformStatsModule } from './modules/platform/platform-stats/platform-stats.module';
import { VoiceModule } from './modules/voice/voice.module';
import { VoiceWebhooksModule } from './modules/voice/webhooks/voice-webhooks.module';
import { TelephonyCredentialsModule } from './modules/tenant/telephony-credentials/telephony-credentials.module';
import { OutreachModule } from './modules/tenant/outreach/outreach.module';
import { TeamModule } from './modules/tenant/team/team.module';
import { BrandingModule } from './modules/tenant/branding/branding.module';
import { AiAgentModule } from './modules/tenant/ai-agent/ai-agent.module';
import { TenantBillingModule } from './modules/tenant/billing/billing.module';
import { TenantApiKeysModule } from './modules/tenant/api-keys/tenant-api-keys.module';
import { NotificationsModule } from './modules/tenant/notifications/notifications.module';
import { ServiceTicketsModule } from './modules/tenant/service-tickets/service-tickets.module';
import { DeliveriesModule } from './modules/tenant/deliveries/deliveries.module';
import { TtsProxyModule } from './modules/voice/tts-proxy/tts-proxy.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DatabaseModule,
    HealthModule,
    PlatformAuthModule,
    TenantAuthModule,
    TenantsModule,
    PlatformAdminsModule,
    PlatformStatsModule,
    VoiceModule,
    VoiceWebhooksModule,
    TelephonyCredentialsModule,
    OutreachModule,
    TeamModule,
    BrandingModule,
    AiAgentModule,
    TenantBillingModule,
    TenantApiKeysModule,
    NotificationsModule,
    ServiceTicketsModule,
    DeliveriesModule,
    TtsProxyModule,
  ],
})
export class AppModule {}
