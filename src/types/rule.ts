/**
 * 输血安全规则核查系统 - 规则配置类型定义
 */

// 比较操作符枚举
export enum ComparisonOperator {
  EQUALS = 'equals',                   // 等于
  NOT_EQUALS = 'not_equals',           // 不等于
  GREATER_THAN = 'greater_than',       // 大于
  GREATER_THAN_OR_EQUALS = 'gte',       // 大于等于
  LESS_THAN = 'less_than',             // 小于
  LESS_THAN_OR_EQUALS = 'lte',         // 小于等于
  IN = 'in',                           // 包含在列表中
  NOT_IN = 'not_in',                   // 不包含在列表中
  CONTAINS = 'contains',               // 字符串包含
  NOT_CONTAINS = 'not_contains',       // 字符串不包含
  BETWEEN = 'between',                 // 在范围内
  IS_NULL = 'is_null',                 // 为空
  IS_NOT_NULL = 'is_not_null',         // 不为空
}

// 日志级别枚举
export enum LogLevel {
  DEBUG = 'debug',
  INFO = 'info',
  WARN = 'warn',
  ERROR = 'error',
}

// 严重级别枚举
export enum SeverityLevel {
  INFO = 'info',           // 提示信息
  WARNING = 'warning',      // 警告（可通过审批放行）
  BLOCKING = 'blocking',    // 拦截（必须处理）
  CRITICAL = 'critical',    // 严重（立即处理）
}

// 规则条件接口
export interface RuleCondition {
  // 字段路径（例如：request.volume, patient.rhType, history.totalVolume24h）
  field: string;
  // 比较操作符
  operator: ComparisonOperator;
  // 比较值（可以是具体值、数组或范围）
  value: any;
  // 条件描述（可选，用于日志和报告）
  description?: string;
}

// 规则动作接口
export interface RuleAction {
  // 拦截消息（中文）
  blockMessage: string;
  // 建议操作（中文）
  suggestedAction: string;
  // 严重级别
  severity: SeverityLevel;
  // 日志级别
  logLevel: LogLevel;
  // 是否拦截（若为false，仅记录警告）
  shouldBlock: boolean;
  // 规则引用依据（可选，例如：《临床输血技术规范》）
  reference?: string;
}

// 适用血品类型条件
export interface BloodProductCondition {
  // 适用的血品类型列表（空数组表示全部适用）
  bloodProductTypes: string[];
  // 排除的血品类型列表
  excludeBloodProductTypes?: string[];
}

// 适用紧急程度条件
export interface UrgencyCondition {
  // 适用的紧急程度列表（空数组表示全部适用）
  urgencyLevels: string[];
  // 是否允许急诊/危重突破（某些规则可被突破）
  allowOverride?: boolean;
}

// 输血规则接口
export interface TransfusionRule {
  // 规则ID（唯一标识，例如：RULE-001）
  ruleId: string;
  // 规则名称
  name: string;
  // 规则描述
  description: string;
  // 规则版本
  version: string;
  // 条件数组（所有条件都满足时触发）
  conditions: RuleCondition[];
  // 条件逻辑关系（默认 AND）
  conditionLogic?: 'AND' | 'OR';
  // 规则动作
  action: RuleAction;
  // 适用血品类型
  bloodProductCondition: BloodProductCondition;
  // 适用紧急程度
  urgencyCondition: UrgencyCondition;
  // 规则启用状态
  enabled: boolean;
  // 规则分类（例如：剂量限制、血型匹配、有效期管理）
  category: string;
  // 规则标签（用于筛选和分组）
  tags?: string[];
  // 创建时间
  createdAt?: Date | string;
  // 更新时间
  updatedAt?: Date | string;
  // 规则作者/维护人
  author?: string;
}

// 规则引擎配置接口
export interface RuleEngineConfig {
  // 规则文件路径
  rulesPath: string;
  // 默认规则集名称
  defaultRuleSet?: string;
  // 是否启用规则
  enableRules?: boolean;
  // 是否启用调试模式
  debugMode?: boolean;
  // 最大递归深度（防止循环引用）
  maxRecursionDepth?: number;
  // 规则缓存配置
  cacheConfig?: {
    enabled: boolean;
    ttl: number; // 缓存生存时间（秒）
  };
  // 告警配置
  alertConfig?: AlertConfig;
}

// 告警配置接口
export interface AlertConfig {
  // 是否启用告警
  enabled: boolean;
  // 告警级别阈值（达到该严重级别才告警）
  severityThreshold: SeverityLevel;
  // 告警方式
  channels: AlertChannel[];
}

// 告警渠道接口
export interface AlertChannel {
  // 渠道类型
  type: 'webhook' | 'wechat' | 'dingtalk' | 'email';
  // 渠道配置
  config: Record<string, string>;
  // 是否启用
  enabled: boolean;
}

// 规则验证结果接口
export interface RuleValidationResult {
  // 是否有效
  valid: boolean;
  // 错误列表
  errors: RuleValidationError[];
  // 警告列表
  warnings: RuleValidationWarning[];
}

// 规则验证错误
export interface RuleValidationError {
  // 规则ID
  ruleId?: string;
  // 字段路径
  field: string;
  // 错误消息
  message: string;
  // 错误位置（行号等）
  location?: string;
}

// 规则验证警告
export interface RuleValidationWarning {
  // 规则ID
  ruleId?: string;
  // 警告消息
  message: string;
  // 建议
  suggestion?: string;
}

// 规则集接口（包含多条规则）
export interface RuleSet {
  // 规则集名称
  name: string;
  // 规则集版本
  version: string;
  // 规则描述
  description: string;
  // 规则列表
  rules: TransfusionRule[];
  // 创建时间
  createdAt?: Date | string;
  // 更新时间
  updatedAt?: Date | string;
}

/**
 * 规则引擎版本信息
 */
export const RULE_ENGINE_VERSION = '1.0.0';
export const RULE_SCHEMA_VERSION = '1.0.0';

/**
 * 版本兼容性检查结果
 */
export interface VersionCheckResult {
  compatible: boolean;
  engineVersion: string;
  schemaVersion: string;
  warnings: string[];
}
