/**
 * 输血安全规则核查系统 - 日志查询命令
 * 根据日期范围、申请单ID、患者ID过滤日志，支持导出为CSV
 */

import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import { Logger, LogEntry, LogLevel } from '../utils/logger';

export interface LogQueryOptions {
  logsDir?: string;
  date?: string;         // YYYY-MM-DD 格式，单日
  from?: string;         // 起始日期
  to?: string;           // 结束日期
  requestId?: string;    // 申请单ID过滤
  patientId?: string;    // 患者ID过滤
  level?: LogLevel;      // 日志级别过滤
  limit?: number;        // 返回记录数量限制
  output?: string;       // 输出文件路径
  format?: 'table' | 'json' | 'csv';  // 输出格式
}

/**
 * 解析日期字符串为 YYYY-MM-DD 格式
 */
function parseDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) {
    throw new Error(`无效的日期格式: ${dateStr}`);
  }
  return date.toISOString().split('T')[0];
}

/**
 * 获取日期范围内的所有日志文件
 */
function getLogFiles(logsDir: string, from?: string, to?: string): string[] {
  if (!fs.existsSync(logsDir)) {
    return [];
  }

  const files = fs.readdirSync(logsDir)
    .filter(f => f.startsWith('check-') && f.endsWith('.log'))
    .map(f => path.join(logsDir, f));

  if (!from && !to) {
    return files.sort();
  }

  const fromDate = from ? parseDate(from) : '1970-01-01';
  const toDate = to ? parseDate(to) : '9999-12-31';

  return files.filter(f => {
    const fileName = path.basename(f);
    const fileDate = fileName.replace('check-', '').replace('.log', '');
    return fileDate >= fromDate && fileDate <= toDate;
  }).sort();
}

/**
 * 读取并解析日志文件
 */
function readLogEntries(logFile: string): LogEntry[] {
  const entries: LogEntry[] = [];
  if (!fs.existsSync(logFile)) {
    return entries;
  }

  const content = fs.readFileSync(logFile, 'utf-8');
  const lines = content.split('\n').filter(line => line.trim());

  for (const line of lines) {
    try {
      entries.push(JSON.parse(line));
    } catch {
      // 忽略解析失败的行
    }
  }

  return entries;
}

/**
 * 过滤日志条目
 */
function filterEntries(
  entries: LogEntry[],
  options: LogQueryOptions
): LogEntry[] {
  let filtered = entries;

  // 按申请单ID过滤
  if (options.requestId) {
    filtered = filtered.filter(e =>
      e.requestId === options.requestId ||
      (e.request && (e.request as any).requestId === options.requestId)
    );
  }

  // 按患者ID过滤
  if (options.patientId) {
    filtered = filtered.filter(e =>
      e.patientId === options.patientId ||
      (e.request && (e.request as any).patientId === options.patientId)
    );
  }

  // 按日志级别过滤
  if (options.level) {
    filtered = filtered.filter(e => e.level === options.level);
  }

  // 按日期过滤（如果指定了 date 参数）
  if (options.date) {
    const targetDate = parseDate(options.date);
    filtered = filtered.filter(e => e.timestamp.startsWith(targetDate));
  }

  // 限制返回数量
  if (options.limit && options.limit > 0) {
    filtered = filtered.slice(-options.limit);
  }

  return filtered;
}

/**
 * 格式化日志条目为表格字符串
 */
function formatTable(entries: LogEntry[]): string {
  if (entries.length === 0) {
    return chalk.yellow('没有找到匹配的日志记录');
  }

  const headers = ['时间', '级别', '申请单ID', '患者ID', '消息'];
  const rows = entries.map(e => [
    e.timestamp.slice(0, 19).replace('T', ' '),
    e.level,
    e.requestId || '-',
    e.patientId || '-',
    e.message.slice(0, 50) + (e.message.length > 50 ? '...' : ''),
  ]);

  // 计算列宽
  const widths = headers.map((h, i) => {
    const maxRowLen = Math.max(...rows.map(r => (r[i] || '').length));
    return Math.max(h.length, maxRowLen);
  });

  // 构建表格
  const separator = widths.map(w => '-'.repeat(w + 2)).join('+');
  const headerRow = headers.map((h, i) => ` ${h.padEnd(widths[i])} `).join('|');

  const lines: string[] = [];
  lines.push(chalk.cyan('+' + separator + '+'));
  lines.push(chalk.cyan('|' + headerRow + '|'));
  lines.push(chalk.cyan('+' + separator + '+'));

  for (const row of rows) {
    const rowStr = row.map((cell, i) => {
      const color = cell === 'ERROR' ? chalk.red :
                   cell === 'WARN' ? chalk.yellow :
                   cell === 'INFO' ? chalk.green : chalk.white;
      return ` ${(cell || '-').padEnd(widths[i])} `;
    }).join('|');
    lines.push('|' + rowStr + '|');
  }

  lines.push(chalk.cyan('+' + separator + '+'));

  return lines.join('\n');
}

/**
 * 导出日志为CSV格式
 */
function exportToCSV(entries: LogEntry[], outputPath: string): void {
  const headers = ['timestamp', 'level', 'requestId', 'patientId', 'message', 'duration', 'error'];
  const rows = entries.map(e => [
    e.timestamp,
    e.level,
    e.requestId || '',
    e.patientId || '',
    `"${(e.message || '').replace(/"/g, '""')}"`,
    e.duration?.toString() || '',
    e.error ? `"${e.error.replace(/"/g, '""')}"` : '',
  ]);

  const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  fs.writeFileSync(outputPath, '\ufeff' + csv, 'utf-8'); // UTF-8 BOM
}

/**
 * 主查询函数
 */
export async function queryLogs(options: LogQueryOptions): Promise<void> {
  const logsDir = options.logsDir || './logs';

  // 获取日志文件列表
  const logFiles = getLogFiles(logsDir, options.from, options.to);

  if (logFiles.length === 0) {
    console.log(chalk.yellow(`日志目录不存在或没有日志文件: ${logsDir}`));
    return;
  }

  // 读取所有日志条目
  let allEntries: LogEntry[] = [];
  for (const file of logFiles) {
    const entries = readLogEntries(file);
    allEntries = allEntries.concat(entries);
  }

  // 按时间排序
  allEntries.sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  // 过滤日志
  const filteredEntries = filterEntries(allEntries, options);

  // 输出结果
  const format = options.format || 'table';

  if (format === 'json') {
    const output = JSON.stringify(filteredEntries, null, 2);
    if (options.output) {
      fs.writeFileSync(options.output, output, 'utf-8');
      console.log(chalk.green(`日志已导出到: ${options.output}`));
    } else {
      console.log(output);
    }
  } else if (format === 'csv') {
    if (options.output) {
      exportToCSV(filteredEntries, options.output);
      console.log(chalk.green(`CSV已导出到: ${options.output}`));
    } else {
      console.log(chalk.yellow('CSV格式需要指定输出文件路径 (--output)'));
    }
  } else {
    // 表格格式
    console.log(chalk.cyan(`\n找到 ${filteredEntries.length} 条日志记录：\n`));
    console.log(formatTable(filteredEntries));

    if (options.output) {
      exportToCSV(filteredEntries, options.output);
      console.log(chalk.green(`\nCSV已导出到: ${options.output}`));
    }
  }
}