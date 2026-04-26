/**
 * 输血安全规则核查系统 - 统计摘要模块
 * 统计当日/周/月核查通过率、各规则拦截次数、平均响应时间
 */

import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import { OverallCheckResult, StatsSummary, statsSummaryToJSON } from '../types/result';
import { SeverityLevel } from '../types/rule';
import { severityLabels } from '../i18n';

/**
 * 收集统计信息
 * @param results 核查结果数组
 * @returns 统计摘要
 */
export function collectStats(results: OverallCheckResult[]): StatsSummary {
  const totalCount = results.length;

  if (totalCount === 0) {
    return {
      totalCount: 0,
      passedCount: 0,
      blockedCount: 0,
      passRate: 0,
      ruleBlockCount: {},
      severityCount: {
        [SeverityLevel.INFO]: 0,
        [SeverityLevel.WARNING]: 0,
        [SeverityLevel.BLOCKING]: 0,
        [SeverityLevel.CRITICAL]: 0,
      },
    };
  }

  // 计算通过/拦截数量
  let passedCount = 0;
  let blockedCount = 0;

  // 各规则拦截次数统计
  const ruleBlockCount: Record<string, number> = {};

  // 严重级别统计
  const severityCount: Record<SeverityLevel, number> = {
    [SeverityLevel.INFO]: 0,
    [SeverityLevel.WARNING]: 0,
    [SeverityLevel.BLOCKING]: 0,
    [SeverityLevel.CRITICAL]: 0,
  };

  // 响应时间统计
  let totalResponseTime = 0;
  let maxResponseTime = 0;
  let responseTimeCount = 0;

  for (const result of results) {
    if (result.allPassed) {
      passedCount++;
    } else {
      blockedCount++;
    }

    // 遍历每条规则的核查结果
    for (const checkResult of result.results) {
      if (!checkResult.passed) {
        // 统计拦截次数
        const ruleKey = `${checkResult.ruleId}: ${checkResult.ruleName}`;
        ruleBlockCount[ruleKey] = (ruleBlockCount[ruleKey] || 0) + 1;

        // 统计严重级别
        if (checkResult.severity) {
          severityCount[checkResult.severity]++;
        }
      }
    }

    // 统计响应时间
    if (result.elapsedMs !== undefined && result.elapsedMs > 0) {
      totalResponseTime += result.elapsedMs;
      maxResponseTime = Math.max(maxResponseTime, result.elapsedMs);
      responseTimeCount++;
    }
  }

  // 计算通过率
  const passRate = totalCount > 0 ? (passedCount / totalCount) * 100 : 0;

  // 计算平均响应时间
  const avgResponseTimeMs = responseTimeCount > 0
    ? Math.round(totalResponseTime / responseTimeCount)
    : undefined;

  return {
    totalCount,
    passedCount,
    blockedCount,
    passRate: Math.round(passRate * 10) / 10, // 保留一位小数
    ruleBlockCount,
    severityCount,
    avgResponseTimeMs,
    maxResponseTimeMs: maxResponseTime > 0 ? maxResponseTime : undefined,
  };
}

/**
 * 将统计摘要格式化为控制台输出
 * @param stats 统计摘要
 * @param title 标题（可选）
 */
export function statsToConsoleString(stats: StatsSummary, title?: string): string {
  const lines: string[] = [];

  if (title) {
    lines.push(chalk.bold.cyan(`\n=== ${title} ===`));
  } else {
    lines.push(chalk.bold.cyan('\n=== 核查统计摘要 ==='));
  }

  lines.push('');
  lines.push(`  ${chalk.bold('总核查数:')} ${chalk.bold(stats.totalCount)}`);
  lines.push(`  ${chalk.green('✓ 通过数:')} ${chalk.green(stats.passedCount)}`);
  lines.push(`  ${chalk.red('✗ 拦截数:')} ${chalk.red(stats.blockedCount)}`);
  lines.push(`  ${chalk.blue('通过率:')} ${stats.passRate}%`);
  lines.push('');

  // 响应时间统计
  if (stats.avgResponseTimeMs !== undefined) {
    lines.push(chalk.gray('--- 性能统计 ---'));
    lines.push(`  ${chalk.gray('平均响应时间:')} ${stats.avgResponseTimeMs}ms`);
    if (stats.maxResponseTimeMs !== undefined) {
      lines.push(`  ${chalk.gray('最长响应时间:')} ${stats.maxResponseTimeMs}ms`);
    }
    lines.push('');
  }

  const severityColors: Record<SeverityLevel, chalk.Chalk> = {
    [SeverityLevel.CRITICAL]: chalk.red,
    [SeverityLevel.BLOCKING]: chalk.red,
    [SeverityLevel.WARNING]: chalk.yellow,
    [SeverityLevel.INFO]: chalk.blue,
  };

  const hasSeverityData = Object.values(stats.severityCount).some(v => v > 0);
  if (hasSeverityData) {
    lines.push(chalk.gray('--- 严重级别分布 ---'));
    for (const [severity, count] of Object.entries(stats.severityCount)) {
      if (count > 0) {
        const color = severityColors[severity as SeverityLevel] || chalk.gray;
        lines.push(`  ${color(`${severityLabels[severity as SeverityLevel]}: ${count}`)}`);
      }
    }
    lines.push('');
  }

  // 规则拦截排名
  const sortedRules = Object.entries(stats.ruleBlockCount)
    .sort((a, b) => b[1] - a[1]);

  if (sortedRules.length > 0) {
    lines.push(chalk.gray('--- 拦截规则排名（Top 10）---'));
    for (let i = 0; i < Math.min(sortedRules.length, 10); i++) {
      const [rule, count] = sortedRules[i];
      const bar = '█'.repeat(Math.min(count, 20));
      lines.push(`  ${chalk.yellow(bar)} ${chalk.bold(count)}次  ${rule}`);
    }
  }

  return lines.join('\n');
}

/**
 * 将统计摘要输出到控制台
 * @param stats 统计摘要
 * @param title 标题（可选）
 */
export function printStatsConsole(stats: StatsSummary, title?: string): void {
  console.log(statsToConsoleString(stats, title));
}

/**
 * 将统计摘要保存为 JSON 文件
 * @param stats 统计摘要
 * @param outputPath 输出文件路径
 */
export function saveStatsToJSON(stats: StatsSummary, outputPath: string): void {
  // 确保输出目录存在
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const jsonObj = statsSummaryToJSON(stats);
  fs.writeFileSync(outputPath, JSON.stringify(jsonObj, null, 2), 'utf-8');
}

/**
 * 生成统计报告（包含更多详细信息）
 * @param stats 统计摘要
 * @returns 完整统计报告字符串
 */
export function generateStatsReport(stats: StatsSummary): string {
  const lines: string[] = [];

  lines.push('='.repeat(60));
  lines.push('           输血安全规则核查统计报告');
  lines.push('='.repeat(60));
  lines.push('');
  lines.push(`生成时间: ${new Date().toLocaleString('zh-CN')}`);
  lines.push('');

  lines.push('--- 基本统计 ---');
  lines.push(`总核查数:     ${stats.totalCount}`);
  lines.push(`通过数:       ${stats.passedCount}`);
  lines.push(`拦截数:       ${stats.blockedCount}`);
  lines.push(`通过率:       ${stats.passRate}%`);
  lines.push('');

  if (stats.avgResponseTimeMs !== undefined) {
    lines.push('--- 性能统计 ---');
    lines.push(`平均响应时间: ${stats.avgResponseTimeMs}ms`);
    if (stats.maxResponseTimeMs !== undefined) {
      lines.push(`最长响应时间: ${stats.maxResponseTimeMs}ms`);
    }
    lines.push('');
  }

  const hasSeverityData = Object.values(stats.severityCount).some(v => v > 0);
  if (hasSeverityData) {
    lines.push('--- 严重级别分布 ---');
    for (const [severity, count] of Object.entries(stats.severityCount)) {
      if (count > 0) {
        lines.push(`${severityLabels[severity as SeverityLevel]}: ${count}`);
      }
    }
    lines.push('');
  }

  const sortedRules = Object.entries(stats.ruleBlockCount)
    .sort((a, b) => b[1] - a[1]);

  if (sortedRules.length > 0) {
    lines.push('--- 拦截规则排名 ---');
    for (let i = 0; i < sortedRules.length; i++) {
      const [rule, count] = sortedRules[i];
      lines.push(`${i + 1}. [${count}次] ${rule}`);
    }
  }

  lines.push('');
  lines.push('='.repeat(60));

  return lines.join('\n');
}

/**
 * 统计摘要收集器类
 */
export class StatsCollector {
  private results: OverallCheckResult[] = [];

  /**
   * 添加核查结果
   */
  public addResult(result: OverallCheckResult): void {
    this.results.push(result);
  }

  /**
   * 添加多个核查结果
   */
  public addResults(results: OverallCheckResult[]): void {
    this.results.push(...results);
  }

  /**
   * 获取当前统计摘要
   */
  public getStats(): StatsSummary {
    return collectStats(this.results);
  }

  /**
   * 输出到控制台
   */
  public printStats(title?: string): void {
    printStatsConsole(this.getStats(), title);
  }

  /**
   * 保存到 JSON 文件
   */
  public saveToJSON(outputPath: string): void {
    saveStatsToJSON(this.getStats(), outputPath);
  }

  /**
   * 生成完整报告
   */
  public generateReport(): string {
    return generateStatsReport(this.getStats());
  }

  /**
   * 清空已收集的结果
   */
  public clear(): void {
    this.results = [];
  }

  /**
   * 获取已收集的结果数量
   */
  public getCount(): number {
    return this.results.length;
  }
}

export default StatsCollector;