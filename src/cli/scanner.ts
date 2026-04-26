/**
 * 扫码输入模式
 * 读取条码扫描器输入（通过 stdin），解析申请单号/患者ID，自动触发核查
 */

import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import chalk from 'chalk';
import { RuleEngine, toConsoleString } from '../engine/ruleEngine';
import { TransfusionRequest, PatientRecord, BloodUsageRecord } from '../types';

// 条码格式正则（可配置）
// 格式：BLD-XXXXXX（申请单）、PAT-XXXXXX（患者），XXXXXX为6位数字字母组合
const DEFAULT_BARCODE_PATTERN = /^([A-Z]{3})-([A-Z0-9]{6})$/;
// 简化格式：直接输入申请单号或患者ID（如 TR001、P001）
const SIMPLE_PATTERN = /^([A-Z]{1,6}[0-9]{0,6})$/;

// 颜色控制码
const COLORS = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
};

// 鸣音控制码
const BEEP = '\x07';

export interface ScannerConfig {
  // 条码格式正则（可配置）
  barcodePattern?: RegExp;
  // 自动鸣音
  beepOnBlock?: boolean;
  // 颜色提示
  colorOnBlock?: boolean;
}

// CSV字段名常量（中文表头）
const FIELD_MAP = {
  requestId: '申请单ID',
  patientId: '患者ID',
  aboType: 'ABO血型',
  rhType: 'RH血型',
  bloodProductType: '血品类型',
  volume: '申请血量',
  requestTime: '申请时间',
  department: '科室',
  urgency: '紧急程度',
  doctor: '申请医生',
  crossMatchId: '交叉配血ID',
  approvalStatus: '审批状态',
  reservationHours: '备血有效期',
  name: '姓名',
  gender: '性别',
  age: '年龄',
  ward: '科室/病区',
  diagnosis: '诊断',
  usageId: '用血记录ID',
  usageTime: '用血时间',
  bloodType: '血型',
  usageVolume: '用血量',
};

/**
 * 从文件加载数据（CSV/TSV/JSON）
 */
function loadDataFile(filePath: string): any[] {
  if (!fs.existsSync(filePath)) {
    return [];
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.json') {
    return JSON.parse(content);
  }

  // CSV/TSV 解析
  const lines = content.trim().split('\n');
  if (lines.length < 2) {
    return [];
  }

  const firstLine = lines[0];
  const delimiter = firstLine.includes('\t') ? '\t' : ',';

  const headers = firstLine.split(delimiter).map(h => h.trim());
  const results: any[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(delimiter).map(v => v.trim());
    const obj: any = {};
    headers.forEach((header, index) => {
      let value: any = values[index] || '';
      // 类型转换
      if (header === '申请血量' || header === '备血有效期' || header === '用血量') {
        value = parseInt(value, 10) || 0;
      } else if (header === '年龄') {
        value = parseInt(value, 10) || 0;
      } else if (header === '申请时间' || header === '用血时间') {
        value = value ? new Date(value).toISOString() : new Date().toISOString();
      }
      obj[header] = value;
    });
    results.push(obj);
  }

  return results;
}

/**
 * 解析条码格式
 * 支持格式：
 * - BLD-XXXXXX -> 申请单ID
 * - PAT-XXXXXX -> 患者ID
 * - TR001, P001 -> 直接作为申请单ID
 * - XXXXXX -> 自动识别（优先作为申请单ID）
 */
export function parseBarcode(barcode: string, config: ScannerConfig = {}): { type: 'request' | 'patient' | 'unknown'; id: string } | null {
  const pattern = config.barcodePattern || DEFAULT_BARCODE_PATTERN;

  // 去除首尾空白
  const trimmed = barcode.trim();

  // 如果为空，不处理
  if (!trimmed) {
    return null;
  }

  // 尝试匹配标准格式 BLD-XXXXXX 或 PAT-XXXXXX
  const match = trimmed.match(pattern);
  if (match) {
    const prefix = match[1].toUpperCase();
    const id = match[2].toUpperCase();

    if (prefix === 'BLD') {
      return { type: 'request', id };
    } else if (prefix === 'PAT') {
      return { type: 'patient', id };
    }
  }

  // 尝试简化格式（如 TR001, P001）
  const simpleMatch = trimmed.match(SIMPLE_PATTERN);
  if (simpleMatch) {
    const id = trimmed.toUpperCase();
    // 如果以 P 开头，视为患者ID
    if (id.startsWith('P') && id.length >= 4) {
      return { type: 'patient', id };
    }
    // 其他情况视为申请单ID
    return { type: 'request', id };
  }

  return null;
}

/**
 * 执行鸣音
 */
function beep(): void {
  process.stdout.write(BEEP);
}

/**
 * 打印带颜色的提示到终端
 */
function printColorPrompt(message: string, color: string): void {
  process.stdout.write(`${color}${message}${COLORS.reset}\n`);
}

/**
 * 扫码核查处理
 */
export async function handleBarcodeCheck(
  barcode: string,
  engine: RuleEngine,
  config: ScannerConfig = {}
): Promise<void> {
  const parsed = parseBarcode(barcode, config);

  if (!parsed) {
    console.log(chalk.yellow(`[扫码] 无法解析条码: ${barcode}`));
    return;
  }

  console.log(chalk.cyan(`\n[扫码] 检测到${parsed.type === 'request' ? '申请单' : '患者'}: ${parsed.id}`));

  try {
    const requestPath = './data/sample-requests.csv';
    const patientPath = './data/sample-patients.csv';
    const historyPath = './data/sample-history.csv';

    // 使用原始数据格式加载
    const rawRequests = loadDataFile(requestPath);
    const rawPatients = loadDataFile(patientPath);
    const rawHistory = loadDataFile(historyPath);

    let request: any = null;
    let patient: any = null;
    let history: any[] = [];

    if (parsed.type === 'request') {
      // 加载申请单
      request = rawRequests.find((r: any) => r[FIELD_MAP.requestId] === parsed.id || r[FIELD_MAP.requestId]?.endsWith(parsed.id));

      if (!request) {
        console.log(chalk.yellow(`[扫码] 未找到申请单 ${parsed.id}，使用模拟数据`));
        request = {
          [FIELD_MAP.requestId]: parsed.id,
          [FIELD_MAP.patientId]: 'P001',
          [FIELD_MAP.aboType]: 'A',
          [FIELD_MAP.rhType]: '阳性',
          [FIELD_MAP.bloodProductType]: '红细胞',
          [FIELD_MAP.volume]: 2,
          [FIELD_MAP.requestTime]: new Date().toISOString(),
          [FIELD_MAP.department]: '内科',
          [FIELD_MAP.urgency]: '常规',
          [FIELD_MAP.doctor]: '测试医生',
          [FIELD_MAP.crossMatchId]: 'CM001',
          [FIELD_MAP.approvalStatus]: 'approved',
          [FIELD_MAP.reservationHours]: 12,
        };
      }

      // 加载患者信息
      patient = rawPatients.find((p: any) => p[FIELD_MAP.patientId] === request[FIELD_MAP.patientId]);

      if (!patient && request[FIELD_MAP.patientId]) {
        const now = new Date().toISOString();
        patient = {
          [FIELD_MAP.patientId]: request[FIELD_MAP.patientId],
          [FIELD_MAP.name]: '测试患者',
          [FIELD_MAP.aboType]: request[FIELD_MAP.aboType],
          [FIELD_MAP.rhType]: request[FIELD_MAP.rhType],
          [FIELD_MAP.gender]: '男',
          [FIELD_MAP.age]: 45,
          [FIELD_MAP.ward]: '内科',
          [FIELD_MAP.diagnosis]: '测试诊断',
          createdAt: now,
          updatedAt: now,
        };
      }

      // 加载历史记录
      if (patient) {
        history = rawHistory.filter((h: any) => h[FIELD_MAP.patientId] === patient[FIELD_MAP.patientId]);
      }
    } else {
      // 患者ID模式
      patient = rawPatients.find((p: any) => p[FIELD_MAP.patientId] === parsed.id || p[FIELD_MAP.patientId]?.endsWith(parsed.id));

      if (!patient) {
        console.log(chalk.yellow(`[扫码] 未找到患者 ${parsed.id}`));
        return;
      }

      // 加载历史记录
      history = rawHistory.filter((h: any) => h[FIELD_MAP.patientId] === parsed.id);

      // 创建默认申请单
      request = {
        [FIELD_MAP.requestId]: `BLD-${parsed.id}`,
        [FIELD_MAP.patientId]: parsed.id,
        [FIELD_MAP.aboType]: patient[FIELD_MAP.aboType],
        [FIELD_MAP.rhType]: patient[FIELD_MAP.rhType],
        [FIELD_MAP.bloodProductType]: '红细胞',
        [FIELD_MAP.volume]: 2,
        [FIELD_MAP.requestTime]: new Date().toISOString(),
        [FIELD_MAP.department]: '内科',
        [FIELD_MAP.urgency]: '常规',
        [FIELD_MAP.doctor]: '测试医生',
        [FIELD_MAP.crossMatchId]: 'CM001',
        [FIELD_MAP.approvalStatus]: 'approved',
        [FIELD_MAP.reservationHours]: 12,
      };
    }

    if (!request || !patient) {
      console.log(chalk.red(`[扫码] 数据加载失败`));
      return;
    }

    // 转换为引擎期望的数据格式
    const normalizedRequest: TransfusionRequest = {
      requestId: request[FIELD_MAP.requestId] || request.requestId || parsed.id,
      patientId: request[FIELD_MAP.patientId] || request.patientId,
      aboType: request[FIELD_MAP.aboType] || request.aboType || 'A',
      rhType: request[FIELD_MAP.rhType] || request.rhType || '阳性',
      bloodProductType: request[FIELD_MAP.bloodProductType] || request.bloodProductType || '红细胞',
      volume: request[FIELD_MAP.volume] || request.volume || 2,
      requestTime: request[FIELD_MAP.requestTime] || request.requestTime || new Date().toISOString(),
      department: request[FIELD_MAP.department] || request.department || '内科',
      urgency: request[FIELD_MAP.urgency] || request.urgency || '常规',
      doctor: request[FIELD_MAP.doctor] || request.doctor || '测试医生',
      crossMatchId: request[FIELD_MAP.crossMatchId] || request.crossMatchId || '',
      approvalStatus: request[FIELD_MAP.approvalStatus] || request.approvalStatus || 'approved',
      reservationHours: request[FIELD_MAP.reservationHours] || request.reservationHours || 24,
    };

    const normalizedPatient: PatientRecord = {
      patientId: patient[FIELD_MAP.patientId] || patient.patientId || parsed.id,
      name: patient[FIELD_MAP.name] || patient.name || '测试患者',
      aboType: patient[FIELD_MAP.aboType] || patient.aboType || 'A',
      rhType: patient[FIELD_MAP.rhType] || patient.rhType || '阳性',
      gender: patient[FIELD_MAP.gender] || patient.gender || '男',
      age: patient[FIELD_MAP.age] || patient.age || 45,
      ward: patient[FIELD_MAP.ward] || patient.ward || '内科',
      diagnosis: patient[FIELD_MAP.diagnosis] || patient.diagnosis || '测试诊断',
      transfusionHistory: [],
      createdAt: patient.createdAt || new Date().toISOString(),
      updatedAt: patient.updatedAt || new Date().toISOString(),
    };

    const normalizedHistory: BloodUsageRecord[] = history.map((h: any) => ({
      recordId: h[FIELD_MAP.usageId] || h.recordId || h.usageId || '',
      patientId: h[FIELD_MAP.patientId] || h.patientId || parsed.id,
      requestId: h.requestId || '',
      bloodProductType: h[FIELD_MAP.bloodProductType] || h.bloodProductType || '红细胞',
      volume: h[FIELD_MAP.usageVolume] || h.volume || 0,
      usageTime: h[FIELD_MAP.usageTime] || h.usageTime || new Date().toISOString(),
      department: h.department || '内科',
      performer: h.performer || '测试医生',
    }));

    // 执行核查
    const result = await engine.evaluate(normalizedRequest, normalizedPatient, normalizedHistory);

    // 输出结果
    const outputStr = toConsoleString(result);
    console.log(chalk.white(outputStr));

    // 拦截时鸣音+颜色提示
    if (!result.allPassed) {
      if (config.beepOnBlock !== false) {
        beep();
        setTimeout(() => beep(), 200);
        setTimeout(() => beep(), 400);
      }
      if (config.colorOnBlock !== false) {
        printColorPrompt(`\n[警告] 申请单 ${normalizedRequest.requestId} 核查拦截！`, COLORS.red);
      }
    } else {
      if (config.beepOnBlock !== false) {
        beep();
      }
    }

  } catch (error) {
    console.error(chalk.red(`[扫码] 核查失败: ${(error as Error).message}`));
  }
}

/**
 * 启动扫码监听模式
 */
export function scannerMode(config: ScannerConfig = {}): void {
  console.log(chalk.cyan(`
╔════════════════════════════════════════════════════════════╗
║           输血安全规则核查 - 扫码模式                      ║
╚════════════════════════════════════════════════════════════╝
  等待条码扫描...
  支持格式：BLD-XXXXXX（申请单）、PAT-XXXXXX（患者）
  按 Ctrl+C 退出
`));

  // 初始化规则引擎
  const engine = new RuleEngine({
    rulesPath: './rules',
    debugMode: false,
  });
  engine.loadRules();

  let buffer = '';

  // 监听数据输入
  process.stdin.setEncoding('utf8');

  process.stdin.on('data', (chunk: string) => {
    for (const char of chunk) {
      if (char === '\n' || char === '\r') {
        // 换行符触发处理
        if (buffer.trim()) {
          handleBarcodeCheck(buffer, engine, config).catch(console.error);
        }
        buffer = '';
      } else if (char === '\x03') {
        // Ctrl+C
        console.log(chalk.yellow('\n[扫码] 退出扫码模式'));
        process.exit(0);
      } else {
        buffer += char;
      }
    }
  });

  // 监听关闭
  process.stdin.on('close', () => {
    if (buffer.trim()) {
      handleBarcodeCheck(buffer, engine, config).catch(console.error);
    }
    console.log(chalk.yellow('\n[扫码] 标准输入关闭'));
    process.exit(0);
  });
}
