/**
 * 内置默认输血安全规则集
 * 包含5条核心输血安全规则，用于核查输血申请的安全性
 */

import {
  TransfusionRule,
  RuleSet,
  ComparisonOperator,
  SeverityLevel,
  LogLevel,
  RuleCondition,
  BloodProductCondition,
  UrgencyCondition
} from '../types/rule';
import { BloodProductType, UrgencyLevel } from '../types';

/**
 * 规则1：24小时用血量上限
 * 全血/红细胞：常规≤4单位，危重可申请扩大但需记录
 */
const rule24HourVolumeLimit: TransfusionRule = {
  ruleId: 'RULE-001',
  name: '24小时用血量上限',
  description: '核查患者24小时内累计用血量是否超过上限（全血/红细胞常规≤4单位）',
  version: '1.0.0',
  conditions: [
    {
      field: 'context.usage24h',
      operator: ComparisonOperator.GREATER_THAN,
      value: 4,
      description: '24小时累计用血量大于4单位'
    },
    {
      field: 'request.bloodProductType',
      operator: ComparisonOperator.IN,
      value: [BloodProductType.RED_BLOOD_CELL, BloodProductType.WHOLE_BLOOD],
      description: '血品类型为红细胞或全血'
    }
  ],
  conditionLogic: 'AND',
  action: {
    blockMessage: '患者24小时内累计用血量已超过4单位上限（常规申请），继续输血需评估病情必要性',
    suggestedAction: '请评估患者病情是否需要继续输血；若需继续输血，请申请扩大用血量审批，并附详细临床用血依据',
    severity: SeverityLevel.WARNING,
    logLevel: LogLevel.WARN,
    shouldBlock: false, // 可被审批override
    reference: '《临床输血技术规范》第二章第十七条'
  },
  bloodProductCondition: {
    bloodProductTypes: [BloodProductType.RED_BLOOD_CELL, BloodProductType.WHOLE_BLOOD]
  },
  urgencyCondition: {
    urgencyLevels: [UrgencyLevel.ROUTINE, UrgencyLevel.URGENT, UrgencyLevel.CRITICAL],
    allowOverride: true // 允许急诊/危重突破，但需审批
  },
  enabled: true,
  category: '剂量管理',
  tags: ['24小时限制', '用血量', '红细胞'],
  author: '系统内置',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

/**
 * 规则2：备血有效期
 * 普通备血申请后24小时内有效，超时需重新申请
 */
const ruleReservationExpiry: TransfusionRule = {
  ruleId: 'RULE-002',
  name: '备血有效期核查',
  description: '核查备血申请是否在有效期内（普通备血24h内有效）',
  version: '1.0.0',
  conditions: [
    {
      field: 'request.reservationHours',
      operator: ComparisonOperator.GREATER_THAN,
      value: 24,
      description: '备血有效期超过24小时'
    }
  ],
  conditionLogic: 'AND',
  action: {
    blockMessage: '备血申请已超过24小时有效期，请重新申请备血',
    suggestedAction: '请重新提交备血申请，或联系输血科确认备血状态',
    severity: SeverityLevel.WARNING,
    logLevel: LogLevel.WARN,
    shouldBlock: true,
    reference: '《临床输血技术规范》第三章第二十一条'
  },
  bloodProductCondition: {
    bloodProductTypes: [] // 适用于所有血品类型
  },
  urgencyCondition: {
    urgencyLevels: [UrgencyLevel.ROUTINE],
    allowOverride: false
  },
  enabled: true,
  category: '有效期管理',
  tags: ['备血', '有效期', '时效'],
  author: '系统内置',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

/**
 * 规则3：Rh阴性隔离规则
 * Rh阴性患者必须使用Rh阴性血，禁止使用Rh阳性血
 */
const ruleRhNegativeIsolation: TransfusionRule = {
  ruleId: 'RULE-003',
  name: 'Rh阴性患者用血隔离',
  description: 'Rh阴性患者必须使用Rh阴性血液成分，禁止使用Rh阳性血液成分',
  version: '1.0.0',
  conditions: [
    {
      field: 'patient.rhType',
      operator: ComparisonOperator.EQUALS,
      value: '阴性',
      description: '患者RH血型为阴性'
    },
    {
      field: 'request.rhType',
      operator: ComparisonOperator.EQUALS,
      value: '阳性',
      description: '申请血制品RH血型为阳性'
    }
  ],
  conditionLogic: 'AND',
  action: {
    blockMessage: '患者为Rh阴性，禁止使用Rh阳性血制品！这将导致严重的溶血反应',
    suggestedAction: '请更换为Rh阴性血制品，或联系输血科调配合格的Rh阴性血液成分',
    severity: SeverityLevel.CRITICAL,
    logLevel: LogLevel.ERROR,
    shouldBlock: true,
    reference: '《临床输血技术规范》第四章第二十五条；Rh阴性患者输血原则'
  },
  bloodProductCondition: {
    bloodProductTypes: [BloodProductType.RED_BLOOD_CELL, BloodProductType.WHOLE_BLOOD, BloodProductType.PLASMA, BloodProductType.PLATELET, BloodProductType.CRYOPRECIPITATE]
  },
  urgencyCondition: {
    urgencyLevels: [UrgencyLevel.ROUTINE, UrgencyLevel.URGENT, UrgencyLevel.CRITICAL],
    allowOverride: false // 绝对禁止突破
  },
  enabled: true,
  category: '血型匹配',
  tags: ['Rh阴性', '血型隔离', '溶血反应'],
  author: '系统内置',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

/**
 * 规则4：急诊/危重患者扩大用血审批
 * 急诊/危重患者可突破常规用血限制，但须记录审批信息
 */
const ruleUrgentOverrideApproval: TransfusionRule = {
  ruleId: 'RULE-004',
  name: '急诊/危重扩大用血审批',
  description: '急诊或危重患者可突破常规用血限制，但必须记录扩大用血审批信息',
  version: '1.0.0',
  conditions: [
    {
      field: 'request.urgency',
      operator: ComparisonOperator.IN,
      value: [UrgencyLevel.URGENT, UrgencyLevel.CRITICAL],
      description: '申请紧急程度为急诊或危重'
    },
    {
      field: 'request.approvalStatus',
      operator: ComparisonOperator.NOT_EQUALS,
      value: 'approved',
      description: '申请未经批准'
    }
  ],
  conditionLogic: 'AND',
  action: {
    blockMessage: '急诊/危重患者扩大用血申请未经审批，请补充审批记录',
    suggestedAction: '请联系科室主任或医务科补充扩大用血审批手续，并在备注中说明紧急情况',
    severity: SeverityLevel.WARNING,
    logLevel: LogLevel.WARN,
    shouldBlock: false, // 急诊/危重情况可先行用血，后补审批
    reference: '《医疗机构临床用血管理办法》第二十条'
  },
  bloodProductCondition: {
    bloodProductTypes: [BloodProductType.RED_BLOOD_CELL, BloodProductType.WHOLE_BLOOD]
  },
  urgencyCondition: {
    urgencyLevels: [UrgencyLevel.URGENT, UrgencyLevel.CRITICAL],
    allowOverride: true
  },
  enabled: true,
  category: '审批管理',
  tags: ['急诊', '危重', '扩大用血', '审批'],
  author: '系统内置',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

/**
 * 规则5：交叉配血记录核查
 * 同一患者同一血型须有有效的交叉配血记录方可输血
 */
const ruleCrossMatchRecord: TransfusionRule = {
  ruleId: 'RULE-005',
  name: '交叉配血记录核查',
  description: '同一患者同一血型必须具有有效的交叉配血记录方可执行输血',
  version: '1.0.0',
  conditions: [
    {
      field: 'request.crossMatchId',
      operator: ComparisonOperator.IS_NULL,
      value: null,
      description: '申请单缺少交叉配血记录ID'
    }
  ],
  conditionLogic: 'AND',
  action: {
    blockMessage: '该患者本次输血申请缺少交叉配血记录，请先完成交叉配血试验',
    suggestedAction: '请通知输血科完成交叉配血试验，获取交叉配血记录ID后重新提交申请',
    severity: SeverityLevel.BLOCKING,
    logLevel: LogLevel.ERROR,
    shouldBlock: true,
    reference: '《临床输血技术规范》第五章第二十八条'
  },
  bloodProductCondition: {
    bloodProductTypes: [BloodProductType.RED_BLOOD_CELL, BloodProductType.WHOLE_BLOOD]
  },
  urgencyCondition: {
    urgencyLevels: [UrgencyLevel.ROUTINE, UrgencyLevel.URGENT, UrgencyLevel.CRITICAL],
    allowOverride: false
  },
  enabled: true,
  category: '配血管理',
  tags: ['交叉配血', '配血记录', '血型匹配'],
  author: '系统内置',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString()
};

/**
 * 获取所有内置规则
 */
export function getDefaultRules(): TransfusionRule[] {
  return [
    rule24HourVolumeLimit,
    ruleReservationExpiry,
    ruleRhNegativeIsolation,
    ruleUrgentOverrideApproval,
    ruleCrossMatchRecord
  ];
}

/**
 * 获取默认规则集
 */
export function getDefaultRuleSet(): RuleSet {
  return {
    name: '输血安全规则集',
    version: '1.0.0',
    description: '包含5条核心输血安全规则，用于核查输血申请的安全性，包括用血量限制、备血有效期、Rh阴性隔离、急诊扩大用血审批和交叉配血记录',
    rules: getDefaultRules(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

export default getDefaultRules;