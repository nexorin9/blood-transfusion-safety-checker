/**
 * 中文本地化模块
 * 所有终端输出、拦截消息、报告均为中文
 */

import { SeverityLevel, ComparisonOperator, LogLevel } from '../types/rule';

/**
 * 严重级别中文映射
 */
export const severityLabels: Record<SeverityLevel, string> = {
  [SeverityLevel.INFO]: '提示',
  [SeverityLevel.WARNING]: '警告',
  [SeverityLevel.BLOCKING]: '拦截',
  [SeverityLevel.CRITICAL]: '严重',
};

/**
 * 比较操作符中文映射
 */
export const operatorLabels: Record<ComparisonOperator, string> = {
  [ComparisonOperator.EQUALS]: '等于',
  [ComparisonOperator.NOT_EQUALS]: '不等于',
  [ComparisonOperator.GREATER_THAN]: '大于',
  [ComparisonOperator.GREATER_THAN_OR_EQUALS]: '大于等于',
  [ComparisonOperator.LESS_THAN]: '小于',
  [ComparisonOperator.LESS_THAN_OR_EQUALS]: '小于等于',
  [ComparisonOperator.IN]: '在列表中',
  [ComparisonOperator.NOT_IN]: '不在列表中',
  [ComparisonOperator.CONTAINS]: '包含',
  [ComparisonOperator.NOT_CONTAINS]: '不包含',
  [ComparisonOperator.BETWEEN]: '在范围内',
  [ComparisonOperator.IS_NULL]: '为空',
  [ComparisonOperator.IS_NOT_NULL]: '不为空',
};

/**
 * 日志级别中文映射
 */
export const logLevelLabels: Record<LogLevel, string> = {
  [LogLevel.DEBUG]: '调试',
  [LogLevel.INFO]: '信息',
  [LogLevel.WARN]: '警告',
  [LogLevel.ERROR]: '错误',
};

/**
 * 血品类型中文映射
 */
export const bloodProductLabels: Record<string, string> = {
  '红细胞': '红细胞',
  '血浆': '血浆',
  '血小板': '血小板',
  '冷沉淀': '冷沉淀',
  '全血': '全血',
  'RED_BLOOD_CELL': '红细胞',
  'PLASMA': '血浆',
  'PLATELET': '血小板',
  'CRYOPRECIPITATE': '冷沉淀',
  'WHOLE_BLOOD': '全血',
};

/**
 * 紧急程度中文映射
 */
export const urgencyLabels: Record<string, string> = {
  '常规': '常规',
  '急诊': '急诊',
  '危重': '危重',
  'ROUTINE': '常规',
  'URGENT': '急诊',
  'CRITICAL': '危重',
};

/**
 * ABO血型中文映射
 */
export const aboTypeLabels: Record<string, string> = {
  'A': 'A型',
  'B': 'B型',
  'AB': 'AB型',
  'O': 'O型',
};

/**
 * Rh血型中文映射
 */
export const rhTypeLabels: Record<string, string> = {
  '阳性': 'Rh阳性',
  '阴性': 'Rh阴性',
  'POSITIVE': 'Rh阳性',
  'NEGATIVE': 'Rh阴性',
};

/**
 * 错误消息模板
 */
export const errorMessages = {
  // 数据加载错误
  FILE_NOT_FOUND: (path: string) => `文件不存在: ${path}`,
  FILE_FORMAT_ERROR: (path: string) => `文件格式错误或数据为空: ${path}`,
  MISSING_REQUIRED_FIELD: (field: string) => `缺少必填字段: ${field}`,
  INVALID_DATE_FORMAT: (field: string) => `日期格式错误: ${field}`,

  // 规则加载错误
  RULE_LOAD_FAILED: (path: string, error: string) => `加载规则文件失败: ${path}, 错误: ${error}`,
  RULE_VALIDATION_FAILED: (ruleId: string) => `规则验证失败: ${ruleId}`,
  RULE_NOT_FOUND: (ruleId: string) => `未找到规则: ${ruleId}`,

  // 核查结果
  CHECK_PASSED: (count: number) => `核查通过 (${count} 项检查均无异议)`,
  CHECK_BLOCKED: (blocked: number, warning: number) => `核查拦截 (${blocked} 项拦截, ${warning} 项警告)`,

  // 患者档案错误
  PATIENT_NOT_FOUND: (patientId: string) => `未找到患者档案: ${patientId}`,

  // 系统错误
  UNKNOWN_ERROR: '发生未知错误',
  CONFIG_NOT_FOUND: '配置文件不存在',
  INVALID_CONFIG: '配置文件格式错误',
};

/**
 * 报告标题本地化
 */
export const reportTitles = {
  CHECK_REPORT: '输血安全核查报告',
  BATCH_REPORT: '批量核查汇总报告',
  STATS_REPORT: '统计摘要报告',
  VALIDATION_REPORT: '规则验证报告',
  RULE_LIST: '规则列表',
  RULE_DETAIL: '规则详情',
};

/**
 * 菜单和提示本地化
 */
export const prompts = {
  SELECT_ACTION: '请选择操作',
  ENTER_PATIENT_ID: '请输入患者ID',
  ENTER_REQUEST_ID: '请输入申请单ID',
  CONFIRM_SAVE: '是否确认保存此规则？',
  CONFIRM_OVERWRITE: '文件已存在，是否覆盖？',
  INPUT_COMPLETE: '输入完成',
  CONTINUE: '是否继续？',
};

/**
 * 状态消息本地化
 */
export const statusMessages = {
  LOADING: '正在加载...',
  PROCESSING: '正在处理...',
  SAVING: '正在保存...',
  VALIDATING: '正在验证...',
  COMPLETE: '完成',
  FAILED: '失败',
};

/**
 * 将严重级别转换为中文
 */
export function localizeSeverity(severity: SeverityLevel): string {
  return severityLabels[severity] || severity;
}

/**
 * 将比较操作符转换为中文
 */
export function localizeOperator(operator: ComparisonOperator): string {
  return operatorLabels[operator] || operator;
}

/**
 * 将日志级别转换为中文
 */
export function localizeLogLevel(level: LogLevel): string {
  return logLevelLabels[level] || level;
}

/**
 * 将血品类型转换为中文
 */
export function localizeBloodProduct(type: string): string {
  return bloodProductLabels[type] || type;
}

/**
 * 将紧急程度转换为中文
 */
export function localizeUrgency(urgency: string): string {
  return urgencyLabels[urgency] || urgency;
}

/**
 * 将ABO血型转换为中文
 */
export function localizeABO(type: string): string {
  return aboTypeLabels[type] || type;
}

/**
 * 将Rh血型转换为中文
 */
export function localizeRh(type: string): string {
  return rhTypeLabels[type] || type;
}

/**
 * 格式化核查结果为本地化控制台输出字符串
 */
export function formatCheckResultConsole(
  requestId: string,
  patientId: string,
  checkedAt: Date,
  allPassed: boolean,
  blockedCount: number,
  warningCount: number,
  results: Array<{
    passed: boolean;
    ruleId: string;
    ruleName: string;
    severity: SeverityLevel;
    blockedReason?: string;
    suggestedAction?: string;
    reference?: string;
  }>
): string {
  const lines: string[] = [];
  const border = '═'.repeat(60);

  lines.push(`\n${border}`);
  lines.push(`  ${reportTitles.CHECK_REPORT}`);
  lines.push(`  申请单: ${requestId}  |  患者: ${patientId}`);
  lines.push(`  核查时间: ${checkedAt.toLocaleString('zh-CN')}`);
  lines.push(border);

  if (allPassed) {
    lines.push(`  ✓ ${errorMessages.CHECK_PASSED(results.length)}`);
  } else {
    lines.push(`  ✗ ${errorMessages.CHECK_BLOCKED(blockedCount, warningCount)}`);
  }

  lines.push('');

  // 显示各项检查结果
  for (const check of results) {
    if (!check.passed || check.severity === SeverityLevel.WARNING || check.severity === SeverityLevel.INFO) {
      const icon = check.passed ? '⚠' : '✗';
      lines.push(`  ${icon} [${check.ruleId}] ${check.ruleName}`);
      lines.push(`    级别: ${localizeSeverity(check.severity)}`);

      if (check.blockedReason) {
        lines.push(`    原因: ${check.blockedReason}`);
      }

      if (check.suggestedAction) {
        lines.push(`    建议: ${check.suggestedAction}`);
      }

      if (check.reference) {
        lines.push(`    依据: ${check.reference}`);
      }

      lines.push('');
    }
  }

  lines.push(border);

  return lines.join('\n');
}