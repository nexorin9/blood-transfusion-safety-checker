/**
 * 输血安全规则核查系统 - 配置管理模块
 *
 * 支持从 config.json 读取默认配置，支持 .env 环境变量覆盖
 */

import * as fs from 'fs';
import * as path from 'path';

// 配置接口
export interface AppConfig {
  // 数据文件路径
  dataPath: string;
  // 规则文件路径
  rulesPath: string;
  // 输出目录
  outputPath: string;
  // 日志目录
  logsPath: string;
  // 默认数据目录
  defaultDataPath: string;
  // API Server 配置
  server: {
    port: number;
    host: string;
  };
  // 告警通知配置
  notification: {
    enabled: boolean;
    webhookUrl?: string;
    wechatWebhook?: string;
    dingtalkWebhook?: string;
  };
  // 调试模式
  debug: boolean;
}

// 默认配置
export const DEFAULT_CONFIG: AppConfig = {
  dataPath: './data',
  rulesPath: './rules',
  outputPath: './output',
  logsPath: './logs',
  defaultDataPath: './data',
  server: {
    port: 3000,
    host: '0.0.0.0',
  },
  notification: {
    enabled: false,
  },
  debug: false,
};

/**
 * 配置管理器类
 */
export class ConfigManager {
  private config: AppConfig;
  private configPath: string | null = null;

  constructor() {
    this.config = { ...DEFAULT_CONFIG };
    // 尝试加载 .env 文件
    this.loadEnvFile();
  }

  /**
   * 从文件加载配置
   */
  loadConfig(configPath?: string): AppConfig {
    if (configPath) {
      this.configPath = configPath;
    }

    if (this.configPath && fs.existsSync(this.configPath)) {
      try {
        const content = fs.readFileSync(this.configPath, 'utf-8');
        const loadedConfig = JSON.parse(content);
        this.config = this.mergeConfig(DEFAULT_CONFIG, loadedConfig);
        console.log(`[配置] 已加载配置文件: ${this.configPath}`);
      } catch (error) {
        console.warn(`[配置] 加载配置文件失败: ${this.configPath}, 使用默认配置`);
      }
    } else {
      // 尝试查找默认配置文件
      const defaultPaths = [
        './config.json',
        './config/config.json',
        path.join(process.cwd(), 'config.json'),
        path.join(process.cwd(), 'config', 'config.json'),
      ];

      for (const p of defaultPaths) {
        if (fs.existsSync(p)) {
          this.configPath = p;
          try {
            const content = fs.readFileSync(p, 'utf-8');
            const loadedConfig = JSON.parse(content);
            this.config = this.mergeConfig(DEFAULT_CONFIG, loadedConfig);
            console.log(`[配置] 已加载配置文件: ${p}`);
            break;
          } catch (error) {
            console.warn(`[配置] 加载配置文件失败: ${p}`);
          }
        }
      }
    }

    // 环境变量覆盖
    this.applyEnvOverrides();

    return this.config;
  }

  /**
   * 加载 .env 文件
   */
  private loadEnvFile(): void {
    const envPaths = [
      './.env',
      path.join(process.cwd(), '.env'),
    ];

    for (const envPath of envPaths) {
      if (fs.existsSync(envPath)) {
        try {
          const content = fs.readFileSync(envPath, 'utf-8');
          const lines = content.split('\n');

          for (const line of lines) {
            const trimmed = line.trim();
            // 跳过注释和空行
            if (!trimmed || trimmed.startsWith('#')) continue;

            const eqIndex = trimmed.indexOf('=');
            if (eqIndex > 0) {
              const key = trimmed.substring(0, eqIndex).trim();
              const value = trimmed.substring(eqIndex + 1).trim();
              process.env[key] = value;
            }
          }
          console.log(`[配置] 已加载 .env 文件: ${envPath}`);
        } catch (error) {
          console.warn(`[配置] 加载 .env 文件失败: ${envPath}`);
        }
      }
    }
  }

  /**
   * 应用环境变量覆盖
   */
  private applyEnvOverrides(): void {
    // 数据路径覆盖
    if (process.env.DATA_PATH) {
      this.config.dataPath = process.env.DATA_PATH;
    }
    if (process.env.RULES_PATH) {
      this.config.rulesPath = process.env.RULES_PATH;
    }
    if (process.env.OUTPUT_PATH) {
      this.config.outputPath = process.env.OUTPUT_PATH;
    }
    if (process.env.LOGS_PATH) {
      this.config.logsPath = process.env.LOGS_PATH;
    }

    // API Server 配置覆盖
    if (process.env.SERVER_PORT) {
      this.config.server.port = parseInt(process.env.SERVER_PORT, 10) || 3000;
    }
    if (process.env.SERVER_HOST) {
      this.config.server.host = process.env.SERVER_HOST;
    }

    // 告警通知配置覆盖
    if (process.env.NOTIFICATION_ENABLED === 'true') {
      this.config.notification.enabled = true;
    }
    if (process.env.WEBHOOK_URL) {
      this.config.notification.webhookUrl = process.env.WEBHOOK_URL;
    }
    if (process.env.WECHAT_WEBHOOK) {
      this.config.notification.wechatWebhook = process.env.WECHAT_WEBHOOK;
    }
    if (process.env.DINGTALK_WEBHOOK) {
      this.config.notification.dingtalkWebhook = process.env.DINGTALK_WEBHOOK;
    }

    // 调试模式覆盖
    if (process.env.DEBUG === 'true') {
      this.config.debug = true;
    }
  }

  /**
   * 合并配置
   */
  private mergeConfig(defaults: AppConfig, overrides: Partial<AppConfig>): AppConfig {
    const result: AppConfig = JSON.parse(JSON.stringify(defaults));

    const overrideKeys = Object.keys(overrides) as Array<keyof AppConfig>;
    for (const key of overrideKeys) {
      const overrideValue = overrides[key];
      if (overrideValue !== undefined && overrideValue !== null) {
        if (typeof overrideValue === 'object' && !Array.isArray(overrideValue)) {
          // 对于嵌套对象，深度合并
          const defaultValue = (defaults as any)[key];
          if (typeof defaultValue === 'object' && defaultValue !== null) {
            (result as any)[key] = { ...defaultValue, ...overrideValue };
          } else {
            (result as any)[key] = overrideValue;
          }
        } else {
          (result as any)[key] = overrideValue;
        }
      }
    }

    return result;
  }

  /**
   * 获取配置值
   */
  get<T = any>(key: string): T | undefined {
    const keys = key.split('.');
    let value: any = this.config;

    for (const k of keys) {
      if (value && typeof value === 'object' && k in value) {
        value = (value as any)[k];
      } else {
        return undefined;
      }
    }

    return value as T;
  }

  /**
   * 获取完整配置
   */
  getAll(): AppConfig {
    return { ...this.config };
  }

  /**
   * 设置配置值
   */
  set(key: string, value: any): void {
    const keys = key.split('.');
    let target: any = this.config;

    for (let i = 0; i < keys.length - 1; i++) {
      const k = keys[i];
      if (!(k in target)) {
        target[k] = {};
      }
      target = target[k];
    }

    target[keys[keys.length - 1]] = value;
  }

  /**
   * 保存配置到文件
   */
  save(configPath?: string): void {
    const savePath = configPath || this.configPath || './config.json';

    try {
      const dir = path.dirname(savePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const content = JSON.stringify(this.config, null, 2);
      fs.writeFileSync(savePath, content, 'utf-8');
      this.configPath = savePath;
      console.log(`[配置] 已保存配置到: ${savePath}`);
    } catch (error) {
      console.error(`[配置] 保存配置失败: ${error}`);
      throw error;
    }
  }

  /**
   * 生成默认配置文件
   */
  generateDefaultConfig(outputPath: string = './config.default.json'): void {
    const defaultConfigContent = JSON.stringify(DEFAULT_CONFIG, null, 2);

    try {
      const dir = path.dirname(outputPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      fs.writeFileSync(outputPath, defaultConfigContent, 'utf-8');
      console.log(`[配置] 已生成默认配置文件: ${outputPath}`);
    } catch (error) {
      console.error(`[配置] 生成默认配置文件失败: ${error}`);
      throw error;
    }
  }
}

// 全局配置管理器实例
let globalConfigManager: ConfigManager | null = null;

/**
 * 获取全局配置管理器实例
 */
export function getConfigManager(): ConfigManager {
  if (!globalConfigManager) {
    globalConfigManager = new ConfigManager();
  }
  return globalConfigManager;
}

/**
 * 便捷函数：加载配置
 */
export function loadConfig(configPath?: string): AppConfig {
  return getConfigManager().loadConfig(configPath);
}

/**
 * 便捷函数：获取配置值
 */
export function getConfig<T = any>(key: string): T | undefined {
  return getConfigManager().get<T>(key);
}

/**
 * 便捷函数：获取完整配置
 */
export function getAllConfig(): AppConfig {
  return getConfigManager().getAll();
}