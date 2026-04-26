/**
 * 输血安全规则核查系统 - 健康检查模块
 * 检查系统配置、数据文件、规则文件是否正常
 */

import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import { validateRuleFile, validateRulesDirectory } from './ruleValidator';
import { RULE_ENGINE_VERSION, RULE_SCHEMA_VERSION } from '../types/rule';

// Node.js 最低版本要求
const MIN_NODE_VERSION = 14;

/**
 * 健康检查项接口
 */
export interface HealthCheckItem {
  name: string;
  status: 'PASS' | 'WARN' | 'FAIL';
  message: string;
  details?: string[];
  suggestion?: string;
}

/**
 * 健康检查结果
 */
export interface HealthCheckResult {
  overall: 'PASS' | 'WARN' | 'FAIL';
  items: HealthCheckItem[];
  summary: {
    pass: number;
    warn: number;
    fail: number;
  };
  timestamp: string;
}

/**
 * 检查 Node.js 版本
 */
function checkNodeVersion(): HealthCheckItem {
  const version = process.version;
  const match = version.match(/^v(\d+)\./);
  const majorVersion = match ? parseInt(match[1], 10) : 0;

  if (majorVersion >= MIN_NODE_VERSION) {
    return {
      name: 'Node.js 版本',
      status: 'PASS',
      message: `Node.js ${version} (要求 >=${MIN_NODE_VERSION}.0.0)`,
    };
  } else {
    return {
      name: 'Node.js 版本',
      status: 'FAIL',
      message: `Node.js ${version} 不满足要求 (最低需要 ${MIN_NODE_VERSION}.0.0)`,
      suggestion: '请升级 Node.js 到最新 LTS 版本',
    };
  }
}

/**
 * 检查配置文件
 */
function checkConfigFile(): HealthCheckItem {
  const configPaths = [
    './config/config.default.json',
    './config/config.json',
  ];

  for (const configPath of configPaths) {
    if (fs.existsSync(configPath)) {
      try {
        const content = fs.readFileSync(configPath, 'utf-8');
        const config = JSON.parse(content);
        const issues: string[] = [];

        // 检查必要的配置项
        if (!config.rulesPath && !config.rules) {
          issues.push('缺少 rulesPath 或 rules 配置');
        }
        if (!config.dataPath && !config.data) {
          issues.push('缺少 dataPath 或 data 配置');
        }

        if (issues.length > 0) {
          return {
            name: '配置文件',
            status: 'WARN',
            message: `配置文件存在但缺少部分配置项: ${configPath}`,
            details: issues,
            suggestion: '请检查配置文件是否包含必要的 rulesPath 和 dataPath',
          };
        }

        return {
          name: '配置文件',
          status: 'PASS',
          message: `配置文件正常: ${configPath}`,
        };
      } catch (e) {
        return {
          name: '配置文件',
          status: 'FAIL',
          message: `配置文件存在但无法读取: ${configPath}`,
          suggestion: '请检查配置文件格式是否为有效的 JSON',
        };
      }
    }
  }

  return {
    name: '配置文件',
    status: 'WARN',
    message: '未找到配置文件 (config/config.json 或 config/config.default.json)',
    suggestion: '运行 "transfusion-check init" 初始化配置文件',
  };
}

/**
 * 检查规则文件
 */
function checkRuleFiles(): HealthCheckItem {
  const rulesDir = './rules';

  if (!fs.existsSync(rulesDir)) {
    return {
      name: '规则文件',
      status: 'FAIL',
      message: '规则目录不存在: ./rules',
      suggestion: '运行 "transfusion-check init" 初始化规则文件',
    };
  }

  const files = fs.readdirSync(rulesDir);
  const jsonFiles = files.filter(f => f.endsWith('.json'));

  if (jsonFiles.length === 0) {
    return {
      name: '规则文件',
      status: 'FAIL',
      message: '规则目录为空: ./rules',
      suggestion: '在 rules/ 目录下放置规则 JSON 文件',
    };
  }

  // 验证每个规则文件
  const allErrors: string[] = [];
  const allWarnings: string[] = [];

  for (const file of jsonFiles) {
    const filePath = path.join(rulesDir, file);
    const result = validateRuleFile(filePath);

    for (const err of result.errors) {
      allErrors.push(`[${file}] ${err.message}`);
    }
    for (const warn of result.warnings) {
      allWarnings.push(`[${file}] ${warn.message}`);
    }
  }

  if (allErrors.length > 0) {
    const remainingCount = allErrors.length - 5;
    const suggestionText = remainingCount > 0
      ? `还有 ${remainingCount} 个错误未显示，请运行 "transfusion-check validate-rules --path ./rules" 查看全部`
      : '请运行 "transfusion-check validate-rules --path ./rules" 查看详细错误';
    return {
      name: '规则文件',
      status: 'FAIL',
      message: `规则文件验证失败 (${allErrors.length} 个错误)`,
      details: allErrors.slice(0, 5), // 只显示前5个错误
      suggestion: suggestionText,
    };
  }

  if (allWarnings.length > 0) {
    return {
      name: '规则文件',
      status: 'WARN',
      message: `规则文件验证通过但有 ${allWarnings.length} 个警告`,
      details: allWarnings.slice(0, 3),
      suggestion: '建议运行 "transfusion-check validate-rules --path ./rules --verbose" 查看详细警告',
    };
  }

  return {
    name: '规则文件',
    status: 'PASS',
    message: `规则文件验证通过 (${jsonFiles.length} 个文件)`,
  };
}

/**
 * 检查数据文件格式
 */
function checkDataFiles(): HealthCheckItem {
  const dataDir = './data';
  const dataFiles = [
    { name: '输血申请单', path: './data/sample-requests.csv', required: false },
    { name: '患者档案', path: './data/sample-patients.csv', required: false },
    { name: '历史用血记录', path: './data/sample-history.csv', required: false },
  ];

  const results: string[] = [];
  let failCount = 0;
  let warnCount = 0;

  for (const file of dataFiles) {
    if (!fs.existsSync(file.path)) {
      if (file.required) {
        results.push(`[FAIL] ${file.name}: 文件不存在 (${file.path})`);
        failCount++;
      } else {
        results.push(`[WARN] ${file.name}: 文件不存在 (${file.path})`);
        warnCount++;
      }
      continue;
    }

    try {
      const content = fs.readFileSync(file.path, 'utf-8');
      const lines = content.trim().split('\n');

      if (lines.length < 2) {
        results.push(`[FAIL] ${file.name}: 文件为空或格式错误`);
        failCount++;
        continue;
      }

      // 检测分隔符
      const firstLine = lines[0];
      const delimiter = firstLine.includes('\t') ? '\t' : ',';
      const headers = firstLine.split(delimiter).map(h => h.trim());

      if (headers.length < 2) {
        results.push(`[FAIL] ${file.name}: 列数不足`);
        failCount++;
        continue;
      }

      results.push(`[PASS] ${file.name}: ${lines.length - 1} 条记录`);
    } catch (e) {
      results.push(`[FAIL] ${file.name}: 无法读取文件`);
      failCount++;
    }
  }

  if (failCount > 0) {
    return {
      name: '数据文件',
      status: 'FAIL',
      message: `${failCount} 个数据文件存在问题`,
      details: results,
      suggestion: '请检查数据文件格式（CSV/TSV）并确保文件存在',
    };
  }

  if (warnCount > 0) {
    return {
      name: '数据文件',
      status: 'WARN',
      message: `${warnCount} 个数据文件缺失（不影响运行）`,
      details: results,
    };
  }

  return {
    name: '数据文件',
    status: 'PASS',
    message: '所有数据文件正常',
    details: results,
  };
}

/**
 * 检查目录结构
 */
function checkDirectoryStructure(): HealthCheckItem {
  const requiredDirs = ['./src', './rules', './data'];
  const optionalDirs = ['./logs', './output', './config'];
  const missingDirs: string[] = [];
  const existingDirs: string[] = [];

  for (const dir of requiredDirs) {
    if (!fs.existsSync(dir)) {
      missingDirs.push(dir);
    } else {
      existingDirs.push(dir);
    }
  }

  if (missingDirs.length > 0) {
    return {
      name: '目录结构',
      status: 'FAIL',
      message: `缺少必要目录: ${missingDirs.join(', ')}`,
      suggestion: '请确保项目目录结构完整',
    };
  }

  return {
    name: '目录结构',
    status: 'PASS',
    message: `目录结构完整`,
    details: existingDirs,
  };
}

/**
 * 检查版本兼容性
 */
function checkVersionCompatibility(): HealthCheckItem {
  const warnings: string[] = [];

  // 检查规则 schema 版本与引擎版本的兼容性
  const rulesDir = './rules';
  if (fs.existsSync(rulesDir)) {
    const files = fs.readdirSync(rulesDir).filter(f => f.endsWith('.json'));
    for (const file of files) {
      const filePath = path.join(rulesDir, file);
      try {
        const content = fs.readFileSync(filePath, 'utf-8');
        const data = JSON.parse(content);

        // 检查规则集版本
        if (data.version && data.version !== RULE_SCHEMA_VERSION) {
          warnings.push(`[${file}] 规则集版本 ${data.version} 与引擎版本 ${RULE_ENGINE_VERSION} 不匹配`);
        }

        // 检查单规则的版本
        if (data.ruleId && data.version && data.version !== RULE_SCHEMA_VERSION) {
          warnings.push(`[${file}] 规则版本 ${data.version} 与引擎版本 ${RULE_ENGINE_VERSION} 不匹配`);
        }
      } catch {
        // 忽略无法解析的文件
      }
    }
  }

  if (warnings.length > 0) {
    return {
      name: '版本兼容性',
      status: 'WARN',
      message: '检测到版本兼容性问题',
      details: warnings,
      suggestion: '建议将规则文件版本更新到最新',
    };
  }

  return {
    name: '版本兼容性',
    status: 'PASS',
    message: `版本兼容 (引擎: ${RULE_ENGINE_VERSION}, Schema: ${RULE_SCHEMA_VERSION})`,
  };
}

/**
 * 运行全部健康检查
 */
export function runHealthCheck(): HealthCheckResult {
  const items: HealthCheckItem[] = [];
  const timestamp = new Date().toISOString();

  // 执行各项检查
  items.push(checkNodeVersion());
  items.push(checkDirectoryStructure());
  items.push(checkConfigFile());
  items.push(checkRuleFiles());
  items.push(checkDataFiles());
  items.push(checkVersionCompatibility());

  // 计算汇总
  const summary = {
    pass: items.filter(i => i.status === 'PASS').length,
    warn: items.filter(i => i.status === 'WARN').length,
    fail: items.filter(i => i.status === 'FAIL').length,
  };

  // 确定整体状态
  let overall: 'PASS' | 'WARN' | 'FAIL' = 'PASS';
  if (summary.fail > 0) {
    overall = 'FAIL';
  } else if (summary.warn > 0) {
    overall = 'WARN';
  }

  return {
    overall,
    items,
    summary,
    timestamp,
  };
}

/**
 * 格式化健康检查结果为控制台输出
 */
export function formatHealthCheckResult(result: HealthCheckResult): string {
  const lines: string[] = [];

  // 标题
  lines.push(chalk.cyan('═══════════════════════════════════════════'));
  lines.push(chalk.cyan('        输血安全规则核查系统 - 健康检查'));
  lines.push(chalk.cyan('═══════════════════════════════════════════'));
  lines.push('');

  // 状态图标
  const statusIcon = {
    PASS: chalk.green('✓'),
    WARN: chalk.yellow('⚠'),
    FAIL: chalk.red('✗'),
  };

  const statusColor = {
    PASS: chalk.green,
    WARN: chalk.yellow,
    FAIL: chalk.red,
  };

  // 各项检查结果
  for (const item of result.items) {
    const icon = statusIcon[item.status];
    const color = statusColor[item.status];

    lines.push(`${icon} ${color(item.name)}: ${item.message}`);

    // 显示详情
    if (item.details && item.details.length > 0) {
      for (const detail of item.details) {
        lines.push(chalk.gray(`    ${detail}`));
      }
    }

    // 显示建议
    if (item.suggestion) {
      lines.push(chalk.yellow(`  → ${item.suggestion}`));
    }

    lines.push('');
  }

  // 汇总信息
  lines.push(chalk.cyan('───────────────────────────────────────────'));
  lines.push(`检查时间: ${result.timestamp}`);
  lines.push('');

  // 统计
  const summaryColor = result.overall === 'FAIL' ? chalk.red :
                       result.overall === 'WARN' ? chalk.yellow : chalk.green;
  lines.push(summaryColor(`整体状态: ${result.overall}`));
  lines.push(chalk.white(`  通过: ${chalk.green(result.summary.pass)}  警告: ${chalk.yellow(result.summary.warn)}  失败: ${chalk.red(result.summary.fail)}`));
  lines.push('');

  // 总结语
  if (result.overall === 'PASS') {
    lines.push(chalk.green('✓ 系统状态正常，可以正常使用。'));
  } else if (result.overall === 'WARN') {
    lines.push(chalk.yellow('⚠ 系统存在一些问题，但可以继续使用。建议修复警告项。'));
  } else {
    lines.push(chalk.red('✗ 系统存在严重问题，请先修复失败项后再使用。'));
  }

  return lines.join('\n');
}

/**
 * 将健康检查结果导出为 JSON
 */
export function healthCheckResultToJSON(result: HealthCheckResult): object {
  return {
    overall: result.overall,
    timestamp: result.timestamp,
    summary: result.summary,
    items: result.items.map(item => ({
      name: item.name,
      status: item.status,
      message: item.message,
      details: item.details,
      suggestion: item.suggestion,
    })),
  };
}