/**
 * 历史记录查询功能
 * 根据患者ID查询该患者的历史用血记录
 */

import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import { BloodUsageRecord } from '../types';
import { BloodUsageRecordLoader } from '../loaders/csvLoader';

/**
 * 查询历史用血记录
 * @param patientId 患者ID
 * @param options 查询选项
 */
export function queryHistory(
  patientId: string,
  options: {
    historyPath?: string;
    from?: Date;
    to?: Date;
    limit?: number;
  } = {}
): BloodUsageRecord[] {
  const historyPath = options.historyPath || './data/sample-history.csv';

  if (!fs.existsSync(historyPath)) {
    throw new Error(`历史用血记录文件不存在: ${historyPath}`);
  }

  const loader = new BloodUsageRecordLoader();
  const allRecords = loader.loadFromFile(historyPath);

  // 过滤指定患者
  let records = allRecords.filter(r => r.patientId === patientId);

  // 按时间范围过滤
  if (options.from) {
    records = records.filter(r => {
      const usageTime = new Date(r.usageTime);
      return usageTime >= options.from!;
    });
  }

  if (options.to) {
    records = records.filter(r => {
      const usageTime = new Date(r.usageTime);
      return usageTime <= options.to!;
    });
  }

  // 按时间倒序排列（最新的在前）
  records.sort((a, b) => {
    const timeA = new Date(a.usageTime).getTime();
    const timeB = new Date(b.usageTime).getTime();
    return timeB - timeA;
  });

  // 限制返回数量
  const limit = options.limit || 10;
  records = records.slice(0, limit);

  return records;
}

/**
 * 格式化历史记录为表格输出
 */
export function formatHistoryTable(records: BloodUsageRecord[], patientId: string): string {
  if (records.length === 0) {
    return chalk.yellow(`\n未找到患者 ${patientId} 的历史用血记录\n`);
  }

  const header = [
    chalk.cyan('记录ID'),
    chalk.cyan('患者ID'),
    chalk.cyan('血品类型'),
    chalk.cyan('用量'),
    chalk.cyan('用血时间'),
    chalk.cyan('科室'),
    chalk.cyan('执行人'),
    chalk.cyan('不良反应'),
  ];

  const rows = records.map(r => [
    chalk.white(r.recordId),
    chalk.white(r.patientId),
    getBloodProductColor(r.bloodProductType),
    chalk.white(`${r.volume}${getBloodProductUnit(r.bloodProductType)}`),
    chalk.white(formatDate(r.usageTime)),
    chalk.white(r.department),
    chalk.white(r.performer),
    r.adverseReaction ? chalk.red('有') : chalk.green('无'),
  ]);

  // 计算列宽
  const colWidths = header.map((_, i) =>
    Math.max(...rows.map(row => row[i].replace(/\x1B\[\d+m/g, '').length), 8)
  );

  // 构建表格
  const separator = colWidths.map(w => '─'.repeat(w + 2)).join('─');
  const tableLines: string[] = [];

  // 表头
  tableLines.push(chalk.bold(`\n患者 ${patientId} 的历史用血记录（共 ${records.length} 条）\n`));
  tableLines.push('┌' + separator + '┐');
  tableLines.push('│' + header.map((h, i) => h.padEnd(colWidths[i])).join('│') + '│');
  tableLines.push('├' + separator.replace(/─/g, '┼').split('').map((c, i) =>
    separator[i] === '─' ? (i === 0 ? '├' : '┼') : c
  ).join('') + '┤');

  // 数据行
  for (const row of rows) {
    tableLines.push('│' + row.map((cell, i) => {
      const cleanCell = cell.replace(/\x1B\[\d+m/g, '');
      return cell.padEnd(colWidths[i]);
    }).join('│') + '│');
  }

  tableLines.push('└' + separator.replace(/─/g, '┴').split('').map((c, i) =>
    separator[i] === '─' ? (i === 0 ? '└' : '┴') : c
  ).join('') + '┘');

  // 统计摘要
  const totalVolume = records.reduce((sum, r) => {
    // 统一转换为红细胞单位（全血=2单位，浆=100ml=0.1单位等）
    return sum + convertToUnits(r);
  }, 0);

  tableLines.push(chalk.gray(`\n  累计用血量: 约 ${totalVolume.toFixed(1)} 单位（红细胞单位换算）`));

  return tableLines.join('\n');
}

/**
 * 血品类型着色
 */
function getBloodProductColor(type: string): string {
  switch (type) {
    case '红细胞':
      return chalk.red('● 红细胞');
    case '血浆':
      return chalk.yellow('● 血浆');
    case '血小板':
      return chalk.magenta('● 血小板');
    case '冷沉淀':
      return chalk.blue('● 冷沉淀');
    case '全血':
      return chalk.cyan('● 全血');
    default:
      return chalk.white(type);
  }
}

/**
 * 获取血品单位
 */
function getBloodProductUnit(type: string): string {
  switch (type) {
    case '血浆':
      return 'ml';
    case '血小板':
      return '治疗量';
    case '冷沉淀':
      return '单位';
    default:
      return '单位';
  }
}

/**
 * 转换为红细胞单位
 */
function convertToUnits(record: BloodUsageRecord): number {
  const type = record.bloodProductType as string;
  const volume = record.volume as number;

  switch (type) {
    case '红细胞':
    case '全血':
      return volume;
    case '血浆':
      return volume / 100; // 100ml血浆=0.1单位
    case '血小板':
      return volume; // 1个治疗量=1单位
    case '冷沉淀':
      return volume * 0.5; // 1单位冷沉淀=0.5单位
    default:
      return volume;
  }
}

/**
 * 格式化日期
 */
function formatDate(date: Date | string): string {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hours}:${minutes}`;
}

/**
 * CLI 历史查询命令
 */
export async function historyCommand(opts: {
  patientId: string;
  historyPath?: string;
  from?: string;
  to?: string;
  limit?: number;
  format?: 'table' | 'json';
  output?: string;
}): Promise<void> {
  const { patientId, historyPath, from, to, limit, format, output } = opts;

  // 解析时间参数
  const fromDate = from ? new Date(from) : undefined;
  const toDate = to ? new Date(to) : undefined;

  // 验证时间格式
  if (from && isNaN(fromDate!.getTime())) {
    throw new Error(`无效的起始时间格式: ${from}，请使用 ISO 格式或 YYYY-MM-DD 格式`);
  }
  if (to && isNaN(toDate!.getTime())) {
    throw new Error(`无效的结束时间格式: ${to}，请使用 ISO 格式或 YYYY-MM-DD 格式`);
  }

  // 查询记录
  const records = queryHistory(patientId, {
    historyPath,
    from: fromDate,
    to: toDate,
    limit,
  });

  // 输出结果
  if (format === 'json') {
    const jsonOutput = JSON.stringify(records, null, 2);
    if (output) {
      fs.writeFileSync(output, jsonOutput, 'utf-8');
      console.log(chalk.green(`历史记录已保存到: ${output}`));
    } else {
      console.log(jsonOutput);
    }
  } else {
    const tableOutput = formatHistoryTable(records, patientId);
    console.log(tableOutput);

    if (output) {
      fs.writeFileSync(output, tableOutput, 'utf-8');
      console.log(chalk.green(`\n历史记录已保存到: ${output}`));
    }
  }
}