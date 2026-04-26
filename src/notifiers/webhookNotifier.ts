/**
 * 输血安全规则核查系统 - Webhook 通知器
 * 支持通过 webhook 发送拦截告警
 */

import * as https from 'https';
import * as http from 'http';
import { URL } from 'url';

export interface WebhookPayload {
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

export interface WebhookNotifierConfig {
  webhookUrl: string;
  enabled: boolean;
  timeout?: number;
  retryCount?: number;
}

/**
 * 发送 HTTP 请求
 */
function sendHttpRequest(url: string, data: string, timeout: number = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const isHttps = parsedUrl.protocol === 'https:';
    const client = isHttps ? https : http;

    const options = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (isHttps ? 443 : 80),
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
      timeout,
    };

    const req = client.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
          resolve();
        } else {
          reject(new Error(`HTTP ${res.statusCode}: ${body}`));
        }
      });
    });

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('请求超时'));
    });

    req.write(data);
    req.end();
  });
}

/**
 * Webhook 通知器类
 */
export class WebhookNotifier {
  private config: WebhookNotifierConfig;

  constructor(config: WebhookNotifierConfig) {
    this.config = {
      timeout: 5000,
      retryCount: 3,
      ...config,
    };
  }

  /**
   * 发送告警通知
   */
  async notify(payload: WebhookPayload): Promise<boolean> {
    if (!this.config.enabled || !this.config.webhookUrl) {
      return false;
    }

    const data = JSON.stringify(payload);
    let lastError: Error | null = null;

    for (let i = 0; i < (this.config.retryCount || 3); i++) {
      try {
        await sendHttpRequest(this.config.webhookUrl, data, this.config.timeout);
        return true;
      } catch (error) {
        lastError = error as Error;
        console.warn(`[Webhook] 发送失败 (尝试 ${i + 1}/${this.config.retryCount}): ${lastError.message}`);
      }
    }

    console.error(`[Webhook] 发送最终失败: ${lastError?.message}`);
    return false;
  }

  /**
   * 测试 webhook 连接
   */
  async test(): Promise<boolean> {
    try {
      const testPayload: WebhookPayload = {
        alertType: 'PASS',
        requestId: 'TEST-001',
        patientId: 'TEST-P001',
        blockedCount: 0,
        blockedRules: [],
        timestamp: new Date().toISOString(),
        message: 'Webhook 测试消息',
      };
      return await this.notify(testPayload);
    } catch {
      return false;
    }
  }
}

/**
 * 创建 Webhook 通知器
 */
export function createWebhookNotifier(config: WebhookNotifierConfig): WebhookNotifier {
  return new WebhookNotifier(config);
}