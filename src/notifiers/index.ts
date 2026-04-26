/**
 * 输血安全规则核查系统 - 通知器模块导出
 */

export {
  WebhookNotifier,
  WebhookPayload,
  WebhookNotifierConfig,
  createWebhookNotifier,
} from './webhookNotifier';

export {
  WeChatNotifier,
  DingTalkNotifier,
  NotifierPayload,
  WeChatNotifierConfig,
  createWeChatNotifier,
  createDingTalkNotifier,
} from './wechatNotifier';

import { WebhookNotifier, WebhookNotifierConfig } from './webhookNotifier';
import { WeChatNotifier, DingTalkNotifier, WeChatNotifierConfig } from './wechatNotifier';

/**
 * 通知管理器
 * 统一管理多种通知渠道
 */
export interface NotifierManagerConfig {
  webhook?: WebhookNotifierConfig;
  wechat?: WeChatNotifierConfig;
  dingtalk?: WeChatNotifierConfig;
}

export interface AlertPayload {
  alertType: 'BLOCK' | 'PASS';
  requestId: string;
  patientId: string;
  blockedCount: number;
  blockedRules: Array<{
    ruleId: string;
    ruleName: string;
    blockedReason: string;
    severity: string;
  }>;
  timestamp: string;
  message: string;
}

export class NotifierManager {
  private webhooks: WebhookNotifier[];
  private wechat: WeChatNotifier | null = null;
  private dingtalk: DingTalkNotifier | null = null;

  constructor(config: NotifierManagerConfig) {
    if (config.webhook?.enabled && config.webhook.webhookUrl) {
      this.webhooks = [new WebhookNotifier(config.webhook)];
    } else {
      this.webhooks = [];
    }

    if (config.wechat?.enabled && config.wechat.webhookUrl) {
      this.wechat = new WeChatNotifier(config.wechat);
    }

    if (config.dingtalk?.enabled && config.dingtalk.webhookUrl) {
      this.dingtalk = new DingTalkNotifier(config.dingtalk);
    }
  }

  /**
   * 发送告警通知到所有已配置的渠道
   */
  async notify(payload: AlertPayload): Promise<void> {
    const promises: Promise<boolean>[] = [];

    for (const webhook of this.webhooks) {
      promises.push(webhook.notify(payload));
    }

    if (this.wechat) {
      promises.push(this.wechat.notify(payload));
    }

    if (this.dingtalk) {
      promises.push(this.dingtalk.notify(payload));
    }

    // 等待所有通知完成（不阻塞错误）
    await Promise.allSettled(promises);
  }

  /**
   * 检查是否已配置任何通知渠道
   */
  isConfigured(): boolean {
    return this.webhooks.length > 0 || this.wechat !== null || this.dingtalk !== null;
  }
}

/**
 * 创建通知管理器
 */
export function createNotifierManager(config: NotifierManagerConfig): NotifierManager {
  return new NotifierManager(config);
}