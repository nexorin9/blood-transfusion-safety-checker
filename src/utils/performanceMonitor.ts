/**
 * 性能监控模块
 * 记录每次核查的耗时，支持性能报告生成
 */

import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import { OverallCheckResult } from '../engine/ruleEngine';

// 性能记录接口
export interface PerformanceRecord {
  requestId: string;
  patientId: string;
  elapsedMs: number;
  ruleCount: number;
  timestamp: Date;
  allPassed: boolean;
}

// 性能统计接口
export interface PerformanceStats {
  totalChecks: number;
  passedChecks: number;
  failedChecks: number;
  passRate: number;
  avgElapsedMs: number;
  minElapsedMs: number;
  maxElapsedMs: number;
  totalElapsedMs: number;
  records: PerformanceRecord[];
}

// 性能监控器类
export class PerformanceMonitor {
  private records: PerformanceRecord[] = [];
  private enabled: boolean = false;

  constructor(enabled: boolean = false) {
    this.enabled = enabled;
  }

  /**
   * 启用/禁用性能监控
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /**
   * 记录一次核查的性能数据
   */
  record(result: OverallCheckResult, elapsedMs: number): void {
    if (!this.enabled) return;

    const record: PerformanceRecord = {
      requestId: result.requestId,
      patientId: result.patientId,
      elapsedMs,
      ruleCount: result.results.length,
      timestamp: new Date(),
      allPassed: result.allPassed,
    };

    this.records.push(record);
  }

  /**
   * 获取所有记录
   */
  getRecords(): PerformanceRecord[] {
    return [...this.records];
  }

  /**
   * 计算性能统计
   */
  calculateStats(): PerformanceStats {
    if (this.records.length === 0) {
      return {
        totalChecks: 0,
        passedChecks: 0,
        failedChecks: 0,
        passRate: 0,
        avgElapsedMs: 0,
        minElapsedMs: 0,
        maxElapsedMs: 0,
        totalElapsedMs: 0,
        records: [],
      };
    }

    const elapsedTimes = this.records.map(r => r.elapsedMs);
    const passedChecks = this.records.filter(r => r.allPassed).length;

    return {
      totalChecks: this.records.length,
      passedChecks,
      failedChecks: this.records.length - passedChecks,
      passRate: Math.round((passedChecks / this.records.length) * 100 * 100) / 100,
      avgElapsedMs: Math.round((elapsedTimes.reduce((a, b) => a + b, 0) / elapsedTimes.length) * 100) / 100,
      minElapsedMs: Math.min(...elapsedTimes),
      maxElapsedMs: Math.max(...elapsedTimes),
      totalElapsedMs: elapsedTimes.reduce((a, b) => a + b, 0),
      records: [...this.records],
    };
  }

  /**
   * 格式化性能报告为控制台输出
   */
  formatReport(stats: PerformanceStats): string {
    const lines: string[] = [];
    const border = '═'.repeat(60);

    lines.push(`\n${border}`);
    lines.push(`  性能监控报告`);
    lines.push(`  生成时间: ${new Date().toLocaleString('zh-CN')}`);
    lines.push(border);

    lines.push(`\n  核查统计:`);
    lines.push(`    总核查次数: ${stats.totalChecks}`);
    lines.push(`    通过次数:   ${chalk.green(stats.passedChecks)}`);
    lines.push(`    拦截次数:   ${chalk.red(stats.failedChecks)}`);
    lines.push(`    通过率:     ${stats.passRate}%`);

    lines.push(`\n  性能统计:`);
    lines.push(`    总耗时:     ${stats.totalElapsedMs} ms`);
    lines.push(`    平均耗时:   ${stats.avgElapsedMs} ms`);
    lines.push(`    最快耗时:   ${chalk.green(stats.minElapsedMs + ' ms')}`);
    lines.push(`    最慢耗时:   ${chalk.yellow(stats.maxElapsedMs + ' ms')}`);

    // 性能评级
    lines.push(`\n  性能评级:`);
    if (stats.avgElapsedMs < 50) {
      lines.push(`    ${chalk.green('● 优秀')} - 平均耗时 < 50ms`);
    } else if (stats.avgElapsedMs < 100) {
      lines.push(`    ${chalk.cyan('● 良好')} - 平均耗时 < 100ms`);
    } else if (stats.avgElapsedMs < 200) {
      lines.push(`    ${chalk.yellow('● 一般')} - 平均耗时 < 200ms`);
    } else {
      lines.push(`    ${chalk.red('● 需优化')} - 平均耗时 >= 200ms`);
    }

    lines.push(border);

    return lines.join('\n');
  }

  /**
   * 打印性能报告到控制台
   */
  printReport(): void {
    const stats = this.calculateStats();
    console.log(this.formatReport(stats));
  }

  /**
   * 保存性能记录到文件
   */
  saveToFile(filePath: string): void {
    const stats = this.calculateStats();
    const dir = path.dirname(filePath);

    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const data = {
      generatedAt: new Date().toISOString(),
      stats,
      records: this.records.map(r => ({
        ...r,
        timestamp: r.timestamp.toISOString(),
      })),
    };

    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  }

  /**
   * 从文件加载性能记录
   */
  loadFromFile(filePath: string): boolean {
    if (!fs.existsSync(filePath)) {
      return false;
    }

    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const data = JSON.parse(content);

      if (data.records && Array.isArray(data.records)) {
        this.records = data.records.map((r: any) => ({
          ...r,
          timestamp: new Date(r.timestamp),
        }));
        return true;
      }
    } catch {
      // 加载失败
    }

    return false;
  }

  /**
   * 清除所有记录
   */
  clear(): void {
    this.records = [];
  }

  /**
   * 获取记录数量
   */
  getCount(): number {
    return this.records.length;
  }
}

// 全局性能监控器实例
let globalMonitor: PerformanceMonitor | null = null;

/**
 * 获取全局性能监控器
 */
export function getGlobalMonitor(): PerformanceMonitor {
  if (!globalMonitor) {
    globalMonitor = new PerformanceMonitor(true);
  }
  return globalMonitor;
}

/**
 * 创建性能监控器
 */
export function createPerformanceMonitor(enabled: boolean = true): PerformanceMonitor {
  return new PerformanceMonitor(enabled);
}

/**
 * 格式化单次核查的耗时信息
 */
export function formatPerformanceInfo(result: OverallCheckResult, elapsedMs: number): string {
  const lines: string[] = [];

  lines.push(chalk.cyan(`  [性能] 核查耗时: ${elapsedMs} ms`));
  lines.push(chalk.gray(`  [性能] 规则数量: ${result.results.length}`));
  lines.push(chalk.gray(`  [性能] 结果: ${result.allPassed ? '通过' : '拦截'}`));

  if (elapsedMs > 100) {
    lines.push(chalk.yellow(`  [警告] 核查耗时超过 100ms，可能需要优化`));
  }

  return lines.join('\n');
}

/**
 * 性能日志记录
 */
export function performanceLog(result: OverallCheckResult, elapsedMs: number, verbose: boolean = false): void {
  if (!verbose) return;

  console.log(chalk.cyan(`\n[性能监控] 申请单: ${result.requestId}`));
  console.log(`  耗时: ${chalk.yellow(elapsedMs + ' ms')}`);
  console.log(`  规则数: ${result.results.length}`);
  console.log(`  结果: ${result.allPassed ? chalk.green('通过') : chalk.red('拦截')}`);

  if (elapsedMs > 100) {
    console.log(chalk.yellow(`  [注意] 耗时较长 (>100ms)`));
  }
}
