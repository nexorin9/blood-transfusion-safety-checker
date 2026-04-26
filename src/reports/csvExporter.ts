/**
 * 输血安全规则核查系统 - CSV 报告导出模块
 * 将核查结果导出为 CSV 格式，供病案室或医务科存档
 */

import * as fs from 'fs';
import * as path from 'path';
import { SeverityLevel } from '../types/rule';
import { CheckResult } from '../types/result';

/**
 * CSV 表头定义
 */
const CSV_HEADERS = [
  '申请单ID',
  '患者ID',
  'ABO血型',
  'Rh血型',
  '血品类型',
  '申请血量',
  '申请时间',
  '紧急程度',
  '核查结果',
  '拦截规则数',
  '通过规则数',
  '最高严重级别',
  '拦截原因',
  '规则ID',
  '规则名称',
  '建议操作',
  '规则依据',
  '消息链',
  '核查时间',
  '核查耗时(ms)',
];

/**
 * 将严重级别转换为中文描述
 */
function severityToChinese(severity: SeverityLevel): string {
  const map: Record<SeverityLevel, string> = {
    [SeverityLevel.INFO]: '提示',
    [SeverityLevel.WARNING]: '警告',
    [SeverityLevel.BLOCKING]: '拦截',
    [SeverityLevel.CRITICAL]: '严重',
  };
  return map[severity] || '未知';
}

/**
 * 计算最高严重级别
 */
function calculateMaxSeverity(results: CheckResult[]): SeverityLevel | undefined {
  const severityOrder: SeverityLevel[] = [
    SeverityLevel.INFO,
    SeverityLevel.WARNING,
    SeverityLevel.BLOCKING,
    SeverityLevel.CRITICAL,
  ];

  let maxSeverity: SeverityLevel | undefined;
  for (const result of results) {
    if (!result.passed && result.severity) {
      const currentIndex = severityOrder.indexOf(result.severity);
      const maxIndex = maxSeverity ? severityOrder.indexOf(maxSeverity) : -1;
      if (currentIndex > maxIndex) {
        maxSeverity = result.severity;
      }
    }
  }
  return maxSeverity;
}

/**
 * 从对象中提取字段（兼容中英文字段名）
 */
function getFieldValue(obj: any, ...fieldNames: string[]): any {
  for (const name of fieldNames) {
    if (obj && typeof obj === 'object' && name in obj) {
      return obj[name];
    }
  }
  return undefined;
}

/**
 * 通用核查结果接口（兼容多种来源）
 */
interface GenericCheckResult {
  requestId?: string;
  申请单ID?: string;
  patientId?: string;
  患者ID?: string;
  request?: {
    aboType?: string;
    ABO血型?: string;
    rhType?: string;
    RH血型?: string;
    bloodProductType?: string;
    血品类型?: string;
    volume?: number;
    申请血量?: number;
    requestTime?: string;
    申请时间?: string;
    urgency?: string;
    紧急程度?: string;
  };
  patient?: {
    name?: string;
  };
  results: CheckResult[];
  allPassed: boolean;
  blockedCount: number;
  passedCount?: number;
  maxSeverity?: SeverityLevel;
  checkedAt: Date | string;
  elapsedMs?: number;
}

/**
 * 将结果数组转换为 CSV 格式字符串
 */
export function toCSVString(results: GenericCheckResult[]): string {
  const lines: string[] = [];

  // 写入 BOM（UTF-8 with BOM），确保 Excel 正确识别中文
  lines.push('\uFEFF');

  // 写入表头
  lines.push(CSV_HEADERS.join(','));

  // 写入数据行
  for (const result of results) {
    const req = result.request || {};
    const blockedResults = result.results.filter(r => !r.passed);
    const passedCount = result.passedCount ?? result.results.filter(r => r.passed).length;
    const maxSeverity = result.maxSeverity ?? calculateMaxSeverity(result.results);

    // 提取字段值（兼容中英文）
    // 注意：result.request 里的字段是原始 CSV 的中文列名（如申请单ID），而 result 本身的 requestId 来自 engine 返回的
    const requestId = getFieldValue(result.request as any, '申请单ID', 'requestId') || getFieldValue(result as any, 'requestId', '申请单ID') || '';
    const patientId = getFieldValue(result.request as any, '患者ID', 'patientId') || getFieldValue(result as any, 'patientId', '患者ID') || '';
    const aboType = getFieldValue(req, 'aboType', 'ABO血型') || '';
    const rhType = getFieldValue(req, 'rhType', 'RH血型') || '';
    const bloodProductType = getFieldValue(req, 'bloodProductType', '血品类型') || '';
    const volume = getFieldValue(req, 'volume', '申请血量') || 0;
    const requestTime = getFieldValue(req, 'requestTime', '申请时间') || '';
    const urgency = getFieldValue(req, 'urgency', '紧急程度') || '';

    // 如果没有拦截规则（全部通过），输出一行
    if (result.allPassed || blockedResults.length === 0) {
      lines.push(formatRow(
        requestId, patientId, aboType, rhType, bloodProductType,
        volume, requestTime, urgency, null, passedCount, maxSeverity
      ));
    } else {
      // 有拦截规则时，每个拦截规则输出一行
      for (const r of blockedResults) {
        lines.push(formatRow(
          requestId, patientId, aboType, rhType, bloodProductType,
          volume, requestTime, urgency, r, passedCount, maxSeverity
        ));
      }
    }
  }

  return lines.join('\n');
}

/**
 * 格式化单行数据
 */
function formatRow(
  requestId: string,
  patientId: string,
  aboType: string,
  rhType: string,
  bloodProductType: string,
  volume: number,
  requestTime: string,
  urgency: string,
  blockedResult: CheckResult | null,
  passedCount: number,
  maxSeverity: SeverityLevel | undefined
): string {
  // 构建消息链字符串
  let chainStr = '';
  if (blockedResult?.chain && blockedResult.chain.length > 0) {
    chainStr = blockedResult.chain.map((node, idx) => `[${idx + 1}]${node.message}`).join(' | ');
  }

  const row = [
    escapeCSV(requestId),
    escapeCSV(patientId),
    escapeCSV(aboType),
    escapeCSV(rhType),
    escapeCSV(bloodProductType),
    volume?.toString() || '0',
    escapeCSV(requestTime),
    escapeCSV(urgency),
    escapeCSV(passedCount === 0 && blockedResult === null ? '通过' : (blockedResult ? '拦截' : '通过')),
    blockedResult ? '1' : '0',
    passedCount.toString(),
    escapeCSV(maxSeverity ? severityToChinese(maxSeverity) : ''),
    escapeCSV(blockedResult?.blockedReason || ''),
    escapeCSV(blockedResult?.ruleId || ''),
    escapeCSV(blockedResult?.ruleName || ''),
    escapeCSV(blockedResult?.suggestedAction || ''),
    escapeCSV(blockedResult?.reference || ''),
    escapeCSV(chainStr),
    escapeCSV(requestTime),
    '',
  ];

  return row.join(',');
}

/**
 * 转义 CSV 特殊字符
 */
function escapeCSV(value: string): string {
  if (value === null || value === undefined) {
    return '';
  }

  const str = String(value);

  // 如果包含逗号、引号或换行符，需要用双引号包裹
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    // 双引号转义为两个双引号
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * 将核查结果导出为 CSV 文件
 * @param results 核查结果数组
 * @param outputPath 输出文件路径
 */
export function exportToCSV(results: any[], outputPath: string): void {
  // 确保输出目录存在
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const csvContent = toCSVString(results);
  fs.writeFileSync(outputPath, csvContent, 'utf-8');
}

/**
 * 将核查结果追加导出为 CSV 文件（用于多次运行的结果合并）
 * @param results 核查结果数组
 * @param outputPath 输出文件路径
 * @param append 是否追加模式（默认覆盖）
 */
export function appendToCSV(results: any[], outputPath: string, append: boolean = false): void {
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const csvContent = toCSVString(results);

  if (append && fs.existsSync(outputPath)) {
    // 追加模式：跳过表头
    const existingContent = fs.readFileSync(outputPath, 'utf-8');
    const lines = existingContent.trim().split('\n');
    // 移除 BOM 和表头
    const dataLines = lines.slice(1);
    fs.writeFileSync(outputPath, '\uFEFF' + dataLines.join('\n') + '\n' + csvContent.slice(csvContent.indexOf('\n') + 1), 'utf-8');
  } else {
    fs.writeFileSync(outputPath, csvContent, 'utf-8');
  }
}

/**
 * 从 CSV 文件读取核查结果摘要（仅用于验证导出功能）
 * @param csvPath CSV 文件路径
 * @returns 读取的行数（不含表头）
 */
export function getCSVLineCount(csvPath: string): number {
  if (!fs.existsSync(csvPath)) {
    return 0;
  }

  const content = fs.readFileSync(csvPath, 'utf-8');
  const lines = content.trim().split('\n');
  // 减去 BOM 和表头
  return Math.max(0, lines.length - 2);
}
