/**
 * 输血安全规则核查系统 - 企业微信/钉钉通知器
 * 支持通过企业微信机器人和钉钉机器人发送拦截告警
 */

import * as https from 'https';
import * as http from 'http';
import { URL } from 'url';
import chalk from 'chalk';

export interface NotifierPayload {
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

export interface WeChatNotifierConfig {
  webhookUrl: string;
  enabled: boolean;
  mentionedList?: string[];  // 要 @ 的用户 ID 列表
  timeout?: number;
}

/**
 * 发送 HTTP 请求
 */
async function sendHttpRequest(url: string, data: string, timeout: number = 5000): Promise<void> {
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
 * 企业微信通知器类
 */
export class WeChatNotifier {
  private config: WeChatNotifierConfig;

  constructor(config: WeChatNotifierConfig) {
    this.config = {
      timeout: 5000,
      mentionedList: [],
      ...config,
    };
  }

  /**
   * 发送告警通知
   */
  async notify(payload: NotifierPayload): Promise<boolean> {
    if (!this.config.enabled || !this.config.webhookUrl) {
      return false;
    }

    // 构建企业微信消息格式
    const message = this.buildWeChatMessage(payload);
    let lastError: Error | null = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await sendHttpRequest(this.config.webhookUrl, message, this.config.timeout);
        return true;
      } catch (error) {
        lastError = error as Error;
        console.warn(`[企业微信] 发送失败 (尝试 ${attempt + 1}/3): ${lastError.message}`);
      }
    }

    console.error(`[企业微信] 发送最终失败: ${lastError?.message}`);
    return false;
  }

  /**
   * 构建企业微信消息
   */
  private buildWeChatMessage(payload: NotifierPayload): string {
    const content = this.buildContent(payload);

    return JSON.stringify({
      msgtype: 'markdown',
      markdown: {
        content,
      },
    });
  }

  /**
   * 构建消息内容
   */
  private buildContent(payload: NotifierPayload): string {
    const header = payload.alertType === 'BLOCK'
      ? '🔴 <font color="red">输血核查拦截告警</font>'
      : '🟢 <font color="green">输血核查通过</font>';

    let content = `${header}\n\n`;
    content += `> 申请单ID: **${payload.requestId}**\n`;
    content += `> 患者ID: **${payload.patientId}**\n`;
    content += `> 时间: ${payload.timestamp}\n`;

    if (payload.alertType === 'BLOCK') {
      content += `\n<font color="red">⚠️ 触发 ${payload.blockedCount} 条拦截规则</font>\n\n`;

      for (const rule of payload.blockedRules.slice(0, 5)) {
        const severityIcon = rule.severity === 'critical' ? '🔴' : rule.severity === 'blocking' ? '🟠' : '🟡';
        content += `${severityIcon} **${rule.ruleName}**\n`;
        content += `   > ${rule.blockedReason}\n`;
      }

      if (payload.blockedRules.length > 5) {
        content += `\n> ... 还有 ${payload.blockedRules.length - 5} 条规则\n`;
      }
    }

    return content;
  }

  /**
   * 测试连接
   */
  async test(): Promise<boolean> {
    try {
      const testPayload: NotifierPayload = {
        alertType: 'BLOCK',
        requestId: 'TEST-001',
        patientId: 'TEST-P001',
        blockedCount: 2,
        blockedRules: [
          { ruleId: 'R001', ruleName: '24小时用量超限', blockedReason: '超过最大限额', severity: 'blocking' },
          { ruleId: 'R002', ruleName: 'Rh阴性隔离', blockedReason: '必须使用Rh阴性血', severity: 'critical' },
        ],
        timestamp: new Date().toISOString(),
        message: '测试告警',
      };
      return await this.notify(testPayload);
    } catch {
      return false;
    }
  }
}

/**
 * 创建企业微信通知器
 */
export function createWeChatNotifier(config: WeChatNotifierConfig): WeChatNotifier {
  return new WeChatNotifier(config);
}

// 钉钉通知器（与企微兼容）
export class DingTalkNotifier {
  private config: WeChatNotifierConfig;

  constructor(config: WeChatNotifierConfig) {
    this.config = {
      timeout: 5000,
      mentionedList: [],
      ...config,
    };
  }

  async notify(payload: NotifierPayload): Promise<boolean> {
    if (!this.config.enabled || !this.config.webhookUrl) {
      return false;
    }

    const message = this.buildDingTalkMessage(payload);

    try {
      await sendHttpRequest(this.config.webhookUrl, message, this.config.timeout);
      return true;
    } catch (error) {
      console.error(`[钉钉] 发送失败: ${(error as Error).message}`);
      return false;
    }
  }

  private buildDingTalkMessage(payload: NotifierPayload): string {
    const header = payload.alertType === 'BLOCK'
      ? '🔴 输血核查拦截告警'
      : '🟢 输血核查通过';

    let content = `${header}\n\n`;
    content += `**申请单ID**: ${payload.requestId}\n`;
    content += `**患者ID**: ${payload.patientId}\n`;
    content += `**时间**: ${payload.timestamp}\n`;

    if (payload.alertType === 'BLOCK') {
      content += `\n⚠️ **触发 ${payload.blockedCount} 条拦截规则**\n\n`;

      for (const rule of payload.blockedRules.slice(0, 5)) {
        content += `• **${rule.ruleName}**: ${rule.blockedReason}\n`;
      }
    }

    return JSON.stringify({
      msgtype: 'markdown',
      markdown: {
        title: '输血安全核查告警',
        text: content,
      },
    });
  }

  async test(): Promise<boolean> {
    try {
      const testPayload: NotifierPayload = {
        alertType: 'BLOCK',
        requestId: 'TEST-001',
        patientId: 'TEST-P001',
        blockedCount: 1,
        blockedRules: [
          { ruleId: 'R001', ruleName: '24小时用量超限', blockedReason: '超过最大限额', severity: 'blocking' },
        ],
        timestamp: new Date().toISOString(),
        message: '测试告警',
      };
      return await this.notify(testPayload);
    } catch {
      return false;
    }
  }
}

/**
 * 创建钉钉通知器
 */
export function createDingTalkNotifier(config: WeChatNotifierConfig): DingTalkNotifier {
  return new DingTalkNotifier(config);
}