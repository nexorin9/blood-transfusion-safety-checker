/**
 * 输血安全规则验证工具
 * 检查规则 JSON 文件的语法正确性、字段完整性、条件逻辑是否合法
 */

import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import {
  TransfusionRule,
  RuleSet,
  ComparisonOperator,
  SeverityLevel,
  LogLevel,
  RuleValidationResult,
  RuleValidationError,
  RuleValidationWarning,
  BloodProductCondition,
  UrgencyCondition
} from '../types/rule';

// 支持的比较操作符
const VALID_OPERATORS = Object.values(ComparisonOperator);

// 支持的严重级别
const VALID_SEVERITY_LEVELS = Object.values(SeverityLevel);

// 支持的日志级别
const VALID_LOG_LEVELS = Object.values(LogLevel);

// 规则必填字段
const REQUIRED_RULE_FIELDS = [
  'ruleId',
  'name',
  'description',
  'conditions',
  'action',
  'bloodProductCondition',
  'urgencyCondition',
  'enabled',
  'category'
];

// 条件必填字段
const REQUIRED_CONDITION_FIELDS = [
  'field',
  'operator',
  'value'
];

// 动作必填字段
const REQUIRED_ACTION_FIELDS = [
  'blockMessage',
  'suggestedAction',
  'severity',
  'logLevel',
  'shouldBlock'
];

/**
 * 验证规则文件
 */
export function validateRuleFile(rulePath: string): RuleValidationResult {
  const errors: RuleValidationError[] = [];
  const warnings: RuleValidationWarning[] = [];

  // 检查文件是否存在
  if (!fs.existsSync(rulePath)) {
    errors.push({
      field: 'file',
      message: `规则文件不存在: ${rulePath}`,
      location: rulePath
    });
    return { valid: false, errors, warnings };
  }

  // 读取文件内容
  let content: string;
  try {
    content = fs.readFileSync(rulePath, 'utf-8');
  } catch (e) {
    errors.push({
      field: 'file',
      message: `无法读取文件: ${(e as Error).message}`,
      location: rulePath
    });
    return { valid: false, errors, warnings };
  }

  // 解析 JSON
  let data: any;
  try {
    data = JSON.parse(content);
  } catch (e) {
    errors.push({
      field: 'json',
      message: `JSON 格式错误: ${(e as Error).message}`,
      location: rulePath
    });
    return { valid: false, errors, warnings };
  }

  // 判断是规则集还是单个规则
  if (data.rules && Array.isArray(data.rules)) {
    // 规则集格式
    return validateRuleSet(rulePath, data);
  } else if (data.ruleId) {
    // 单个规则格式
    return validateSingleRule(rulePath, data);
  } else {
    errors.push({
      field: 'structure',
      message: '文件格式不正确：应为规则集（包含 rules 数组）或单个规则（包含 ruleId）',
      location: rulePath
    });
    return { valid: false, errors, warnings };
  }
}

/**
 * 验证规则集
 */
function validateRuleSet(filePath: string, ruleSet: RuleSet): RuleValidationResult {
  const errors: RuleValidationError[] = [];
  const warnings: RuleValidationWarning[] = [];

  // 检查规则集基本信息
  if (!ruleSet.name) {
    errors.push({
      field: 'name',
      message: '规则集缺少 name 字段',
      location: filePath
    });
  }

  if (!ruleSet.version) {
    warnings.push({
      message: '规则集缺少 version 字段，建议添加以便版本管理',
      suggestion: '在规则集对象中添加 version 字段，如 "1.0.0"'
    });
  }

  // 检查规则数组
  if (!Array.isArray(ruleSet.rules)) {
    errors.push({
      field: 'rules',
      message: '规则集缺少 rules 数组字段',
      location: filePath
    });
    return { valid: false, errors, warnings };
  }

  if (ruleSet.rules.length === 0) {
    warnings.push({
      message: '规则集为空，没有任何规则',
      suggestion: '添加至少一条输血安全规则'
    });
  }

  // 验证每条规则
  const ruleIds = new Set<string>();
  for (let i = 0; i < ruleSet.rules.length; i++) {
    const rule = ruleSet.rules[i];
    const ruleResult = validateSingleRule(filePath, rule, `rules[${i}]`);

    // 合并错误
    for (const err of ruleResult.errors) {
      errors.push({
        ...err,
        location: `${filePath} -> ${err.location || `rules[${i}]`}`
      });
    }

    // 合并警告
    for (const warn of ruleResult.warnings) {
      warnings.push({
        ...warn,
        message: `[规则集] ${warn.message}`
      });
    }

    // 检查 ruleId 唯一性
    if (rule.ruleId) {
      if (ruleIds.has(rule.ruleId)) {
        errors.push({
          ruleId: rule.ruleId,
          field: 'ruleId',
          message: `规则 ID 重复: ${rule.ruleId}`,
          location: `${filePath} -> rules[${i}].ruleId`
        });
      }
      ruleIds.add(rule.ruleId);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * 验证单个规则
 */
function validateSingleRule(
  filePath: string,
  rule: TransfusionRule,
  pathPrefix: string = ''
): RuleValidationResult {
  const errors: RuleValidationError[] = [];
  const warnings: RuleValidationWarning[] = [];

  const basePath = pathPrefix ? `${pathPrefix}` : '';

  // 检查必填字段
  for (const field of REQUIRED_RULE_FIELDS) {
    if ((rule as any)[field] === undefined || (rule as any)[field] === null) {
      errors.push({
        ruleId: rule.ruleId,
        field: `rules[].${field}`,
        message: `规则缺少必填字段: ${field}`,
        location: filePath
      });
    }
  }

  // 检查 ruleId 格式
  if (rule.ruleId && typeof rule.ruleId === 'string') {
    if (!/^[A-Z]+-\d{3}$/.test(rule.ruleId)) {
      warnings.push({
        ruleId: rule.ruleId,
        message: `规则 ID 格式不符合规范，建议使用如 "RULE-001" 格式`,
        suggestion: `当前值: ${rule.ruleId}，建议格式: RULE-XXX（X为大写字母，XXX为数字）`
      });
    }
  } else if (rule.ruleId) {
    errors.push({
      ruleId: rule.ruleId,
      field: 'ruleId',
      message: `规则 ID 类型错误，应为字符串`,
      location: filePath
    });
  }

  // 检查 conditions
  if (!Array.isArray(rule.conditions)) {
    errors.push({
      ruleId: rule.ruleId,
      field: 'conditions',
      message: `conditions 应为数组`,
      location: filePath
    });
  } else if (rule.conditions.length === 0) {
    warnings.push({
      ruleId: rule.ruleId,
      message: `规则条件数组为空，规则将永远不会被触发`,
      suggestion: '添加至少一个条件或删除此规则'
    });
  } else {
    // 验证每个条件
    for (let i = 0; i < rule.conditions.length; i++) {
      const cond = rule.conditions[i];
      const condPath = `conditions[${i}]`;

      // 检查 field 和 operator 必填
      for (const field of ['field', 'operator']) {
        if ((cond as any)[field] === undefined || (cond as any)[field] === null) {
          errors.push({
            ruleId: rule.ruleId,
            field: `${basePath}${condPath}.${field}`,
            message: `条件缺少必填字段: ${field}`,
            location: filePath
          });
        }
      }

      // value 字段：is_null 和 is_not_null 不需要 value
      const needsValue = cond.operator !== ComparisonOperator.IS_NULL && cond.operator !== ComparisonOperator.IS_NOT_NULL;
      if (needsValue && (cond as any).value === undefined) {
        errors.push({
          ruleId: rule.ruleId,
          field: `${basePath}${condPath}.value`,
          message: `条件缺少必填字段: value（is_null/is_not_null 操作符除外）`,
          location: filePath
        });
      }

      // 检查操作符
      if (cond.operator && !VALID_OPERATORS.includes(cond.operator as ComparisonOperator)) {
        errors.push({
          ruleId: rule.ruleId,
          field: `${basePath}${condPath}.operator`,
          message: `不支持的比较操作符: ${cond.operator}`,
          location: filePath
        });
      }

      // 检查字段路径格式
      if (cond.field && !/^[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)*$/.test(cond.field)) {
        warnings.push({
          ruleId: rule.ruleId,
          message: `条件字段路径格式不规范: ${cond.field}`,
          suggestion: '字段路径应使用点分隔格式，如 "request.volume" 或 "patient.rhType"'
        });
      }
    }
  }

  // 检查 action
  if (rule.action) {
    for (const field of REQUIRED_ACTION_FIELDS) {
      if ((rule.action as any)[field] === undefined || (rule.action as any)[field] === null) {
        errors.push({
          ruleId: rule.ruleId,
          field: `action.${field}`,
          message: `规则动作缺少必填字段: ${field}`,
          location: filePath
        });
      }
    }

    // 检查严重级别
    if (rule.action.severity && !VALID_SEVERITY_LEVELS.includes(rule.action.severity as SeverityLevel)) {
      errors.push({
        ruleId: rule.ruleId,
        field: 'action.severity',
        message: `不支持的严重级别: ${rule.action.severity}`,
        location: filePath
      });
    }

    // 检查日志级别
    if (rule.action.logLevel && !VALID_LOG_LEVELS.includes(rule.action.logLevel as LogLevel)) {
      errors.push({
        ruleId: rule.ruleId,
        field: 'action.logLevel',
        message: `不支持的日志级别: ${rule.action.logLevel}`,
        location: filePath
      });
    }

    // 检查 blockMessage 长度
    if (rule.action.blockMessage && rule.action.blockMessage.length > 200) {
      warnings.push({
        ruleId: rule.ruleId,
        message: `拦截消息过长（${rule.action.blockMessage.length}字符），可能影响显示效果`,
        suggestion: '建议将拦截消息控制在 200 字符以内'
      });
    }
  }

  // 检查 bloodProductCondition
  if (rule.bloodProductCondition) {
    if (!Array.isArray(rule.bloodProductCondition.bloodProductTypes)) {
      errors.push({
        ruleId: rule.ruleId,
        field: 'bloodProductCondition.bloodProductTypes',
        message: `bloodProductTypes 应为数组`,
        location: filePath
      });
    }
  }

  // 检查 urgencyCondition
  if (rule.urgencyCondition) {
    if (!Array.isArray(rule.urgencyCondition.urgencyLevels)) {
      errors.push({
        ruleId: rule.ruleId,
        field: 'urgencyCondition.urgencyLevels',
        message: `urgencyLevels 应为数组`,
        location: filePath
      });
    }
  }

  // 检查 enabled 类型
  if (typeof rule.enabled !== 'boolean') {
    errors.push({
      ruleId: rule.ruleId,
      field: 'enabled',
      message: `enabled 应为布尔值`,
      location: filePath
    });
  }

  // 检查 version
  if (rule.version && typeof rule.version !== 'string') {
    errors.push({
      ruleId: rule.ruleId,
      field: 'version',
      message: `version 应为字符串`,
      location: filePath
    });
  }

  // 检查 tags
  if (rule.tags && !Array.isArray(rule.tags)) {
    errors.push({
      ruleId: rule.ruleId,
      field: 'tags',
      message: `tags 应为数组`,
      location: filePath
    });
  }

  return { valid: errors.length === 0, errors, warnings };
}

/**
 * 验证目录下的所有规则文件
 */
export function validateRulesDirectory(dirPath: string): RuleValidationResult {
  const errors: RuleValidationError[] = [];
  const warnings: RuleValidationWarning[] = [];

  if (!fs.existsSync(dirPath)) {
    errors.push({
      field: 'directory',
      message: `规则目录不存在: ${dirPath}`,
      location: dirPath
    });
    return { valid: false, errors, warnings };
  }

  const files = fs.readdirSync(dirPath);
  const jsonFiles = files.filter(f => f.endsWith('.json'));

  if (jsonFiles.length === 0) {
    warnings.push({
      message: `规则目录中没有找到 JSON 文件: ${dirPath}`,
      suggestion: '在 rules/ 目录下放置规则 JSON 文件'
    });
  }

  for (const file of jsonFiles) {
    const filePath = path.join(dirPath, file);
    const result = validateRuleFile(filePath);

    // 合并错误（添加文件路径前缀）
    for (const err of result.errors) {
      errors.push({
        ...err,
        location: `${filePath}${err.location ? ' -> ' + err.location : ''}`
      });
    }

    // 合并警告
    for (const warn of result.warnings) {
      warnings.push({
        ...warn,
        message: `[${file}] ${warn.message}`
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}

/**
 * 格式化验证结果为控制台输出
 */
export function formatValidationResult(result: RuleValidationResult, verbose: boolean = false): string {
  const lines: string[] = [];

  if (result.valid && result.errors.length === 0) {
    lines.push(chalk.green('✓ 规则验证通过'));
    if (result.warnings.length > 0) {
      lines.push(chalk.yellow(`\n⚠ 警告 (${result.warnings.length} 项):`));
      for (const warn of result.warnings) {
        lines.push(chalk.yellow(`  - ${warn.message}`));
        if (verbose && warn.suggestion) {
          lines.push(chalk.gray(`    建议: ${warn.suggestion}`));
        }
      }
    }
    return lines.join('\n');
  }

  // 有错误
  lines.push(chalk.red('✗ 规则验证失败'));

  if (result.errors.length > 0) {
    lines.push(chalk.red(`\n错误 (${result.errors.length} 项):`));
    for (const err of result.errors) {
      const ruleInfo = err.ruleId ? `[${err.ruleId}] ` : '';
      const locationInfo = err.location ? ` (${err.location})` : '';
      lines.push(chalk.red(`  ✗ ${ruleInfo}${err.message}${locationInfo}`));
    }
  }

  if (result.warnings.length > 0 && verbose) {
    lines.push(chalk.yellow(`\n警告 (${result.warnings.length} 项):`));
    for (const warn of result.warnings) {
      const ruleInfo = warn.ruleId ? `[${warn.ruleId}] ` : '';
      lines.push(chalk.yellow(`  ⚠ ${ruleInfo}${warn.message}`));
      if (warn.suggestion) {
        lines.push(chalk.gray(`    建议: ${warn.suggestion}`));
      }
    }
  }

  return lines.join('\n');
}

/**
 * 将验证结果导出为 JSON
 */
export function validationResultToJSON(result: RuleValidationResult): object {
  return {
    valid: result.valid,
    errorCount: result.errors.length,
    warningCount: result.warnings.length,
    errors: result.errors.map(e => ({
      ruleId: e.ruleId,
      field: e.field,
      message: e.message,
      location: e.location
    })),
    warnings: result.warnings.map(w => ({
      ruleId: w.ruleId,
      message: w.message,
      suggestion: w.suggestion
    }))
  };
}
