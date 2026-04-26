/**
 * 输血安全规则核查系统 - CLI 主入口
 */

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import { RuleEngine, toConsoleString, toJSON } from '../engine/ruleEngine';
import { batchCheck } from './batchCheck';
import { interactiveMode } from './interactive';
import { scannerMode } from './scanner';
import inquirer from 'inquirer';
import { TransfusionRequest, PatientRecord, BloodUsageRecord } from '../types';
import { exportToCSV } from '../reports/csvExporter';
import { validateRuleFile, validateRulesDirectory, formatValidationResult, validationResultToJSON } from '../tools/ruleValidator';
import { interactiveGenerateRule, saveRuleToFile, printRulePreview, getTemplateTypes, getTemplateDescription } from '../tools/ruleTemplateGenerator';
import { performanceLog } from '../utils/performanceMonitor';
import { createRulesCommand } from './rulesManager';
import { AppError, DataLoadError, RuleParseError, formatError, enhanceDataLoadError, enhanceRuleParseError } from '../utils/errorHandler';
import { historyCommand } from './history';
import { runHealthCheck, formatHealthCheckResult, healthCheckResultToJSON } from '../tools/healthChecker';
import { queryLogs } from './logsQuery';
import { ConfigManager, DEFAULT_CONFIG } from '../config/configManager';

// 版本号
const VERSION = '1.0.0';

// 辅助函数：加载 CSV/JSON 数据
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

  // 检测分隔符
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

// 辅助函数：创建测试用请求对象
function createTestRequest(args: any): TransfusionRequest {
  const requestTime = args.requestTime || new Date().toISOString();

  return {
    requestId: args.requestId || `REQ-${Date.now()}`,
    patientId: args.patientId || args.patient || 'P001',
    aboType: args.aboType || args.abo || 'A',
    rhType: args.rhType || args.rh || '阳性',
    bloodProductType: args.bloodProductType || args.bloodProduct || '红细胞',
    volume: args.volume || 2,
    requestTime: requestTime,
    department: args.department || '内科',
    urgency: args.urgency || '常规',
    doctor: args.doctor || '张医生',
    reservationHours: args.reservationHours,
    crossMatchId: args.crossMatchId,
    approvalStatus: args.approvalStatus,
    approver: args.approver,
    notes: args.notes,
  };
}

// 辅助函数：创建测试用患者档案
function createTestPatient(args: any, history: BloodUsageRecord[] = []): PatientRecord {
  return {
    patientId: args.patientId || args.patient || 'P001',
    name: args.name || '张三',
    gender: args.gender || '男',
    age: args.age || 45,
    aboType: args.aboType || args.abo || 'A',
    rhType: args.rhType || args.rh || '阳性',
    ward: args.ward || '内科病房',
    bedNumber: args.bedNumber || '101床',
    diagnosis: args.diagnosis || '贫血',
    transfusionHistory: history.filter(h => h.patientId === (args.patientId || args.patient || 'P001')),
    allergyHistory: args.allergyHistory || [],
    infectiousHistory: args.infectiousHistory || [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

// 辅助函数：加载患者档案
function loadPatientRecord(patientPath: string, patientId: string): PatientRecord {
  const patients = loadDataFile<PatientRecord>(patientPath);
  const patient = patients.find(p => p.patientId === patientId);
  if (!patient) {
    throw new Error(`未找到患者档案: ${patientId}`);
  }
  return patient;
}

// 辅助函数：加载历史用血记录
function loadHistoryRecords(historyPath: string): BloodUsageRecord[] {
  return loadDataFile<BloodUsageRecord>(historyPath);
}

// 执行单条核查
async function performCheck(args: any): Promise<void> {
  const startTime = Date.now();

  try {
    // 初始化规则引擎
    const engine = new RuleEngine({
      rulesPath: args.rules || './rules',
      debugMode: args.verbose || false,
    });

    try {
      engine.loadRules();
    } catch (err) {
      const loadError = err instanceof Error
        ? enhanceRuleParseError(err, { filePath: args.rules || './rules' })
        : new RuleParseError('加载规则失败', { originalError: err as Error });
      console.error(chalk.red(`\n${formatError(loadError, args.verbose)}`));
      process.exit(1);
    }

    let request: TransfusionRequest;
    let patient: PatientRecord;
    let history: BloodUsageRecord[] = [];

    // 加载数据
    if (args.request && fs.existsSync(args.request)) {
      // 从文件加载申请单
      try {
        const requests = loadDataFile<TransfusionRequest>(args.request);
        if (requests.length === 0) {
          console.error(chalk.red('错误: 申请单文件为空'));
          process.exit(1);
        }
        request = requests[0];
      } catch (err) {
        const loadError = err instanceof Error
          ? enhanceDataLoadError(err, { filePath: args.request })
          : new DataLoadError('加载申请单失败', { filePath: args.request, originalError: err as Error });
        console.error(chalk.red(`\n${formatError(loadError, args.verbose)}`));
        process.exit(1);
      }
    } else {
      // 从命令行参数创建申请单
      request = createTestRequest(args);
    }

    if (args.patient && fs.existsSync(args.patient)) {
      try {
        patient = loadPatientRecord(args.patient, request.patientId);
      } catch (err) {
        const loadError = err instanceof Error
          ? enhanceDataLoadError(err, { filePath: args.patient })
          : new DataLoadError('加载患者档案失败', { filePath: args.patient, originalError: err as Error });
        console.error(chalk.red(`\n${formatError(loadError, args.verbose)}`));
        process.exit(1);
      }
    } else {
      // 从命令行参数或使用默认患者
      const historyPath = args.history || './data/sample-history.csv';
      if (fs.existsSync(historyPath)) {
        try {
          history = loadHistoryRecords(historyPath);
        } catch (err) {
          const loadError = err instanceof Error
            ? enhanceDataLoadError(err, { filePath: historyPath })
            : new DataLoadError('加载历史用血记录失败', { filePath: historyPath, originalError: err as Error });
          console.error(chalk.red(`\n${formatError(loadError, args.verbose)}`));
          process.exit(1);
        }
      }
      patient = createTestPatient(args, history);
    }

    if (args.history && fs.existsSync(args.history)) {
      try {
        history = loadHistoryRecords(args.history);
      } catch (err) {
        const loadError = err instanceof Error
          ? enhanceDataLoadError(err, { filePath: args.history })
          : new DataLoadError('加载历史用血记录失败', { filePath: args.history, originalError: err as Error });
        console.error(chalk.red(`\n${formatError(loadError, args.verbose)}`));
        process.exit(1);
      }
    }

    // 执行核查
    const result = await engine.evaluate(request, patient, history);

    // 添加耗时信息（使用规则引擎计算的值）
    const resultWithTiming = {
      ...result,
      elapsedMs: result.elapsedMs || (Date.now() - startTime),
    };

    // 性能日志输出（--verbose 模式）
    if (args.verbose) {
      performanceLog(resultWithTiming, resultWithTiming.elapsedMs, true);
    }

    // 输出结果
    if (args.format === 'csv') {
      // CSV 导出模式
      const csvPath = args.output || `./output/check-results-${Date.now()}.csv`;
      exportToCSV([resultWithTiming], csvPath);
      console.log(chalk.green(`CSV 报告已导出到: ${csvPath}`));
    } else if (args.format === 'json') {
      const output = JSON.stringify(toJSON(resultWithTiming), null, 2);

      if (args.output) {
        fs.writeFileSync(args.output, output, 'utf-8');
        console.log(chalk.green(`结果已保存到: ${args.output}`));
      } else {
        console.log(output);
      }
    } else {
      // 控制台输出
      const outputStr = toConsoleString(resultWithTiming);
      console.log(chalk.white(outputStr));

      if (args.output) {
        fs.writeFileSync(args.output, outputStr, 'utf-8');
        console.log(chalk.green(`\n结果已保存到: ${args.output}`));
      }
    }

    // 根据结果返回退出码
    process.exit(result.allPassed ? 0 : 1);

  } catch (error) {
    if (error instanceof AppError) {
      console.error(chalk.red(`\n${formatError(error, args.verbose)}`));
    } else {
      console.error(chalk.red(`\n错误: ${(error as Error).message}`));
      if (args.verbose) {
        console.error(error);
      }
    }
    process.exit(1);
  }
}

// 创建 CLI 程序
const program = new Command();

// 配置主命令
program
  .name('transfusion-check')
  .description('输血安全规则核查系统 - 读取输血申请单+患者档案+历史用血记录，用确定性规则引擎核查安全规则')
  .version(VERSION)
  .option('-r, --request <path>', '输血申请单文件路径 (CSV/TSV/JSON)')
  .option('-p, --patient <path>', '患者档案文件路径 (CSV/TSV/JSON)')
  .option('-H, --history <path>', '历史用血记录文件路径 (CSV/TSV/JSON)')
  .option('-R, --rules <path>', '规则配置文件路径')
  .option('-o, --output <path>', '输出文件路径')
  .option('-f, --format <type>', '输出格式 (console/json/csv)', 'console')
  .option('-v, --verbose', '显示详细调试信息')
  // 申请单字段选项
  .option('--request-id <id>', '申请单ID')
  .option('--patient-id <id>', '患者ID')
  .option('--abo <type>', 'ABO血型 (A/B/AB/O)')
  .option('--rh <type>', 'Rh血型 (阳性/阴性)')
  .option('--blood-product <type>', '血品类型 (红细胞/血浆/血小板/冷沉淀/全血)')
  .option('--volume <number>', '申请血量（单位）', parseInt)
  .option('--urgency <level>', '紧急程度 (常规/急诊/危重)')
  .option('--department <name>', '申请科室')
  .option('--doctor <name>', '申请医生')
  .option('--cross-match-id <id>', '交叉配血记录ID')
  .option('--request-time <time>', '申请时间 (ISO格式)')
  .option('--reservation-hours <hours>', '备血有效期（小时）', parseInt)
  .action(async (opts) => {
    await performCheck(opts);
  });

// 注册 batch 命令（批量文件核查）
const batchCommand = new Command('batch');
batchCommand
  .description('批量核查目录下所有输血申请单文件')
  .requiredOption('-i, --input <path>', '输入目录路径（包含 CSV/TSV 文件）')
  .option('-p, --patient <path>', '患者档案文件路径')
  .option('-H, --history <path>', '历史用血记录文件路径')
  .option('-R, --rules <path>', '规则配置文件路径')
  .option('-o, --output <path>', '输出文件路径')
  .option('-f, --format <type>', '输出格式 (console/json/csv)', 'console')
  .option('-P, --pattern <pattern>', '文件匹配模式', '**/*.csv')
  .option('-v, --verbose', '显示详细调试信息')
  .action(async (opts) => {
    try {
      await batchCheck({
        inputDir: opts.input,
        patientPath: opts.patient,
        historyPath: opts.history,
        rulesPath: opts.rules,
        outputPath: opts.output,
        format: opts.format,
        pattern: opts.pattern,
        verbose: opts.verbose,
      });
    } catch (error) {
      console.error(chalk.red(`\n错误: ${(error as Error).message}`));
      process.exit(1);
    }
  });

program.addCommand(batchCommand);

// 注册 interactive 命令（交互模式）
const interactiveCommand = new Command('interactive');
interactiveCommand
  .description('启动交互式核查模式，提示用户输入申请单信息')
  .action(async () => {
    await interactiveMode();
  });

program.addCommand(interactiveCommand);

// 注册 validate-rules 命令（规则验证）
const validateRulesCommand = new Command('validate-rules');
validateRulesCommand
  .description('验证规则文件的语法和完整性')
  .requiredOption('-p, --path <path>', '规则文件路径或规则目录路径')
  .option('-v, --verbose', '显示详细输出（包括警告和建议）')
  .option('-o, --output <path>', '将验证结果保存到 JSON 文件')
  .action(async (opts) => {
    try {
      let result;

      // 判断是文件还是目录
      const stats = fs.statSync(opts.path);
      if (stats.isDirectory()) {
        result = validateRulesDirectory(opts.path);
      } else {
        result = validateRuleFile(opts.path);
      }

      // 输出结果
      const outputStr = formatValidationResult(result, opts.verbose || false);

      if (opts.output) {
        // 输出到文件
        if (opts.output.endsWith('.json')) {
          const jsonOutput = JSON.stringify(validationResultToJSON(result), null, 2);
          fs.writeFileSync(opts.output, jsonOutput, 'utf-8');
          console.log(chalk.green(`验证结果已保存到: ${opts.output}`));
        } else {
          fs.writeFileSync(opts.output, outputStr, 'utf-8');
          console.log(chalk.green(`验证结果已保存到: ${opts.output}`));
        }
      } else {
        console.log(outputStr);
      }

      process.exit(result.valid ? 0 : 1);
    } catch (error) {
      console.error(chalk.red(`\n错误: ${(error as Error).message}`));
      if (opts.verbose) {
        console.error(error);
      }
      process.exit(1);
    }
  });

program.addCommand(validateRulesCommand);

// 辅助函数：确认保存
async function confirmSave(rule: any): Promise<boolean> {
  const { confirm } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'confirm',
      message: '是否确认保存此规则？',
      default: true,
    },
  ]);
  return confirm;
}

// 注册 generate-rule 命令（规则模板生成）
const generateRuleCommand = new Command('generate-rule');
generateRuleCommand
  .description('交互式生成规则模板')
  .option('-t, --type <type>', '规则模板类型 (volumeLimit/reservationExpiry/rhIsolation/emergencyApproval/crossMatch)')
  .option('-o, --output <path>', '输出文件路径', './rules/custom-rules.json')
  .option('-y, --yes', '跳过确认直接保存')
  .action(async (opts) => {
    try {
      // 如果指定了类型，非交互式生成
      if (opts.type) {
        const { generateTemplate } = await import('../tools/ruleTemplateGenerator');
        const types = getTemplateTypes();
        if (!types.includes(opts.type)) {
          console.error(chalk.red(`未知模板类型: ${opts.type}`));
          console.log(chalk.yellow(`可用类型: ${types.join(', ')}`));
          process.exit(1);
        }
        const rule = generateTemplate(opts.type, {});
        if (opts.yes || await confirmSave(rule)) {
          saveRuleToFile(rule, opts.output);
          console.log(chalk.green(`规则已保存到: ${opts.output}`));
        }
      } else {
        // 交互式生成
        const rule = await interactiveGenerateRule();
        if (rule) {
          printRulePreview(rule);
          const { confirm } = await inquirer.prompt([
            {
              type: 'confirm',
              name: 'confirm',
              message: '是否保存到文件？',
              default: true,
            },
          ]);
          if (confirm) {
            saveRuleToFile(rule, opts.output);
            console.log(chalk.green(`规则已保存到: ${opts.output}`));
          }
        }
      }
    } catch (error) {
      console.error(chalk.red(`\n错误: ${(error as Error).message}`));
      if (opts.verbose) {
        console.error(error);
      }
      process.exit(1);
    }
  });

program.addCommand(generateRuleCommand);

// 注册 list-templates 命令（列出可用模板）
const listTemplatesCommand = new Command('list-templates');
listTemplatesCommand
  .description('列出所有可用的规则模板')
  .action(() => {
    const types = getTemplateTypes();
    console.log(chalk.cyan('\n可用规则模板：\n'));
    for (const type of types) {
      const desc = getTemplateDescription(type);
      console.log(chalk.white(`  ${chalk.yellow(type)} - ${desc}`));
    }
    console.log();
  });

program.addCommand(listTemplatesCommand);

// 注册 scanner 命令（扫码模式）
const scannerCommand = new Command('scanner');
scannerCommand
  .description('启动扫码监听模式，等待条码扫描器输入')
  .option('-b, --beep', '拦截时鸣音提示', true)
  .option('-c, --color', '拦截时颜色提示', true)
  .option('-p, --pattern <regex>', '条码格式正则表达式')
  .action((opts) => {
    try {
      scannerMode({
        beepOnBlock: opts.beep,
        colorOnBlock: opts.color,
        barcodePattern: opts.pattern ? new RegExp(opts.pattern) : undefined,
      });
    } catch (error) {
      console.error(chalk.red(`\n错误: ${(error as Error).message}`));
      process.exit(1);
    }
  });

program.addCommand(scannerCommand);

// 注册 rules 命令（规则管理）
const rulesCommand = createRulesCommand();
program.addCommand(rulesCommand);

// 注册 history 命令（历史记录查询）
const historyCommandCLI = new Command('history');
historyCommandCLI
  .description('查询患者的历史用血记录')
  .option('-i, --pid <id>', '患者ID')
  .option('-H, --history <path>', '历史用血记录文件路径', './data/sample-history.csv')
  .option('--from <date>', '起始时间 (ISO格式或 YYYY-MM-DD)')
  .option('--to <date>', '结束时间 (ISO格式或 YYYY-MM-DD)')
  .option('-l, --limit <number>', '返回记录数量限制', parseInt, 10)
  .option('-m, --output-mode <type>', '输出格式 (table/json)', 'table')
  .option('-o, --output <path>', '输出文件路径')
  .action(async (opts) => {
    // 验证必填参数
    if (!opts.pid) {
      console.error(chalk.red('错误: 必须指定患者ID，使用 -i 或 --pid 选项'));
      console.error(chalk.yellow('例如: transfusion-check history -i P001'));
      process.exit(1);
    }
    try {
      await historyCommand({
        patientId: opts.pid,
        historyPath: opts.history,
        from: opts.from,
        to: opts.to,
        limit: opts.limit,
        format: opts.outputMode,
        output: opts.output,
      });
    } catch (error) {
      console.error(chalk.red(`\n错误: ${(error as Error).message}`));
      process.exit(1);
    }
  });

program.addCommand(historyCommandCLI);

// 注册 logs 命令（日志查询）
const logsCommand = new Command('logs');
logsCommand
  .description('查询和导出核查日志')
  .option('-d, --date <date>', '指定日期 (YYYY-MM-DD)')
  .option('--from <date>', '起始日期 (YYYY-MM-DD)')
  .option('--to <date>', '结束日期 (YYYY-MM-DD)')
  .option('-r, --request-id <id>', '申请单ID过滤')
  .option('-p, --patient-id <id>', '患者ID过滤')
  .option('-l, --level <level>', '日志级别过滤 (DEBUG/INFO/WARN/ERROR)')
  .option('--limit <number>', '返回记录数量限制', parseInt)
  .option('-o, --output <path>', '输出文件路径')
  .option('-f, --format <type>', '输出格式 (table/json/csv)', 'table')
  .option('--logs-dir <path>', '日志目录路径', './logs')
  .action(async (opts) => {
    try {
      await queryLogs({
        date: opts.date,
        from: opts.from,
        to: opts.to,
        requestId: opts.requestId,
        patientId: opts.patientId,
        level: opts.level as any,
        limit: opts.limit,
        output: opts.output,
        format: opts.format,
        logsDir: opts.logsDir,
      });
    } catch (error) {
      console.error(chalk.red(`\n错误: ${(error as Error).message}`));
      process.exit(1);
    }
  });

program.addCommand(logsCommand);

// 注册 doctor 命令（健康检查）
const doctorCommand = new Command('doctor');
doctorCommand
  .description('系统健康检查 - 检查配置文件、规则文件、数据文件是否正常')
  .option('-o, --output <path>', '将检查结果保存到 JSON 文件')
  .action((opts) => {
    try {
      const result = runHealthCheck();
      const outputStr = formatHealthCheckResult(result);

      if (opts.output) {
        const jsonOutput = JSON.stringify(healthCheckResultToJSON(result), null, 2);
        fs.writeFileSync(opts.output, jsonOutput, 'utf-8');
        console.log(chalk.green(`\n检查结果已保存到: ${opts.output}`));
      } else {
        console.log(outputStr);
      }

      // 根据结果返回退出码
      process.exit(result.overall === 'FAIL' ? 1 : 0);
    } catch (error) {
      console.error(chalk.red(`\n错误: ${(error as Error).message}`));
      process.exit(1);
    }
  });

program.addCommand(doctorCommand);

// 注册 init 命令（配置文件初始化）
const initCommand = new Command('init');
initCommand
  .description('初始化配置文件、规则文件、数据目录')
  .option('-y, --yes', '跳过确认直接初始化')
  .action(async (opts) => {
    try {
      // 确认初始化
      if (!opts.yes) {
        const { confirm } = await inquirer.prompt([
          {
            type: 'confirm',
            name: 'confirm',
            message: '这将创建默认配置文件、规则目录、数据目录，是否继续？',
            default: true,
          },
        ]);
        if (!confirm) {
          console.log(chalk.yellow('已取消初始化'));
          process.exit(0);
        }
      }

      const configManager = new ConfigManager();

      // 1. 创建配置目录结构
      const dirs = ['./config', './data', './rules', './logs', './output'];
      for (const dir of dirs) {
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
          console.log(chalk.green(`[初始化] 已创建目录: ${dir}`));
        } else {
          console.log(chalk.gray(`[初始化] 目录已存在: ${dir}`));
        }
      }

      // 2. 生成默认配置文件
      const configPath = './config.json';
      if (!fs.existsSync(configPath)) {
        const configContent = JSON.stringify(DEFAULT_CONFIG, null, 2);
        fs.writeFileSync(configPath, configContent, 'utf-8');
        console.log(chalk.green(`[初始化] 已生成配置文件: ${configPath}`));
      } else {
        console.log(chalk.gray(`[初始化] 配置文件已存在: ${configPath}`));
      }

      // 3. 复制默认规则文件
      const defaultRulesSrc = './rules/default-rules.json';
      const customRulesPath = './rules/custom-rules.json';
      if (!fs.existsSync(customRulesPath)) {
        if (fs.existsSync(defaultRulesSrc)) {
          const rulesContent = fs.readFileSync(defaultRulesSrc, 'utf-8');
          fs.writeFileSync(customRulesPath, rulesContent, 'utf-8');
          console.log(chalk.green(`[初始化] 已生成自定义规则文件: ${customRulesPath}`));
        }
      } else {
        console.log(chalk.gray(`[初始化] 自定义规则文件已存在: ${customRulesPath}`));
      }

      // 4. 生成示例数据文件（如果不存在）
      const sampleRequestsPath = './data/sample-requests-init.csv';
      if (!fs.existsSync(sampleRequestsPath)) {
        const sampleData = `申请单ID,患者ID,ABO血型,RH血型,血品类型,申请血量,申请时间,科室,紧急程度,申请医生,备血有效期,交叉配血ID
TR001,P001,A,阳性,红细胞,2,${new Date().toISOString().slice(0, 16).replace('T', ' ')},血液科,常规,张医生,24,
TR002,P002,O,阳性,血浆,400,${new Date().toISOString().slice(0, 16).replace('T', ' ')},ICU,危重,李医生,12,CM001
TR003,P003,B,阴性,红细胞,4,${new Date().toISOString().slice(0, 16).replace('T', ' ')},心外科,急诊,王医生,24,CM002`;
        fs.writeFileSync(sampleRequestsPath, '\ufeff' + sampleData, 'utf-8'); // UTF-8 BOM
        console.log(chalk.green(`[初始化] 已生成示例申请单: ${sampleRequestsPath}`));
      } else {
        console.log(chalk.gray(`[初始化] 示例申请单已存在: ${sampleRequestsPath}`));
      }

      // 5. 生成 .gitignore
      const gitignorePath = './.gitignore';
      const gitignoreContent = `# 依赖
node_modules/

# 环境配置
.env
.env.local
.env.*.local

# 日志
logs/
*.log

# 输出
output/

# 缓存
__pycache__/
*.pyc
.pytest_cache/
.mypy_cache/
.ruff_cache/

# 构建产物
dist/
build/
coverage/

# 运行时数据
*.tmp
*.temp
*.swp
*.swo

# IDE
.vscode/
.idea/

# 系统文件
.DS_Store
Thumbs.db

# 配置文件（敏感）
config.local.json

# 测试输出
test-output/
`;

      if (!fs.existsSync(gitignorePath)) {
        fs.writeFileSync(gitignorePath, gitignoreContent, 'utf-8');
        console.log(chalk.green(`[初始化] 已生成 .gitignore`));
      } else {
        console.log(chalk.gray(`[初始化] .gitignore 已存在`));
      }

      console.log(chalk.green('\n初始化完成！'));
      console.log(chalk.cyan('\n下一步操作：'));
      console.log('  1. 编辑 config.json 配置您的参数');
      console.log('  2. 编辑 rules/custom-rules.json 添加自定义规则');
      console.log('  3. 使用 transfusion-check doctor 检查系统健康');
      console.log('  4. 使用 transfusion-check --request <file> 运行首次核查\n');

    } catch (error) {
      console.error(chalk.red(`\n初始化失败: ${(error as Error).message}`));
      if (opts.verbose) {
        console.error(error);
      }
      process.exit(1);
    }
  });

program.addCommand(initCommand);

// 执行
program.parse(process.argv);

// 如果没有传入参数，显示帮助
if (process.argv.length === 2) {
  program.help();
}
