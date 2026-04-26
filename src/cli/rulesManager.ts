/**
 * 输血安全规则核查系统 - 规则管理模块
 */

import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import inquirer from 'inquirer';
import {
  TransfusionRule,
  RuleSet,
  SeverityLevel,
  ComparisonOperator,
} from '../types/rule';
import { RuleEngine } from '../engine/ruleEngine';

/**
 * 加载规则文件
 */
function loadRuleSet(rulesPath: string): RuleSet | null {
  if (!fs.existsSync(rulesPath)) {
    return null;
  }

  const content = fs.readFileSync(rulesPath, 'utf-8');
  return JSON.parse(content);
}

/**
 * 保存规则集
 */
function saveRuleSet(rulesPath: string, ruleSet: RuleSet): void {
  const dir = path.dirname(rulesPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(rulesPath, JSON.stringify(ruleSet, null, 2), 'utf-8');
}

/**
 * 列出所有规则
 */
export function listRules(rulesPath: string = './rules'): void {
  const engine = new RuleEngine({ rulesPath });
  engine.loadRules();
  const rules = engine.getRules();

  if (rules.length === 0) {
    console.log(chalk.yellow('未找到任何规则'));
    return;
  }

  console.log(chalk.cyan('\n规则列表：\n'));
  const headerLine = '  ID          名称                 状态      分类        描述';
  console.log(chalk.white(headerLine));
  console.log(chalk.gray('  ' + '─'.repeat(80)));

  for (const rule of rules) {
    const status = rule.enabled ? chalk.green('启用') : chalk.red('禁用');
    const name = rule.name.substring(0, 18).padEnd(18);
    const category = (rule.category || '未分类').substring(0, 10).padEnd(10);
    const desc = rule.description.substring(0, 40) + (rule.description.length > 40 ? '...' : '');

    console.log('  ' + chalk.yellow(rule.ruleId.padEnd(12)) + ' ' + chalk.white(name) + ' ' + status + ' ' + chalk.gray(category) + ' ' + chalk.gray(desc));
  }

  console.log(chalk.gray('\n  总计：') + rules.length + ' 条规则');
  console.log();
}

/**
 * 显示规则详情
 */
export function showRule(ruleId: string, rulesPath: string = './rules'): void {
  const engine = new RuleEngine({ rulesPath });
  engine.loadRules();
  const rules = engine.getRules();

  const rule = rules.find(r => r.ruleId === ruleId);
  if (!rule) {
    console.log(chalk.red(`未找到规则: ${ruleId}`));
    return;
  }

  console.log(chalk.cyan(`\n规则详情: ${rule.name}\n`));
  console.log(chalk.gray('─'.repeat(60)));
  console.log(`  ID: ${chalk.yellow(rule.ruleId)}`);
  console.log(`  名称: ${chalk.white(rule.name)}`);
  console.log(`  描述: ${chalk.gray(rule.description)}`);
  console.log(`  状态: ${rule.enabled ? chalk.green('启用') : chalk.red('禁用')}`);
  console.log(`  分类: ${chalk.gray(rule.category || '未分类')}`);
  console.log(`  版本: ${chalk.gray(rule.version)}`);
  console.log();

  console.log(chalk.cyan('  适用血品类型:'));
  if (rule.bloodProductCondition.bloodProductTypes.length === 0) {
    console.log(chalk.gray('    全部适用'));
  } else {
    for (const bp of rule.bloodProductCondition.bloodProductTypes) {
      console.log(chalk.gray(`    - ${bp}`));
    }
  }
  console.log();

  console.log(chalk.cyan('  适用紧急程度:'));
  if (rule.urgencyCondition.urgencyLevels.length === 0) {
    console.log(chalk.gray('    全部适用'));
  } else {
    for (const ug of rule.urgencyCondition.urgencyLevels) {
      console.log(chalk.gray(`    - ${ug}`));
    }
  }
  console.log();

  console.log(chalk.cyan('  条件:'));
  for (let i = 0; i < rule.conditions.length; i++) {
    const cond = rule.conditions[i];
    console.log(chalk.gray(`    ${i + 1}. ${cond.field} ${cond.operator} ${JSON.stringify(cond.value)}`));
    if (cond.description) {
      console.log(chalk.gray(`       (${cond.description})`));
    }
  }
  console.log();

  console.log(chalk.cyan('  动作:'));
  console.log(`    拦截消息: ${chalk.red(rule.action.blockMessage)}`);
  console.log(`    建议操作: ${chalk.blue(rule.action.suggestedAction)}`);
  console.log(`    严重级别: ${getSeverityColor(rule.action.severity, rule.action.severity)}`);
  console.log(`    是否拦截: ${rule.action.shouldBlock ? chalk.red('是') : chalk.green('否')}`);
  if (rule.action.reference) {
    console.log(`    参考依据: ${chalk.gray(rule.action.reference)}`);
  }
  console.log();

  if (rule.tags && rule.tags.length > 0) {
    console.log(chalk.cyan('  标签:') + ` ${rule.tags.map(t => chalk.gray(`[${t}]`)).join(' ')}`);
  }
  console.log(chalk.gray('─'.repeat(60)));
  console.log();
}

/**
 * 启用/禁用规则
 */
export function setRuleEnabled(ruleId: string, enabled: boolean, rulesPath: string = './rules'): boolean {
  const ruleSetPath = findRuleSetPath(rulesPath, ruleId);
  if (!ruleSetPath) {
    console.log(chalk.red(`未找到规则文件: ${ruleId}`));
    return false;
  }

  const ruleSet = loadRuleSet(ruleSetPath);
  if (!ruleSet) {
    console.log(chalk.red(`无法加载规则文件: ${ruleSetPath}`));
    return false;
  }

  const rule = ruleSet.rules.find(r => r.ruleId === ruleId);
  if (!rule) {
    console.log(chalk.red(`未找到规则: ${ruleId}`));
    return false;
  }

  const oldStatus = rule.enabled;
  rule.enabled = enabled;
  rule.updatedAt = new Date().toISOString();

  saveRuleSet(ruleSetPath, ruleSet);

  const action = enabled ? chalk.green('启用') : chalk.red('禁用');
  console.log(chalk.green(`规则 ${ruleId} 已${enabled ? '启用' : '禁用'}`));
  console.log(chalk.gray(`  文件: ${ruleSetPath}`));

  return oldStatus !== enabled;
}

/**
 * 编辑规则
 */
export async function editRule(ruleId: string, rulesPath: string = './rules'): Promise<void> {
  const ruleSetPath = findRuleSetPath(rulesPath, ruleId);
  if (!ruleSetPath) {
    console.log(chalk.red(`未找到规则文件: ${ruleId}`));
    return;
  }

  const ruleSet = loadRuleSet(ruleSetPath);
  if (!ruleSet) {
    console.log(chalk.red(`无法加载规则文件: ${ruleSetPath}`));
    return;
  }

  const rule = ruleSet.rules.find(r => r.ruleId === ruleId);
  if (!rule) {
    console.log(chalk.red(`未找到规则: ${ruleId}`));
    return;
  }

  console.log(chalk.cyan(`\n编辑规则: ${rule.name}\n`));
  console.log(chalk.gray('(直接回车保留原值，输入新值覆盖)\n'));

  // 可编辑的字段
  const questions: any[] = [];

  // 基础信息
  if (rule.conditions.length > 0) {
    // 尝试找到数值类型的条件进行阈值编辑
    for (let i = 0; i < rule.conditions.length; i++) {
      const cond = rule.conditions[i];
      if (typeof cond.value === 'number') {
        questions.push({
          type: 'input',
          name: `condition_${i}`,
          message: `条件${i + 1} [${cond.field} ${cond.operator}] 当前值: ${cond.value} -> 新值:`,
          default: String(cond.value),
          validate: (input: string) => !isNaN(Number(input)) || '请输入有效的数字',
        });
      }
    }
  }

  // 编辑拦截消息
  questions.push({
    type: 'input',
    name: 'blockMessage',
    message: `拦截消息:`,
    default: rule.action.blockMessage,
  });

  // 编辑建议操作
  questions.push({
    type: 'input',
    name: 'suggestedAction',
    message: `建议操作:`,
    default: rule.action.suggestedAction,
  });

  // 编辑严重级别
  questions.push({
    type: 'list',
    name: 'severity',
    message: `严重级别:`,
    choices: [
      { name: 'info - 提示信息', value: 'info' },
      { name: 'warning - 警告', value: 'warning' },
      { name: 'blocking - 拦截', value: 'blocking' },
      { name: 'critical - 严重', value: 'critical' },
    ],
    default: rule.action.severity,
  });

  // 是否拦截
  questions.push({
    type: 'confirm',
    name: 'shouldBlock',
    message: `是否拦截:`,
    default: rule.action.shouldBlock,
  });

  const answers = await inquirer.prompt(questions);

  // 应用更改
  let modified = false;

  // 应用条件值更改
  for (let i = 0; i < rule.conditions.length; i++) {
    const key = `condition_${i}`;
    if (answers[key] !== undefined && answers[key] !== String(rule.conditions[i].value)) {
      rule.conditions[i].value = Number(answers[key]);
      modified = true;
    }
  }

  // 应用消息更改
  if (answers.blockMessage !== rule.action.blockMessage) {
    rule.action.blockMessage = answers.blockMessage;
    modified = true;
  }

  if (answers.suggestedAction !== rule.action.suggestedAction) {
    rule.action.suggestedAction = answers.suggestedAction;
    modified = true;
  }

  if (answers.severity !== rule.action.severity) {
    rule.action.severity = answers.severity as SeverityLevel;
    modified = true;
  }

  if (answers.shouldBlock !== rule.action.shouldBlock) {
    rule.action.shouldBlock = answers.shouldBlock;
    modified = true;
  }

  if (modified) {
    rule.updatedAt = new Date().toISOString();
    saveRuleSet(ruleSetPath, ruleSet);
    console.log(chalk.green('\n规则已更新'));
    console.log(chalk.gray(`  文件: ${ruleSetPath}`));
  } else {
    console.log(chalk.yellow('\n未做任何更改'));
  }
}

/**
 * 导出规则
 */
export function exportRules(outputPath: string, rulesPath: string = './rules'): void {
  const engine = new RuleEngine({ rulesPath });
  engine.loadRules();
  const rules = engine.getRules();

  if (rules.length === 0) {
    console.log(chalk.yellow('没有可导出的规则'));
    return;
  }

  const ruleSet: RuleSet = {
    name: '输血安全规则集',
    version: '1.0.0',
    description: '从命令行导出的规则集',
    rules: rules,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  fs.writeFileSync(outputPath, JSON.stringify(ruleSet, null, 2), 'utf-8');
  console.log(chalk.green(`规则已导出到: ${outputPath}`));
  console.log(chalk.gray(`  共 ${rules.length} 条规则`));
}

/**
 * 导入规则
 */
export function importRules(inputPath: string, rulesPath: string = './rules', backup: boolean = true): void {
  if (!fs.existsSync(inputPath)) {
    console.log(chalk.red(`导入文件不存在: ${inputPath}`));
    return;
  }

  // 加载导入文件
  let importedRuleSet: RuleSet;
  try {
    const content = fs.readFileSync(inputPath, 'utf-8');
    importedRuleSet = JSON.parse(content);
  } catch (error) {
    console.log(chalk.red(`解析导入文件失败: ${(error as Error).message}`));
    return;
  }

  // 验证格式
  if (!importedRuleSet || !Array.isArray(importedRuleSet.rules)) {
    console.log(chalk.red('导入文件格式错误：缺少 rules 数组'));
    return;
  }

  // 备份原规则文件
  if (backup && fs.existsSync(rulesPath)) {
    const backupDir = path.join(rulesPath, 'backups');
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }

    const files = fs.readdirSync(rulesPath).filter(f => f.endsWith('.json') && f !== 'backups');
    for (const file of files) {
      const srcPath = path.join(rulesPath, file);
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupPath = path.join(backupDir, `${file.replace('.json', '')}-${timestamp}.json`);
      fs.copyFileSync(srcPath, backupPath);
    }
    console.log(chalk.gray(`  已备份原规则到: ${backupDir}/`));
  }

  // 保存导入的规则
  const outputPath = path.join(rulesPath, 'imported-rules.json');
  fs.writeFileSync(outputPath, JSON.stringify(importedRuleSet, null, 2), 'utf-8');
  console.log(chalk.green(`规则已导入到: ${outputPath}`));
  console.log(chalk.gray(`  共 ${importedRuleSet.rules.length} 条规则`));
  console.log(chalk.gray(`  版本: ${importedRuleSet.version || '未知'}`));
}

/**
 * 验证导入文件
 */
export function validateImportFile(inputPath: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!fs.existsSync(inputPath)) {
    errors.push(`文件不存在: ${inputPath}`);
    return { valid: false, errors };
  }

  let ruleSet: RuleSet;
  try {
    const content = fs.readFileSync(inputPath, 'utf-8');
    ruleSet = JSON.parse(content);
  } catch (error) {
    errors.push(`JSON 解析失败: ${(error as Error).message}`);
    return { valid: false, errors };
  }

  // 验证结构
  if (!ruleSet) {
    errors.push('规则集为空');
  }

  if (!Array.isArray(ruleSet?.rules)) {
    errors.push('缺少 rules 数组');
  }

  // 验证每条规则
  if (ruleSet?.rules) {
    for (let i = 0; i < ruleSet.rules.length; i++) {
      const rule = ruleSet.rules[i];
      if (!rule.ruleId) {
        errors.push(`规则 ${i + 1}: 缺少 ruleId`);
      }
      if (!rule.name) {
        errors.push(`规则 ${i + 1}: 缺少 name`);
      }
      if (!Array.isArray(rule.conditions)) {
        errors.push(`规则 ${i + 1}: 缺少 conditions 数组`);
      }
      if (!rule.action) {
        errors.push(`规则 ${i + 1}: 缺少 action`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * 查找规则所在的规则文件路径
 */
function findRuleSetPath(rulesPath: string, ruleId: string): string | null {
  if (!fs.existsSync(rulesPath)) {
    return null;
  }

  const stat = fs.statSync(rulesPath);

  if (stat.isFile()) {
    const ruleSet = loadRuleSet(rulesPath);
    if (ruleSet && ruleSet.rules.some(r => r.ruleId === ruleId)) {
      return rulesPath;
    }
    return null;
  }

  // 目录：遍历查找
  const files = fs.readdirSync(rulesPath).filter(f => f.endsWith('.json'));
  for (const file of files) {
    const filePath = path.join(rulesPath, file);
    const ruleSet = loadRuleSet(filePath);
    if (ruleSet && ruleSet.rules.some(r => r.ruleId === ruleId)) {
      return filePath;
    }
  }

  return null;
}

/**
 * 获取严重级别颜色
 */
function getSeverityColor(level: string, text: string): string {
  switch (level) {
    case 'critical':
      return chalk.red(text);
    case 'blocking':
      return chalk.magenta(text);
    case 'warning':
      return chalk.yellow(text);
    case 'info':
    default:
      return chalk.blue(text);
  }
}

/**
 * 创建规则命令
 */
export function createRulesCommand(): any {
  const { Command } = require('commander');

  const rulesCommand = new Command('rules');
  rulesCommand.description('规则管理命令');

  // rules list
  rulesCommand
    .command('list')
    .description('列出所有规则')
    .option('-R, --rules <path>', '规则目录路径', './rules')
    .action((opts: any) => {
      listRules(opts.rules);
    });

  // rules show
  rulesCommand
    .command('show <ruleId>')
    .description('显示规则详情')
    .option('-R, --rules <path>', '规则目录路径', './rules')
    .action((ruleId: string, opts: any) => {
      showRule(ruleId, opts.rules);
    });

  // rules enable
  rulesCommand
    .command('enable <ruleId>')
    .description('启用规则')
    .option('-R, --rules <path>', '规则目录路径', './rules')
    .action((ruleId: string, opts: any) => {
      setRuleEnabled(ruleId, true, opts.rules);
    });

  // rules disable
  rulesCommand
    .command('disable <ruleId>')
    .description('禁用规则')
    .option('-R, --rules <path>', '规则目录路径', './rules')
    .action((ruleId: string, opts: any) => {
      setRuleEnabled(ruleId, false, opts.rules);
    });

  // rules edit
  rulesCommand
    .command('edit <ruleId>')
    .description('编辑规则')
    .option('-R, --rules <path>', '规则目录路径', './rules')
    .action(async (ruleId: string, opts: any) => {
      await editRule(ruleId, opts.rules);
    });

  // rules export
  rulesCommand
    .command('export')
    .description('导出所有规则到文件')
    .option('-o, --output <path>', '输出文件路径', './rules/exported-rules.json')
    .option('-R, --rules <path>', '规则目录路径', './rules')
    .action((opts: any) => {
      exportRules(opts.output, opts.rules);
    });

  // rules import
  rulesCommand
    .command('import')
    .description('从文件导入规则')
    .option('-i, --input <path>', '输入文件路径（必填）')
    .option('-R, --rules <path>', '规则目录路径', './rules')
    .option('--no-backup', '导入前不备份原规则')
    .action((opts: any) => {
      if (!opts.input) {
        console.log(chalk.red('错误: 必须指定导入文件路径，使用 -i 或 --input 选项'));
        console.log(chalk.yellow('例如: transfusion-check rules import -i ./rules-backup.json'));
        return;
      }
      // 验证文件
      const validation = validateImportFile(opts.input);
      if (!validation.valid) {
        console.log(chalk.red('导入文件验证失败：'));
        validation.errors.forEach(err => console.log(chalk.red(`  - ${err}`)));
        return;
      }
      importRules(opts.input, opts.rules, opts.backup);
    });

  // rules validate-import
  rulesCommand
    .command('validate-import')
    .description('验证导入文件格式')
    .option('-i, --input <path>', '输入文件路径（必填）')
    .action((opts: any) => {
      if (!opts.input) {
        console.log(chalk.red('错误: 必须指定导入文件路径，使用 -i 或 --input 选项'));
        return;
      }
      const validation = validateImportFile(opts.input);
      if (validation.valid) {
        console.log(chalk.green('导入文件验证通过'));
      } else {
        console.log(chalk.red('导入文件验证失败：'));
        validation.errors.forEach(err => console.log(chalk.red(`  - ${err}`)));
      }
    });

  return rulesCommand;
}