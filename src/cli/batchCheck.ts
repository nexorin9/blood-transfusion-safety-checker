/**
 * 批量文件核查模块
 */

import * as fs from 'fs';
import * as path from 'path';
import { glob } from 'glob';
import chalk from 'chalk';
import { RuleEngine, OverallCheckResult, toConsoleString, toJSON } from '../engine/ruleEngine';
import { TransfusionRequest, PatientRecord, BloodUsageRecord } from '../types';
import { StatsSummary } from '../types/result';
import { exportToCSV } from '../reports/csvExporter';

/**
 * 从文件加载数据
 */
function loadDataFile<T>(filePath: string): T[] {
  if (!fs.existsSync(filePath)) {
    throw new Error(`文件不存在: ${filePath}`);
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.json') {
    return JSON.parse(content);
  }

  // CSV/TSV 解析
  const lines = content.trim().split(/\r?\n/);
  if (lines.length < 2) {
    throw new Error(`文件格式错误或数据为空: ${filePath}`);
  }

  const firstLine = lines[0];
  const delimiter = firstLine.includes('\t') ? '\t' : ',';

  const headers = firstLine.split(delimiter).map(h => h.trim());

  // 中文字段名到英文字段名的映射
  const fieldMapping: Record<string, string> = {
    '申请单ID': 'requestId',
    '患者ID': 'patientId',
    'ABO血型': 'aboType',
    'RH血型': 'rhType',
    '血品类型': 'bloodProductType',
    '申请血量': 'volume',
    '用血量': 'volume',
    '申请时间': 'requestTime',
    '用血时间': 'usageTime',
    '科室': 'department',
    '紧急程度': 'urgency',
    '申请医生': 'doctor',
    '备血有效期': 'reservationHours',
    '交叉配血ID': 'crossMatchId',
    '姓名': 'name',
    '性别': 'gender',
    '年龄': 'age',
    '病区': 'ward',
    '床号': 'bedNumber',
    '诊断': 'diagnosis',
    '记录ID': 'recordId',
    '血袋编号': 'bloodBagNumber',
    '执行人': 'performer',
    '不良反应': 'adverseReaction',
    '输血开始时间': 'transfusionStartTime',
    '输血结束时间': 'transfusionEndTime',
  };

  const results: T[] = [];

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const values = line.split(delimiter).map(v => v.trim());
    const obj: any = {};
    headers.forEach((header, index) => {
      let value: any = values[index] || '';
      // 应用字段映射
      const mappedField = fieldMapping[header] || header;
      // 类型转换
      if (mappedField === 'volume' || mappedField === 'reservationHours' || mappedField === 'age') {
        value = parseInt(value, 10) || 0;
      } else if (mappedField === 'requestTime' || mappedField === 'usageTime' || mappedField === 'transfusionStartTime' || mappedField === 'transfusionEndTime') {
        value = value ? new Date(value).toISOString() : new Date().toISOString();
      } else if (mappedField === 'adverseReaction') {
        value = value === '是' || value === 'true' || value === '1' || value === '有';
      }
      obj[mappedField] = value;
    });
    results.push(obj as T);
  }

  return results;
}

/**
 * 批量核查选项
 */
export interface BatchCheckOptions {
  inputDir: string;
  pattern?: string;
  patientPath?: string;
  historyPath?: string;
  rulesPath?: string;
  outputPath?: string;
  format?: 'console' | 'json' | 'csv';
  verbose?: boolean;
}

/**
 * 批量核查结果
 */
export interface BatchCheckResult {
  totalFiles: number;
  totalRequests: number;
  passedRequests: number;
  blockedRequests: number;
  results: OverallCheckResult[];
  summary: StatsSummary;
  elapsedMs: number;
}

/**
 * 执行批量文件核查
 */
export async function batchCheck(options: BatchCheckOptions): Promise<BatchCheckResult> {
  const startTime = Date.now();

  // 查找所有匹配的文件
  const pattern = options.pattern || '**/*.csv';
  const files = await glob(pattern, {
    cwd: options.inputDir,
    absolute: true,
  });

  if (files.length === 0) {
    throw new Error(`在 ${options.inputDir} 中未找到匹配 ${pattern} 的文件`);
  }

  console.log(chalk.cyan(`\n找到 ${files.length} 个数据文件\n`));

  // 初始化规则引擎
  const engine = new RuleEngine({
    rulesPath: options.rulesPath || './rules',
    debugMode: options.verbose || false,
  });
  engine.loadRules();

  // 加载患者档案（如果指定）
  let patients: PatientRecord[] = [];
  if (options.patientPath && fs.existsSync(options.patientPath)) {
    patients = loadDataFile<PatientRecord>(options.patientPath);
  }

  // 加载历史用血记录
  let history: BloodUsageRecord[] = [];
  if (options.historyPath && fs.existsSync(options.historyPath)) {
    history = loadDataFile<BloodUsageRecord>(options.historyPath);
  }

  const allResults: OverallCheckResult[] = [];
  let totalRequests = 0;
  let passedRequests = 0;
  let blockedRequests = 0;

  // 逐个处理文件
  for (const file of files) {
    console.log(chalk.blue(`处理文件: ${path.basename(file)}`));

    try {
      const requests = loadDataFile<TransfusionRequest>(file);

      for (const request of requests) {
        totalRequests++;

        // 获取患者档案
        let patient: PatientRecord;
        if (patients.length > 0) {
          const found = patients.find(p => p.patientId === request.patientId);
          if (found) {
            patient = found;
          } else {
            // 创建默认患者档案
            patient = createDefaultPatient(request.patientId);
          }
        } else {
          patient = createDefaultPatient(request.patientId);
        }

        // 执行核查
        const result = await engine.evaluate(request, patient, history);
        allResults.push(result);

        if (result.allPassed) {
          passedRequests++;
        } else {
          blockedRequests++;
        }
      }
    } catch (error) {
      console.error(chalk.red(`  处理文件失败: ${(error as Error).message}`));
    }
  }

  const elapsedMs = Date.now() - startTime;

  // 生成统计摘要
  const summary = generateSummary(allResults, elapsedMs);

  // 输出汇总报告（只有console模式才输出，json模式不输出）
  if (options.format !== 'json') {
    printSummary(summary);
  } else {
    // json模式下输出摘要
    console.log(JSON.stringify(summary, null, 2));
  }

// 保存结果（如果指定输出路径）
  if (options.outputPath) {
    if (options.format === 'csv') {
      // CSV 导出模式
      exportToCSV(allResults, options.outputPath);
      console.log(chalk.green(`\nCSV 报告已导出到: ${options.outputPath}`));
    } else {
      let outputContent: string;
      if (options.format === 'json') {
        outputContent = JSON.stringify(toJSONBatch(allResults), null, 2);
      } else {
        outputContent = toConsoleBatch(allResults);
      }
      fs.writeFileSync(options.outputPath, outputContent, 'utf-8');
      console.log(chalk.green(`\n结果已保存到: ${options.outputPath}`));
    }
  }

  return {
    totalFiles: files.length,
    totalRequests,
    passedRequests,
    blockedRequests,
    results: allResults,
    summary,
    elapsedMs,
  };
}

/**
 * 创建默认患者档案
 */
function createDefaultPatient(patientId: string): PatientRecord {
  return {
    patientId,
    name: '未知',
    gender: '未知',
    age: 0,
    aboType: 'A',
    rhType: '阳性',
    ward: '未知',
    diagnosis: '未知',
    transfusionHistory: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * 生成统计摘要
 */
function generateSummary(results: OverallCheckResult[], elapsedMs: number): StatsSummary {
  const totalCount = results.length;
  const passedCount = results.filter(r => r.allPassed).length;
  const blockedCount = totalCount - passedCount;
  const passRate = totalCount > 0 ? (passedCount / totalCount) * 100 : 0;

  // 各规则拦截次数统计
  const ruleBlockCount: Record<string, number> = {};
  const severityCount: Record<string, number> = {};

  for (const result of results) {
    for (const check of result.results) {
      if (!check.passed) {
        if (check.ruleId) {
          ruleBlockCount[check.ruleId] = (ruleBlockCount[check.ruleId] || 0) + 1;
        }
        if (check.severity) {
          severityCount[check.severity] = (severityCount[check.severity] || 0) + 1;
        }
      }
    }
  }

  return {
    totalCount,
    passedCount,
    blockedCount,
    passRate,
    ruleBlockCount,
    severityCount,
    avgResponseTimeMs: totalCount > 0 ? elapsedMs / totalCount : 0,
    maxResponseTimeMs: elapsedMs,
  };
}

/**
 * 输出汇总报告到控制台
 */
function printSummary(summary: StatsSummary): void {
  const border = '═'.repeat(60);

  console.log(`\n${border}`);
  console.log('  批量核查汇总报告');
  console.log(border);

  const passRateStr = summary.passRate.toFixed(1) + '%';
  const passRateColor = summary.passRate >= 80 ? chalk.green(passRateStr) : summary.passRate >= 60 ? chalk.yellow(passRateStr) : chalk.red(passRateStr);

  console.log(`\n  总核查申请单数: ${chalk.white(summary.totalCount)}`);
  console.log(`  通过数: ${chalk.green(summary.passedCount)}`);
  console.log(`  拦截数: ${chalk.red(summary.blockedCount)}`);
  console.log(`  通过率: ${passRateColor}`);

  console.log(`\n  性能统计:`);
  console.log(`    平均响应时间: ${(summary.avgResponseTimeMs || 0).toFixed(2)}ms`);
  console.log(`    总耗时: ${summary.maxResponseTimeMs}ms`);

  // 各规则拦截统计
  const ruleEntries = Object.entries(summary.ruleBlockCount);
  if (ruleEntries.length > 0) {
    console.log(`\n  各规则拦截统计:`);
    // 按拦截次数排序
    ruleEntries
      .sort((a, b) => b[1] - a[1])
      .forEach(([ruleId, count]) => {
        console.log(`    ${ruleId}: ${chalk.red(count)} 次拦截`);
      });
  }

  // 严重级别统计
  const severityEntries = Object.entries(summary.severityCount);
  if (severityEntries.length > 0) {
    console.log(`\n  严重级别统计:`);
    severityEntries.forEach(([severity, count]) => {
      const color = severity === 'CRITICAL' ? chalk.red :
                   severity === 'BLOCKING' ? chalk.yellow : chalk.blue;
      console.log(`    ${severity}: ${color(count)} 次`);
    });
  }

  console.log(`\n${border}`);
}

/**
 * 将批量结果转换为控制台输出字符串
 */
function toConsoleBatch(results: OverallCheckResult[]): string {
  const lines: string[] = [];
  for (const result of results) {
    lines.push(toConsoleString(result));
    lines.push('');
  }
  return lines.join('\n');
}

/**
 * 将批量结果转换为JSON
 */
function toJSONBatch(results: OverallCheckResult[]): object {
  return {
    totalCount: results.length,
    results: results.map(r => toJSON(r)),
    generatedAt: new Date().toISOString(),
  };
}