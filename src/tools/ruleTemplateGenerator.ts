/**
 * 输血安全规则模板生成工具
 * 根据用户输入（血品类型、科室、限制值），自动生成符合 Schema 的规则 JSON 文件
 * 辅助信息科配置院内规则
 */

import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import inquirer from 'inquirer';
import {
  TransfusionRule,
  RuleCondition,
  RuleAction,
  BloodProductCondition,
  UrgencyCondition,
  ComparisonOperator,
  SeverityLevel,
  LogLevel,
} from '../types/rule';

// 支持的血品类型
const BLOOD_PRODUCT_TYPES = ['红细胞', '全血', '血浆', '血小板', '冷沉淀'];

// 支持的紧急程度
const URGENCY_LEVELS = ['常规', '急诊', '危重'];

// 支持的规则分类
const RULE_CATEGORIES = ['剂量管理', '血型匹配', '有效期管理', '审批管理', '配血管理', '科室专项', '自定义'];

// 常用规则模板
interface RuleTemplate {
  name: string;
  description: string;
  category: string;
  generateConditions: (params: any) => RuleCondition[];
  generateAction: (params: any) => RuleAction;
  generateBloodProductCondition: (params: any) => BloodProductCondition;
  generateUrgencyCondition: (params: any) => UrgencyCondition;
}

// 创建规则ID
function generateRuleId(): string {
  const num = Math.floor(Math.random() * 999) + 1;
  return `RULE-${String(num).padStart(3, '0')}`;
}

// 规则模板字典
const ruleTemplates: Record<string, RuleTemplate> = {
  // 24小时用血量限制
  volumeLimit: {
    name: '24小时用血量上限',
    description: '核查患者24小时内累计用血量是否超过上限',
    category: '剂量管理',
    generateConditions: (params: any) => [
      {
        field: 'context.usage24h',
        operator: ComparisonOperator.GREATER_THAN,
        value: params.limit || 4,
        description: `24小时累计用血量大于${params.limit || 4}单位`,
      },
      {
        field: 'request.bloodProductType',
        operator: ComparisonOperator.IN,
        value: params.bloodProductTypes || ['红细胞', '全血'],
        description: `血品类型为${(params.bloodProductTypes || ['红细胞', '全血']).join('或')}`,
      },
    ],
    generateAction: (params: any) => ({
      blockMessage: `患者24小时内累计用血量已超过${params.limit || 4}单位上限，继续输血需评估病情必要性`,
      suggestedAction: '请评估患者病情是否需要继续输血；若需继续输血，请申请扩大用血量审批，并附详细临床用血依据',
      severity: SeverityLevel.WARNING,
      logLevel: LogLevel.WARN,
      shouldBlock: false,
      reference: params.reference || '《临床输血技术规范》第二章第十七条',
    }),
    generateBloodProductCondition: (params: any) => ({
      bloodProductTypes: params.bloodProductTypes || ['红细胞', '全血'],
    }),
    generateUrgencyCondition: () => ({
      urgencyLevels: ['常规', '急诊', '危重'],
      allowOverride: true,
    }),
  },

  // 备血有效期
  reservationExpiry: {
    name: '备血有效期核查',
    description: '核查备血申请是否在有效期内',
    category: '有效期管理',
    generateConditions: (params: any) => [
      {
        field: 'request.reservationHours',
        operator: ComparisonOperator.GREATER_THAN,
        value: params.expiryHours || 24,
        description: `备血有效期超过${params.expiryHours || 24}小时`,
      },
    ],
    generateAction: () => ({
      blockMessage: '备血申请已超过有效期，请重新申请备血',
      suggestedAction: '请重新提交备血申请，或联系输血科确认备血状态',
      severity: SeverityLevel.WARNING,
      logLevel: LogLevel.WARN,
      shouldBlock: true,
      reference: '《临床输血技术规范》第三章第二十一条',
    }),
    generateBloodProductCondition: () => ({
      bloodProductTypes: [],
    }),
    generateUrgencyCondition: () => ({
      urgencyLevels: ['常规'],
      allowOverride: false,
    }),
  },

  // Rh阴性隔离
  rhIsolation: {
    name: 'Rh阴性患者用血隔离',
    description: 'Rh阴性患者必须使用Rh阴性血液成分',
    category: '血型匹配',
    generateConditions: (params: any) => [
      {
        field: 'patient.rhType',
        operator: ComparisonOperator.EQUALS,
        value: '阴性',
        description: '患者RH血型为阴性',
      },
      {
        field: 'request.rhType',
        operator: ComparisonOperator.EQUALS,
        value: '阳性',
        description: '申请血制品RH血型为阳性',
      },
    ],
    generateAction: () => ({
      blockMessage: '患者为Rh阴性，禁止使用Rh阳性血制品！这将导致严重的溶血反应',
      suggestedAction: '请更换为Rh阴性血制品，或联系输血科调配合格的Rh阴性血液成分',
      severity: SeverityLevel.CRITICAL,
      logLevel: LogLevel.ERROR,
      shouldBlock: true,
      reference: '《临床输血技术规范》第四章第二十五条；Rh阴性患者输血原则',
    }),
    generateBloodProductCondition: () => ({
      bloodProductTypes: BLOOD_PRODUCT_TYPES,
    }),
    generateUrgencyCondition: () => ({
      urgencyLevels: ['常规', '急诊', '危重'],
      allowOverride: false,
    }),
  },

  // 急诊扩大用血审批
  emergencyApproval: {
    name: '急诊/危重扩大用血审批',
    description: '急诊或危重患者可突破常规用血限制，但必须记录扩大用血审批信息',
    category: '审批管理',
    generateConditions: () => [
      {
        field: 'request.urgency',
        operator: ComparisonOperator.IN,
        value: ['急诊', '危重'],
        description: '申请紧急程度为急诊或危重',
      },
      {
        field: 'request.approvalStatus',
        operator: ComparisonOperator.NOT_EQUALS,
        value: 'approved',
        description: '申请未经批准',
      },
    ],
    generateAction: () => ({
      blockMessage: '急诊/危重患者扩大用血申请未经审批，请补充审批记录',
      suggestedAction: '请联系科室主任或医务科补充扩大用血审批手续，并在备注中说明紧急情况',
      severity: SeverityLevel.WARNING,
      logLevel: LogLevel.WARN,
      shouldBlock: false,
      reference: '《医疗机构临床用血管理办法》第二十条',
    }),
    generateBloodProductCondition: () => ({
      bloodProductTypes: ['红细胞', '全血'],
    }),
    generateUrgencyCondition: () => ({
      urgencyLevels: ['急诊', '危重'],
      allowOverride: true,
    }),
  },

  // 交叉配血记录
  crossMatch: {
    name: '交叉配血记录核查',
    description: '同一患者同一血型必须具有有效的交叉配血记录方可执行输血',
    category: '配血管理',
    generateConditions: () => [
      {
        field: 'request.crossMatchId',
        operator: ComparisonOperator.IS_NULL,
        value: null,
        description: '申请单缺少交叉配血记录ID',
      },
    ],
    generateAction: () => ({
      blockMessage: '该患者本次输血申请缺少交叉配血记录，请先完成交叉配血试验',
      suggestedAction: '请通知输血科完成交叉配血试验，获取交叉配血记录ID后重新提交申请',
      severity: SeverityLevel.BLOCKING,
      logLevel: LogLevel.ERROR,
      shouldBlock: true,
      reference: '《临床输血技术规范》第五章第二十八条',
    }),
    generateBloodProductCondition: () => ({
      bloodProductTypes: ['红细胞', '全血'],
    }),
    generateUrgencyCondition: () => ({
      urgencyLevels: ['常规', '急诊', '危重'],
      allowOverride: false,
    }),
  },
};

/**
 * 生成规则模板
 */
export function generateTemplate(
  templateType: string,
  params: any
): TransfusionRule {
  const template = ruleTemplates[templateType];

  if (!template) {
    throw new Error(`未知模板类型: ${templateType}`);
  }

  return {
    ruleId: generateRuleId(),
    name: params.name || template.name,
    description: params.description || template.description,
    version: '1.0.0',
    conditions: template.generateConditions(params),
    conditionLogic: 'AND',
    action: template.generateAction(params),
    bloodProductCondition: template.generateBloodProductCondition(params),
    urgencyCondition: template.generateUrgencyCondition(params),
    enabled: true,
    category: params.category || template.category,
    tags: params.tags || [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    author: params.author || '用户创建',
  };
}

/**
 * 获取所有可用的模板类型
 */
export function getTemplateTypes(): string[] {
  return Object.keys(ruleTemplates);
}

/**
 * 获取模板描述
 */
export function getTemplateDescription(templateType: string): string {
  const template = ruleTemplates[templateType];
  return template ? template.description : '';
}

/**
 * 交互式生成规则
 */
export async function interactiveGenerateRule(): Promise<TransfusionRule | null> {
  console.log(chalk.cyan('\n=== 输血安全规则模板生成工具 ===\n'));

  try {
    const { templateType } = await inquirer.prompt([
      {
        type: 'list',
        name: 'templateType',
        message: '请选择规则模板类型：',
        choices: [
          { name: '24小时用血量上限', value: 'volumeLimit' },
          { name: '备血有效期核查', value: 'reservationExpiry' },
          { name: 'Rh阴性患者用血隔离', value: 'rhIsolation' },
          { name: '急诊/危重扩大用血审批', value: 'emergencyApproval' },
          { name: '交叉配血记录核查', value: 'crossMatch' },
          { name: '自定义规则', value: 'custom' },
        ],
      },
    ]);

    // 自定义规则
    if (templateType === 'custom') {
      return await generateCustomRule();
    }

    // 预定义模板
    const template = ruleTemplates[templateType];
    const params: any = {};

    // 根据模板类型询问不同参数
    if (templateType === 'volumeLimit') {
      const { limit, bloodProductType } = await inquirer.prompt([
        {
          type: 'number',
          name: 'limit',
          message: '请输入24小时用血量上限（单位）：',
          default: 4,
        },
        {
          type: 'checkbox',
          name: 'bloodProductType',
          message: '请选择适用的血品类型：',
          choices: BLOOD_PRODUCT_TYPES,
          default: ['红细胞', '全血'],
        },
      ]);
      params.limit = limit;
      params.bloodProductTypes = bloodProductType;
    }

    const { name, description, category, tags, author } = await inquirer.prompt([
      {
        type: 'input',
        name: 'name',
        message: '请输入规则名称（直接回车使用默认）：',
        default: template.name,
      },
      {
        type: 'input',
        name: 'description',
        message: '请输入规则描述（直接回车使用默认）：',
        default: template.description,
      },
      {
        type: 'list',
        name: 'category',
        message: '请选择规则分类：',
        choices: RULE_CATEGORIES,
        default: template.category,
      },
      {
        type: 'input',
        name: 'tags',
        message: '请输入规则标签（用逗号分隔，直接回车使用默认）：',
        default: template.category,
      },
      {
        type: 'input',
        name: 'author',
        message: '请输入规则作者/维护人：',
        default: '用户创建',
      },
    ]);

    params.name = name;
    params.description = description;
    params.category = category;
    params.tags = tags.split(',').map((t: string) => t.trim()).filter((t: string) => t);
    params.author = author;

    const rule = generateTemplate(templateType, params);

    // 显示生成的规则预览
    console.log(chalk.cyan('\n=== 生成的规则预览 ===\n'));
    console.log(JSON.stringify(rule, null, 2));

    const { confirm } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'confirm',
        message: '是否确认保存此规则？',
        default: true,
      },
    ]);

    if (confirm) {
      return rule;
    }

    return null;
  } catch (error) {
    if ((error as any).isTtyError) {
      console.log(chalk.yellow('\n交互模式需要在终端环境中运行'));
    }
    return null;
  }
}

/**
 * 生成自定义规则
 */
async function generateCustomRule(): Promise<TransfusionRule | null> {
  const { ruleName, ruleDescription, category } = await inquirer.prompt([
    {
      type: 'input',
      name: 'ruleName',
      message: '请输入规则名称：',
      validate: (input) => input.trim().length > 0 || '规则名称不能为空',
    },
    {
      type: 'input',
      name: 'ruleDescription',
      message: '请输入规则描述：',
    },
    {
      type: 'list',
      name: 'category',
      message: '请选择规则分类：',
      choices: RULE_CATEGORIES,
    },
  ]);

  const { field, operator, value, severity, shouldBlock } = await inquirer.prompt([
    {
      type: 'input',
      name: 'field',
      message: '请输入条件字段路径（如 request.volume）：',
      validate: (input) => input.trim().length > 0 || '字段路径不能为空',
    },
    {
      type: 'list',
      name: 'operator',
      message: '请选择比较操作符：',
      choices: Object.values(ComparisonOperator).map((op) => ({
        name: op,
        value: op,
      })),
    },
    {
      type: 'input',
      name: 'value',
      message: '请输入比较值：',
    },
    {
      type: 'list',
      name: 'severity',
      message: '请选择严重级别：',
      choices: Object.values(SeverityLevel).map((sev) => ({
        name: sev,
        value: sev,
      })),
    },
    {
      type: 'confirm',
      name: 'shouldBlock',
      message: '是否拦截（不符合规则时阻止输血）？',
      default: false,
    },
  ]);

  const { blockMessage, suggestedAction, reference, author } = await inquirer.prompt([
    {
      type: 'input',
      name: 'blockMessage',
      message: '请输入拦截消息：',
    },
    {
      type: 'input',
      name: 'suggestedAction',
      message: '请输入建议操作：',
    },
    {
      type: 'input',
      name: 'reference',
      message: '请输入规则依据（直接回车跳过）：',
    },
    {
      type: 'input',
      name: 'author',
      message: '请输入规则作者/维护人（直接回车使用默认）：',
      default: '用户创建',
    },
  ]);

  // 解析 value
  let parsedValue: any = value;
  try {
    // 尝试解析为数字
    if (!isNaN(Number(value))) {
      parsedValue = Number(value);
    } else if (value.toLowerCase() === 'true') {
      parsedValue = true;
    } else if (value.toLowerCase() === 'false') {
      parsedValue = false;
    } else if (value.toLowerCase() === 'null') {
      parsedValue = null;
    } else if (value.startsWith('[') || value.startsWith('{')) {
      parsedValue = JSON.parse(value);
    }
  } catch {
    // 保持原字符串
  }

  const rule: TransfusionRule = {
    ruleId: generateRuleId(),
    name: ruleName,
    description: ruleDescription || '',
    version: '1.0.0',
    conditions: [
      {
        field,
        operator: operator as ComparisonOperator,
        value: parsedValue,
        description: `${field} ${operator} ${value}`,
      },
    ],
    conditionLogic: 'AND',
    action: {
      blockMessage,
      suggestedAction,
      severity: severity as SeverityLevel,
      logLevel: LogLevel.INFO,
      shouldBlock,
      reference: reference || undefined,
    },
    bloodProductCondition: {
      bloodProductTypes: [],
    },
    urgencyCondition: {
      urgencyLevels: ['常规', '急诊', '危重'],
      allowOverride: false,
    },
    enabled: true,
    category,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    author,
  };

  return rule;
}

/**
 * 保存规则到文件
 */
export function saveRuleToFile(rule: TransfusionRule, outputPath: string): void {
  // 确保目录存在
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // 读取现有文件（如存在）
  let existingRules: TransfusionRule[] = [];
  if (fs.existsSync(outputPath)) {
    try {
      const content = fs.readFileSync(outputPath, 'utf-8');
      const data = JSON.parse(content);
      if (data.rules && Array.isArray(data.rules)) {
        existingRules = data.rules;
      }
    } catch {
      // 文件格式不对，作为新文件处理
    }
  }

  // 添加新规则
  existingRules.push(rule);

  // 写入文件
  const ruleSet = {
    name: '输血安全规则集',
    version: '1.0.0',
    description: '包含输血安全规则',
    rules: existingRules,
    updatedAt: new Date().toISOString(),
  };

  fs.writeFileSync(outputPath, JSON.stringify(ruleSet, null, 2), 'utf-8');
}

/**
 * 打印规则预览
 */
export function printRulePreview(rule: TransfusionRule): void {
  console.log(chalk.cyan('\n=== 规则预览 ===\n'));
  console.log(chalk.white(`规则ID: ${chalk.yellow(rule.ruleId)}`));
  console.log(chalk.white(`规则名称: ${chalk.yellow(rule.name)}`));
  console.log(chalk.white(`规则描述: ${chalk.yellow(rule.description)}`));
  console.log(chalk.white(`规则分类: ${chalk.yellow(rule.category)}`));
  console.log(chalk.white(`规则作者: ${chalk.yellow(rule.author || '未知')}`));
  console.log(chalk.white(`严重级别: ${chalk.yellow(rule.action.severity)}`));
  console.log(chalk.white(`是否拦截: ${chalk.yellow(rule.action.shouldBlock ? '是' : '否')}`));
  console.log(chalk.white(`启用状态: ${chalk.yellow(rule.enabled ? '是' : '否')}`));

  console.log(chalk.cyan('\n--- 条件 ---'));
  for (const cond of rule.conditions) {
    console.log(chalk.gray(`  ${cond.field} ${cond.operator} ${JSON.stringify(cond.value)}`));
  }

  console.log(chalk.cyan('\n--- 动作 ---'));
  console.log(chalk.gray(`拦截消息: ${rule.action.blockMessage}`));
  console.log(chalk.gray(`建议操作: ${rule.action.suggestedAction}`));
  if (rule.action.reference) {
    console.log(chalk.gray(`参考依据: ${rule.action.reference}`));
  }
}
