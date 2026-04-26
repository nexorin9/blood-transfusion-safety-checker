/**
 * 输血安全规则核查系统 - 性能基准测试
 */

import { RuleEngine } from '../engine/ruleEngine';
import { TransfusionRequest, PatientRecord, BloodUsageRecord } from '../types';
import * as fs from 'fs';
import * as path from 'path';

interface BenchmarkResult {
  name: string;
  count: number;
  totalMs: number;
  avgMs: number;
  minMs: number;
  maxMs: number;
}

/**
 * 生成随机申请单
 */
function generateRandomRequest(index: number): TransfusionRequest {
  const aboTypes = ['A', 'B', 'AB', 'O'];
  const rhTypes = ['阳性', '阴性'];
  const bloodProducts = ['红细胞', '血浆', '血小板', '冷沉淀'];
  const urgencies = ['常规', '急诊', '危重'];
  const departments = ['内科', '外科', 'ICU', '急诊科', '血液科'];

  return {
    requestId: `REQ-${String(index).padStart(6, '0')}`,
    patientId: `P${String(index % 1000).padStart(4, '0')}`,
    aboType: aboTypes[Math.floor(Math.random() * aboTypes.length)],
    rhType: rhTypes[Math.floor(Math.random() * rhTypes.length)],
    bloodProductType: bloodProducts[Math.floor(Math.random() * bloodProducts.length)],
    volume: Math.floor(Math.random() * 10) + 1,
    requestTime: new Date().toISOString(),
    department: departments[Math.floor(Math.random() * departments.length)],
    urgency: urgencies[Math.floor(Math.random() * urgencies.length)],
    doctor: `医生${index % 50}`,
    crossMatchId: `CM${String(index).padStart(6, '0')}`,
  };
}

/**
 * 生成随机患者档案
 */
function generateRandomPatient(index: number): PatientRecord {
  const aboTypes = ['A', 'B', 'AB', 'O'];
  const rhTypes = ['阳性', '阴性'];
  const genders = ['男', '女'];

  return {
    patientId: `P${String(index % 1000).padStart(4, '0')}`,
    name: `患者${index}`,
    gender: genders[Math.floor(Math.random() * genders.length)],
    age: Math.floor(Math.random() * 70) + 10,
    aboType: aboTypes[Math.floor(Math.random() * aboTypes.length)],
    rhType: rhTypes[Math.floor(Math.random() * rhTypes.length)],
    ward: '内科病房',
    bedNumber: `${101 + (index % 50)}床`,
    diagnosis: '贫血待查',
    transfusionHistory: [],
    allergyHistory: [],
    infectiousHistory: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * 基准测试函数
 */
async function runBenchmark(
  name: string,
  count: number,
  fn: () => void
): Promise<BenchmarkResult> {
  const times: number[] = [];

  for (let i = 0; i < count; i++) {
    const start = Date.now();
    fn();
    times.push(Date.now() - start);
  }

  return {
    name,
    count,
    totalMs: times.reduce((a, b) => a + b, 0),
    avgMs: times.reduce((a, b) => a + b, 0) / count,
    minMs: Math.min(...times),
    maxMs: Math.max(...times),
  };
}

/**
 * 主测试函数
 */
async function main() {
  console.log('========================================');
  console.log('  输血安全规则核查系统 - 性能基准测试');
  console.log('========================================\n');

  // 初始化规则引擎
  const engine = new RuleEngine({ rulesPath: './rules' });
  engine.loadRules();

  // 生成测试数据
  const requestCount = 1000;
  const requests: TransfusionRequest[] = [];
  const patients: PatientRecord[] = [];

  console.log(`生成 ${requestCount} 条测试数据...`);
  for (let i = 0; i < requestCount; i++) {
    requests.push(generateRandomRequest(i));
    patients.push(generateRandomPatient(i));
  }
  console.log('生成完成\n');

  const results: BenchmarkResult[] = [];

  // 单次核查测试
  console.log('测试 1: 单次核查耗时');
  const singleResult = await runBenchmark('单次核查', 100, () => {
    const result = engine.evaluate(requests[0], patients[0], []);
  });
  results.push(singleResult);
  console.log(`  平均: ${singleResult.avgMs.toFixed(2)}ms`);
  console.log(`  最小: ${singleResult.minMs}ms`);
  console.log(`  最大: ${singleResult.maxMs}ms`);
  console.log(`  100次总耗时: ${singleResult.totalMs}ms\n`);

  // 批量100次测试
  console.log('测试 2: 批量100次核查');
  const batch100Result = await runBenchmark('批量100次', 10, () => {
    for (let i = 0; i < 100; i++) {
      engine.evaluate(requests[i], patients[i], []);
    }
  });
  results.push(batch100Result);
  console.log(`  平均每次: ${(batch100Result.totalMs / 100).toFixed(2)}ms`);
  console.log(`  100次总耗时: ${batch100Result.totalMs}ms\n`);

  // 批量1000次测试
  console.log('测试 3: 批量1000次核查');
  const batch1000Result = await runBenchmark('批量1000次', 5, () => {
    for (let i = 0; i < 1000; i++) {
      engine.evaluate(requests[i], patients[i], []);
    }
  });
  results.push(batch1000Result);
  console.log(`  平均每次: ${(batch1000Result.totalMs / 1000).toFixed(2)}ms`);
  console.log(`  1000次总耗时: ${batch1000Result.totalMs}ms\n`);

  // 输出性能报告
  console.log('========================================');
  console.log('  性能报告汇总');
  console.log('========================================');
  console.log(`\n规则数量: ${engine.getRules().length}`);
  console.log(`测试数据量: ${requestCount}\n`);

  console.log('| 测试项 | 次数 | 总耗时 | 平均耗时 | 最小 | 最大 |');
  console.log('|--------|------|--------|----------|------|------|');
  for (const r of results) {
    console.log(`| ${r.name} | ${r.count} | ${r.totalMs}ms | ${r.avgMs.toFixed(2)}ms | ${r.minMs}ms | ${r.maxMs}ms |`);
  }

  // 性能评估
  console.log('\n性能评估:');
  if (singleResult.avgMs < 100) {
    console.log('✅ 单次核查 < 100ms，性能优秀');
  } else if (singleResult.avgMs < 500) {
    console.log('⚠️ 单次核查 < 500ms，性能良好');
  } else {
    console.log('❌ 单次核查 >= 500ms，性能需优化');
  }

  // 保存报告
  const reportPath = path.join(__dirname, 'benchmark-report.json');
  fs.writeFileSync(reportPath, JSON.stringify({
    timestamp: new Date().toISOString(),
    ruleCount: engine.getRules().length,
    dataCount: requestCount,
    results,
  }, null, 2), 'utf-8');
  console.log(`\n报告已保存到: ${reportPath}`);
}

// 运行测试
main().catch(console.error);