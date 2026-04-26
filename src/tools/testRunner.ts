/**
 * 测试运行器
 * 运行所有集成测试案例，验证规则引擎功能
 */

import * as path from 'path';
import { RuleEngine } from '../engine/ruleEngine';
import { TransfusionRequestLoader, PatientRecordLoader, BloodUsageRecordLoader } from '../loaders/csvLoader';
import { TransfusionRequest, PatientRecord, BloodUsageRecord } from '../types';

// 测试配置
const TEST_DATA_DIR = path.join(__dirname, '../../data/test-cases');
const TEST_PATIENTS_FILE = path.join(TEST_DATA_DIR, 'test-patients.csv');
const TEST_HISTORY_FILE = path.join(TEST_DATA_DIR, 'test-history.csv');
const EXPECTED_RESULTS_FILE = path.join(TEST_DATA_DIR, 'expected-results.json');

// 预期结果接口
interface TestCase {
  testId: string;
  description: string;
  requestId: string;
  patientId: string;
  expectedPass: boolean;
  expectedBlockedCount: number;
  expectedRules?: string[];
  expectedWarnings?: string[];
  notes: string;
}

interface ExpectedResults {
  testCases: TestCase[];
}

// 单个测试结果
interface TestResult {
  testId: string;
  description: string;
  passed: boolean;
  actualPass: boolean;
  actualBlockedCount: number;
  actualWarningCount: number;
  ruleResults: string[];
  expectedPass: boolean;
  expectedBlockedCount: number;
  errors: string[];
  warnings: string[];
}

// 测试统计
interface TestStats {
  total: number;
  passed: number;
  failed: number;
  passRate: string;
}

/**
 * 运行单个测试案例
 */
async function runTestCase(
  testCase: TestCase,
  requests: TransfusionRequest[],
  patients: PatientRecord[],
  history: BloodUsageRecord[],
  engine: RuleEngine
): Promise<TestResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const ruleResults: string[] = [];

  // 找到对应的申请单和患者
  const request = requests.find(r => r.requestId === testCase.requestId);
  const patient = patients.find(p => p.patientId === testCase.patientId);

  if (!request) {
    errors.push(`找不到申请单: ${testCase.requestId}`);
  }
  if (!patient) {
    errors.push(`找不到患者: ${testCase.patientId}`);
  }

  if (!request || !patient) {
    return {
      testId: testCase.testId,
      description: testCase.description,
      passed: false,
      actualPass: false,
      actualBlockedCount: 0,
      actualWarningCount: 0,
      ruleResults: [],
      expectedPass: testCase.expectedPass,
      expectedBlockedCount: testCase.expectedBlockedCount,
      errors,
      warnings: []
    };
  }

  // 运行规则引擎
  const result = await engine.evaluate(request, patient, history);

  // 收集规则触发结果
  for (const r of result.results) {
    ruleResults.push(`${r.ruleId}:${r.ruleName} (passed=${r.passed}, severity=${r.severity})`);
    if (!r.passed && r.blockedReason) {
      warnings.push(r.blockedReason);
    }
  }

  // 对比预期结果
  if (result.allPassed !== testCase.expectedPass) {
    errors.push(`预期通过状态=${testCase.expectedPass}, 实际=${result.allPassed}`);
  }

  if (result.blockedCount !== testCase.expectedBlockedCount) {
    errors.push(`预期拦截数=${testCase.expectedBlockedCount}, 实际=${result.blockedCount}`);
  }

  // 检查预期规则是否被触发
  if (testCase.expectedRules) {
    const actualRuleIds = result.results.map(r => r.ruleId);
    for (const expectedRule of testCase.expectedRules) {
      if (!actualRuleIds.includes(expectedRule)) {
        errors.push(`预期触发规则 ${expectedRule} 但未触发`);
      }
    }
  }

  return {
    testId: testCase.testId,
    description: testCase.description,
    passed: errors.length === 0,
    actualPass: result.allPassed,
    actualBlockedCount: result.blockedCount,
    actualWarningCount: result.warningCount,
    ruleResults,
    expectedPass: testCase.expectedPass,
    expectedBlockedCount: testCase.expectedBlockedCount,
    errors,
    warnings
  };
}

/**
 * 运行所有测试
 */
async function runAllTests(): Promise<{ results: TestResult[]; stats: TestStats }> {
  console.log('='.repeat(70));
  console.log('  输血安全规则引擎 - 集成测试运行器');
  console.log('='.repeat(70));
  console.log('');

  // 初始化加载器
  const requestLoader = new TransfusionRequestLoader();
  const patientLoader = new PatientRecordLoader();
  const historyLoader = new BloodUsageRecordLoader();

  // 加载测试数据
  console.log('加载测试数据...');
  console.log(`  - 申请单目录: ${TEST_DATA_DIR}`);
  console.log(`  - 患者档案: ${TEST_PATIENTS_FILE}`);
  console.log(`  - 历史记录: ${TEST_HISTORY_FILE}`);
  console.log('');

  // 加载患者档案和历史记录
  const patients = patientLoader.loadFromFile(TEST_PATIENTS_FILE);
  const history = historyLoader.loadFromFile(TEST_HISTORY_FILE);

  console.log(`已加载: ${patients.length} 名患者, ${history.length} 条历史记录`);
  console.log('');

  // 加载预期结果
  const expectedResults: ExpectedResults = require(EXPECTED_RESULTS_FILE);

  // 初始化规则引擎
  const engine = new RuleEngine();
  engine.loadRules();

  console.log(`已加载 ${engine.getRules().length} 条规则`);
  console.log('');
  console.log('-'.repeat(70));
  console.log('开始测试...');
  console.log('-'.repeat(70));
  console.log('');

  const results: TestResult[] = [];
  let passedCount = 0;
  let failedCount = 0;

  // 遍历所有测试案例
  for (const testCase of expectedResults.testCases) {
    // 加载该案例的申请单
    const requestFile = path.join(TEST_DATA_DIR, `${testCase.testId}.csv`);
    let requests: TransfusionRequest[] = [];

    try {
      requests = requestLoader.loadFromFile(requestFile);
    } catch (err) {
      console.log(`[SKIP] ${testCase.testId}: 申请单文件不存在 - ${requestFile}`);
      continue;
    }

    // 运行测试
    const result = await runTestCase(testCase, requests, patients, history, engine);
    results.push(result);

    // 输出结果
    const statusIcon = result.passed ? '✓' : '✗';
    const statusText = result.passed ? 'PASS' : 'FAIL';

    console.log(`[${statusIcon}] ${testCase.testId}: ${statusText}`);
    console.log(`    描述: ${testCase.description}`);

    if (result.errors.length > 0) {
      for (const error of result.errors) {
        console.log(`    ✗ 错误: ${error}`);
      }
    }

    if (result.warnings.length > 0) {
      for (const warning of result.warnings) {
        console.log(`    ! 警告: ${warning}`);
      }
    }

    console.log(`    预期: 通过=${result.expectedPass}, 拦截数=${result.expectedBlockedCount}`);
    console.log(`    实际: 通过=${result.actualPass}, 拦截数=${result.actualBlockedCount}`);

    if (result.ruleResults.length > 0) {
      console.log(`    触发规则:`);
      for (const rule of result.ruleResults) {
        console.log(`      - ${rule}`);
      }
    }

    console.log('');

    if (result.passed) {
      passedCount++;
    } else {
      failedCount++;
    }
  }

  // 计算统计
  const stats: TestStats = {
    total: results.length,
    passed: passedCount,
    failed: failedCount,
    passRate: results.length > 0 ? ((passedCount / results.length) * 100).toFixed(1) + '%' : '0%'
  };

  return { results, stats };
}

/**
 * 输出测试报告
 */
function printReport(stats: TestStats, results: TestResult[]): void {
  console.log('');
  console.log('='.repeat(70));
  console.log('  测试报告');
  console.log('='.repeat(70));
  console.log('');
  console.log(`总计: ${stats.total} 个测试案例`);
  console.log(`通过: ${stats.passed} 个`);
  console.log(`失败: ${stats.failed} 个`);
  console.log(`通过率: ${stats.passRate}`);
  console.log('');

  if (stats.failed > 0) {
    console.log('-'.repeat(70));
    console.log('失败详情:');
    console.log('-'.repeat(70));

    for (const result of results) {
      if (!result.passed) {
        console.log(`\n[${result.testId}] ${result.description}`);
        for (const error of result.errors) {
          console.log(`  错误: ${error}`);
        }
      }
    }
  }

  console.log('');
  console.log('='.repeat(70));
  console.log(`测试完成时间: ${new Date().toLocaleString('zh-CN')}`);
  console.log('='.repeat(70));
}

/**
 * 保存测试报告到文件
 */
function saveReport(stats: TestStats, results: TestResult[]): void {
  const reportPath = path.join(TEST_DATA_DIR, '../test-report.json');

  const report = {
    generatedAt: new Date().toISOString(),
    stats,
    results: results.map(r => ({
      testId: r.testId,
      description: r.description,
      passed: r.passed,
      expectedPass: r.expectedPass,
      expectedBlockedCount: r.expectedBlockedCount,
      actualPass: r.actualPass,
      actualBlockedCount: r.actualBlockedCount,
      actualWarningCount: r.actualWarningCount,
      ruleResults: r.ruleResults,
      errors: r.errors,
      warnings: r.warnings
    }))
  };

  const fs = require('fs');
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf-8');
  console.log(`测试报告已保存到: ${reportPath}`);
}

// 主函数
async function main() {
  try {
    const { results, stats } = await runAllTests();
    printReport(stats, results);
    saveReport(stats, results);

    // 返回退出码
    process.exit(stats.failed > 0 ? 1 : 0);
  } catch (error) {
    console.error('测试执行失败:', error);
    process.exit(1);
  }
}

// 运行
main().catch(console.error);
