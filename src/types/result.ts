/**
 * 输血安全规则核查系统 - 核查结果类型定义
 */

import { SeverityLevel } from './rule';

// 消息链中的单个消息节点
export interface MessageChainNode {
  // 消息内容
  message: string;
  // 消息类型
  type: 'rule_trigger' | 'violation_detail' | 'suggested_action' | 'reference';
  // 关联的规则ID（可选）
  ruleId?: string;
  // 时间戳
  timestamp?: string;
}

// 单条规则核查结果
export interface CheckResult {
  // 是否通过
  passed: boolean;
  // 规则ID
  ruleId: string;
  // 规则名称
  ruleName: string;
  // 拦截原因（若未通过）
  blockedReason?: string;
  // 严重级别
  severity: SeverityLevel;
  // 建议操作
  suggestedAction?: string;
  // 规则引用依据
  reference?: string;
  // 消息链（完整的错误追踪链路）
  chain?: MessageChainNode[];
  // 触发条件的详细数据（用于调试）
  triggerData?: Record<string, any>;
  // 核查时间
  checkedAt?: string;
}

// 整体核查结果（针对单条申请单）
export interface OverallCheckResult {
  // 申请单ID
  requestId: string;
  // 患者ID
  patientId: string;
  // 申请单信息摘要
  requestSummary?: {
    aboType: string;
    rhType: string;
    bloodProductType: string;
    volume: number;
    urgency: string;
    requestTime: string;
  };
  // 单条规则核查结果列表
  results: CheckResult[];
  // 是否全部通过
  allPassed: boolean;
  // 拦截规则数量
  blockedCount: number;
  // 通过规则数量
  passedCount: number;
  // 最高严重级别
  maxSeverity?: SeverityLevel;
  // 核查时间
  checkedAt: string;
  // 核查耗时（毫秒）
  elapsedMs?: number;
}

// 统计摘要
export interface StatsSummary {
  // 总核查数
  totalCount: number;
  // 通过数
  passedCount: number;
  // 拦截数
  blockedCount: number;
  // 通过率
  passRate: number;
  // 各规则拦截次数统计
  ruleBlockCount: Record<string, number>;
  // 各严重级别统计
  severityCount: Record<SeverityLevel, number>;
  // 平均响应时间（毫秒）
  avgResponseTimeMs?: number;
  // 最长响应时间（毫秒）
  maxResponseTimeMs?: number;
}

/**
 * 将 CheckResult 格式化为控制台输出字符串
 */
export function checkResultToConsoleString(result: CheckResult): string {
  if (result.passed) {
    return `  ✓ 规则 ${result.ruleId} (${result.ruleName}): 通过`;
  }

  const lines: string[] = [];
  lines.push(`  ✗ 规则 ${result.ruleId} (${result.ruleName}): 拦截`);
  if (result.blockedReason) {
    lines.push(`    原因: ${result.blockedReason}`);
  }
  if (result.suggestedAction) {
    lines.push(`    建议: ${result.suggestedAction}`);
  }
  if (result.reference) {
    lines.push(`    依据: ${result.reference}`);
  }

  // 输出消息链（如果存在）
  if (result.chain && result.chain.length > 0) {
    lines.push('    --- 消息链 ---');
    result.chain.forEach((node, index) => {
      lines.push(`    [${index + 1}] ${node.message}`);
    });
  }

  return lines.join('\n');
}

/**
 * 将 OverallCheckResult 格式化为控制台输出字符串
 */
export function overallCheckResultToConsoleString(result: OverallCheckResult): string {
  const lines: string[] = [];
  lines.push(`申请单: ${result.requestId} | 患者: ${result.patientId}`);
  lines.push(`核查时间: ${result.checkedAt}`);

  if (result.requestSummary) {
    const { aboType, rhType, bloodProductType, volume, urgency } = result.requestSummary;
    lines.push(`申请信息: ${aboType}型${rhType} ${bloodProductType} ${volume}单位 [${urgency}]`);
  }

  lines.push('─'.repeat(50));
  lines.push(`结果: ${result.allPassed ? '✓ 全部通过' : `✗ 拦截 (${result.blockedCount}条规则)`}`);
  lines.push('');

  // 输出每条规则的核查结果
  result.results.forEach((r) => {
    lines.push(checkResultToConsoleString(r));
  });

  lines.push('─'.repeat(50));
  if (result.elapsedMs !== undefined) {
    lines.push(`耗时: ${result.elapsedMs}ms`);
  }

  return lines.join('\n');
}

/**
 * 将 CheckResult 转换为 JSON 对象
 */
export function checkResultToJSON(result: CheckResult): object {
  return {
    passed: result.passed,
    ruleId: result.ruleId,
    ruleName: result.ruleName,
    blockedReason: result.blockedReason || null,
    severity: result.severity,
    suggestedAction: result.suggestedAction || null,
    reference: result.reference || null,
    chain: result.chain || null,
    triggerData: result.triggerData || null,
    checkedAt: result.checkedAt || null,
  };
}

/**
 * 将 OverallCheckResult 转换为 JSON 对象
 */
export function overallCheckResultToJSON(result: OverallCheckResult): object {
  return {
    requestId: result.requestId,
    patientId: result.patientId,
    requestSummary: result.requestSummary || null,
    results: result.results.map(checkResultToJSON),
    allPassed: result.allPassed,
    blockedCount: result.blockedCount,
    passedCount: result.passedCount,
    maxSeverity: result.maxSeverity || null,
    checkedAt: result.checkedAt,
    elapsedMs: result.elapsedMs || null,
  };
}

/**
 * 将 StatsSummary 转换为 JSON 对象
 */
export function statsSummaryToJSON(stats: StatsSummary): object {
  return {
    totalCount: stats.totalCount,
    passedCount: stats.passedCount,
    blockedCount: stats.blockedCount,
    passRate: stats.passRate,
    ruleBlockCount: stats.ruleBlockCount,
    severityCount: stats.severityCount,
    avgResponseTimeMs: stats.avgResponseTimeMs || null,
    maxResponseTimeMs: stats.maxResponseTimeMs || null,
  };
}

/**
 * 创建默认的 CheckResult（通过状态）
 */
export function createPassedResult(ruleId: string, ruleName: string): CheckResult {
  return {
    passed: true,
    ruleId,
    ruleName,
    severity: SeverityLevel.INFO,
    checkedAt: new Date().toISOString(),
  };
}

/**
 * 创建默认的 CheckResult（拦截状态）
 */
export function createBlockedResult(
  ruleId: string,
  ruleName: string,
  blockedReason: string,
  severity: SeverityLevel,
  suggestedAction?: string,
  reference?: string
): CheckResult {
  const now = new Date().toISOString();
  const chain: MessageChainNode[] = [
    {
      message: `触发规则: ${ruleName} (${ruleId})`,
      type: 'rule_trigger',
      ruleId,
      timestamp: now,
    },
    {
      message: blockedReason,
      type: 'violation_detail',
      ruleId,
      timestamp: now,
    },
  ];

  if (suggestedAction) {
    chain.push({
      message: `建议操作: ${suggestedAction}`,
      type: 'suggested_action',
      ruleId,
      timestamp: now,
    });
  }

  if (reference) {
    chain.push({
      message: `参考依据: ${reference}`,
      type: 'reference',
      ruleId,
      timestamp: now,
    });
  }

  return {
    passed: false,
    ruleId,
    ruleName,
    blockedReason,
    severity,
    suggestedAction,
    reference,
    checkedAt: now,
    chain,
  };
}
