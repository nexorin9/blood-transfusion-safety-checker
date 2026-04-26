/**
 * 输血安全规则引擎核心
 * 纯确定性规则引擎，不依赖LLM
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  TransfusionRequest,
  PatientRecord,
  BloodUsageRecord,
  BloodProductType,
  UrgencyLevel,
  RhType,
} from '../types';
import {
  TransfusionRule,
  RuleCondition,
  ComparisonOperator,
  SeverityLevel,
  LogLevel,
  RuleEngineConfig,
  RuleSet,
  RULE_ENGINE_VERSION,
  RULE_SCHEMA_VERSION,
  VersionCheckResult,
} from '../types/rule';
import { localizeSeverity } from '../i18n';
import { NotifierManager, AlertPayload } from '../notifiers';

// 消息链中的单个消息节点
interface MessageChainNode {
  message: string;
  type: 'rule_trigger' | 'violation_detail' | 'suggested_action' | 'reference';
  ruleId?: string;
  timestamp?: string;
}

// 规则核查结果接口
export interface CheckResult {
  // 是否通过
  passed: boolean;
  // 拦截原因
  blockedReason?: string;
  // 违反的规则ID
  ruleId?: string;
  // 规则名称
  ruleName?: string;
  // 严重级别
  severity: SeverityLevel;
  // 建议操作
  suggestedAction?: string;
  // 规则引用依据
  reference?: string;
  // 消息链（完整的错误追踪链路）
  chain?: MessageChainNode[];
  // 触发条件的详细数据（用于调试）
  triggerData?: Record<string, any>;
}

// 整体核查结果接口
export interface OverallCheckResult {
  // 申请单ID
  requestId: string;
  // 患者ID
  patientId: string;
  // 申请单信息
  request?: TransfusionRequest;
  // 患者信息
  patient?: PatientRecord;
  // 各项规则核查结果
  results: CheckResult[];
  // 是否全部通过
  allPassed: boolean;
  // 拦截数量
  blockedCount: number;
  // 警告数量
  warningCount: number;
  // 核查时间
  checkedAt: Date;
  // 核查耗时（毫秒）
  elapsedMs?: number;
}

// 规则引擎类
export class RuleEngine {
  private rules: TransfusionRule[] = [];
  private config: RuleEngineConfig;
  private debugMode: boolean;
  private notifierManager: NotifierManager | null = null;

  constructor(config?: Partial<RuleEngineConfig>) {
    this.config = {
      rulesPath: config?.rulesPath || './rules',
      enableRules: config?.enableRules ?? true,
      debugMode: config?.debugMode ?? false,
      maxRecursionDepth: config?.maxRecursionDepth ?? 10,
    };
    this.debugMode = this.config.debugMode || false;
  }

  /**
   * 设置通知管理器
   */
  setNotifierManager(notifier: NotifierManager): void {
    this.notifierManager = notifier;
  }

  /**
   * 触发告警通知
   */
  private async sendNotification(result: OverallCheckResult): Promise<void> {
    if (!this.notifierManager || result.allPassed) {
      return;
    }

    const payload: AlertPayload = {
      alertType: result.allPassed ? 'PASS' : 'BLOCK',
      requestId: result.requestId,
      patientId: result.patientId,
      blockedCount: result.blockedCount,
      blockedRules: result.results
        .filter(r => !r.passed)
        .map(r => ({
          ruleId: r.ruleId || 'UNKNOWN',
          ruleName: r.ruleName || '未知规则',
          blockedReason: r.blockedReason || '',
          severity: r.severity,
        })),
      timestamp: result.checkedAt.toISOString(),
      message: result.allPassed
        ? '输血核查通过'
        : `输血核查拦截：${result.blockedCount} 条规则触发`,
    };

    try {
      await this.notifierManager.notify(payload);
      this.log('debug', `告警通知已发送: ${result.requestId}`);
    } catch (error) {
      this.log('warn', `告警通知发送失败: ${error}`);
    }
  }

  /**
   * 加载规则配置
   */
  loadRules(configPath?: string): void {
    const rulesPath = configPath || this.config.rulesPath;

    if (fs.existsSync(rulesPath)) {
      const stat = fs.statSync(rulesPath);

      if (stat.isDirectory()) {
        // 加载目录下所有 JSON 文件
        const files = fs.readdirSync(rulesPath).filter(f => f.endsWith('.json'));
        for (const file of files) {
          const filePath = path.join(rulesPath, file);
          this.loadRuleFile(filePath);
        }
      } else if (stat.isFile()) {
        // 加载单个文件
        this.loadRuleFile(rulesPath);
      }
    }

    // 如果没有加载到规则，使用内置默认规则
    if (this.rules.length === 0) {
      this.rules = this.getDefaultRules();
    }

    this.log('debug', `加载了 ${this.rules.length} 条规则`);
  }

  /**
   * 从文件加载规则
   */
  private loadRuleFile(filePath: string): void {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      const data = JSON.parse(content);

      if (data.rules && Array.isArray(data.rules)) {
        // RuleSet 格式
        this.rules.push(...data.rules.filter((r: TransfusionRule) => r.enabled !== false));
      } else if (data.ruleId) {
        // 单条规则格式
        if (data.enabled !== false) {
          this.rules.push(data);
        }
      }
    } catch (error) {
      this.log('error', `加载规则文件失败: ${filePath}, 错误: ${error}`);
    }
  }

  /**
   * 获取内置默认规则
   */
  private getDefaultRules(): TransfusionRule[] {
    const now = new Date().toISOString();

    return [
      // 规则1：24小时用血量上限（全血/红细胞≤4单位）
      {
        ruleId: 'RULE-001',
        name: '24小时用血量上限',
        description: '全血或红细胞类制品，24小时内用量不得超过4单位（急诊/危重可申请审批突破）',
        version: '1.0.0',
        conditions: [
          {
            field: 'request.bloodProductType',
            operator: ComparisonOperator.IN,
            value: [BloodProductType.RED_BLOOD_CELL, BloodProductType.WHOLE_BLOOD],
            description: '适用于全血和红细胞',
          },
          {
            field: 'calculated.usage24h',
            operator: ComparisonOperator.GREATER_THAN,
            value: 4,
            description: '24小时内用量超过4单位',
          },
        ],
        conditionLogic: 'AND',
        action: {
          blockMessage: '24小时内累计用血量已超过4单位上限（全血/红细胞类），请评估病情必要性或申请特殊审批。',
          suggestedAction: '评估患者病情是否必须继续输血，如确需应申请医务科/血库特殊审批。',
          severity: SeverityLevel.BLOCKING,
          logLevel: LogLevel.WARN,
          shouldBlock: true,
          reference: '《临床输血技术规范》第二章第五条',
        },
        bloodProductCondition: {
          bloodProductTypes: [BloodProductType.RED_BLOOD_CELL, BloodProductType.WHOLE_BLOOD],
        },
        urgencyCondition: {
          urgencyLevels: [UrgencyLevel.ROUTINE, UrgencyLevel.URGENT, UrgencyLevel.CRITICAL],
          allowOverride: true, // 允许急诊/危重突破但需审批
        },
        enabled: true,
        category: '剂量限制',
        tags: ['24小时限制', '用血量', '红细胞', '全血'],
        createdAt: now,
        updatedAt: now,
        author: '系统内置',
      },

      // 规则2：备血有效期
      {
        ruleId: 'RULE-002',
        name: '备血有效期核查',
        description: '备血应在规定时间内使用，超时需重新申请',
        version: '1.0.0',
        conditions: [
          {
            field: 'request.reservationHours',
            operator: ComparisonOperator.LESS_THAN,
            value: 1,
            description: '备血有效期不足1小时',
          },
        ],
        conditionLogic: 'AND',
        action: {
          blockMessage: '备血已超过有效期，请重新申请备血。',
          suggestedAction: '联系血库重新申请备血，或使用急诊绿色通道。',
          severity: SeverityLevel.WARNING,
          logLevel: LogLevel.INFO,
          shouldBlock: false,
          reference: '血库管理制度',
        },
        bloodProductCondition: {
          bloodProductTypes: [],
        },
        urgencyCondition: {
          urgencyLevels: [UrgencyLevel.ROUTINE, UrgencyLevel.URGENT, UrgencyLevel.CRITICAL],
        },
        enabled: true,
        category: '有效期管理',
        tags: ['备血', '有效期'],
        createdAt: now,
        updatedAt: now,
        author: '系统内置',
      },

      // 规则3：Rh阴性患者必须使用Rh阴性血
      {
        ruleId: 'RULE-003',
        name: 'Rh阴性血型匹配',
        description: 'Rh阴性患者必须使用Rh阴性血液制品，防止溶血反应',
        version: '1.0.0',
        conditions: [
          {
            field: 'patient.rhType',
            operator: ComparisonOperator.EQUALS,
            value: RhType.NEGATIVE,
            description: '患者为Rh阴性血型',
          },
          {
            field: 'request.rhType',
            operator: ComparisonOperator.NOT_EQUALS,
            value: RhType.NEGATIVE,
            description: '申请的血制品为Rh阳性',
          },
        ],
        conditionLogic: 'AND',
        action: {
          blockMessage: '患者为Rh阴性血型，必须使用Rh阴性血液制品！使用Rh阳性血可能导致严重溶血反应。',
          suggestedAction: '立即停止当前申请，联系血库申请Rh阴性血制品。如为急诊抢救，可启动Rh阴性急输预案。',
          severity: SeverityLevel.CRITICAL,
          logLevel: LogLevel.ERROR,
          shouldBlock: true,
          reference: '《临床输血技术规范》第三章第十条',
        },
        bloodProductCondition: {
          bloodProductTypes: [BloodProductType.RED_BLOOD_CELL, BloodProductType.WHOLE_BLOOD, BloodProductType.PLASMA],
        },
        urgencyCondition: {
          urgencyLevels: [UrgencyLevel.ROUTINE, UrgencyLevel.URGENT, UrgencyLevel.CRITICAL],
        },
        enabled: true,
        category: '血型匹配',
        tags: ['Rh阴性', '血型匹配', '溶血反应'],
        createdAt: now,
        updatedAt: now,
        author: '系统内置',
      },

      // 规则4：急诊/危重患者可突破常规限制
      {
        ruleId: 'RULE-004',
        name: '紧急用血审批通道',
        description: '急诊或危重患者因抢救需要可突破常规用血限制，但须事后补办审批手续',
        version: '1.0.0',
        conditions: [
          {
            field: 'request.urgency',
            operator: ComparisonOperator.IN,
            value: [UrgencyLevel.URGENT, UrgencyLevel.CRITICAL],
            description: '急诊或危重患者',
          },
          {
            field: 'calculated.usage24h',
            operator: ComparisonOperator.GREATER_THAN,
            value: 4,
            description: '24小时内用量超过常规上限',
          },
        ],
        conditionLogic: 'AND',
        action: {
          blockMessage: '急诊/危重患者抢救用血已超出常规限制，系统已记录并开启绿色通道。请在24小时内补办审批手续。',
          suggestedAction: '立即电话通知医务科/血库主任，口头同意后先行用血，24小时内补办书面审批。',
          severity: SeverityLevel.WARNING,
          logLevel: LogLevel.INFO,
          shouldBlock: false, // 不拦截，只记录和提醒
          reference: '急诊用血管理制度',
        },
        bloodProductCondition: {
          bloodProductTypes: [],
        },
        urgencyCondition: {
          urgencyLevels: [UrgencyLevel.URGENT, UrgencyLevel.CRITICAL],
        },
        enabled: true,
        category: '特殊审批',
        tags: ['急诊', '危重', '抢救用血', '绿色通道'],
        createdAt: now,
        updatedAt: now,
        author: '系统内置',
      },

      // 规则5：同一患者同一血型须有交叉配血记录
      {
        ruleId: 'RULE-005',
        name: '交叉配血核查',
        description: '同一患者同一血型再次用血时，必须有有效的交叉配血记录',
        version: '1.0.0',
        conditions: [
          {
            field: 'request.crossMatchId',
            operator: ComparisonOperator.IS_NULL,
            value: null,
            description: '缺少交叉配血记录',
          },
          {
            field: 'patient.transfusionHistory',
            operator: ComparisonOperator.NOT_EQUALS,
            value: [],
            description: '患者有历史输血记录',
          },
        ],
        conditionLogic: 'AND',
        action: {
          blockMessage: '该患者有历史输血记录但本次申请缺少交叉配血记录，必须完成交叉配血试验方可输血。',
          suggestedAction: '立即联系血库进行交叉配血试验，取得配血单号后重新提交申请。',
          severity: SeverityLevel.BLOCKING,
          logLevel: LogLevel.WARN,
          shouldBlock: true,
          reference: '《临床输血技术规范》第四章第十五条',
        },
        bloodProductCondition: {
          bloodProductTypes: [BloodProductType.RED_BLOOD_CELL, BloodProductType.WHOLE_BLOOD],
        },
        urgencyCondition: {
          urgencyLevels: [UrgencyLevel.ROUTINE, UrgencyLevel.URGENT],
          allowOverride: false,
        },
        enabled: true,
        category: '配血管理',
        tags: ['交叉配血', '配血记录'],
        createdAt: now,
        updatedAt: now,
        author: '系统内置',
      },

      // 规则6：血浆输注适应症
      {
        ruleId: 'RULE-006',
        name: '血浆输注适应症',
        description: '血浆输注应有明确的适应症，避免浪费',
        version: '1.0.0',
        conditions: [
          {
            field: 'request.bloodProductType',
            operator: ComparisonOperator.EQUALS,
            value: BloodProductType.PLASMA,
            description: '申请血浆',
          },
          {
            field: 'request.volume',
            operator: ComparisonOperator.LESS_THAN,
            value: 100,
            description: '血浆用量小于100ml',
          },
        ],
        conditionLogic: 'AND',
        action: {
          blockMessage: '血浆输注量过少（<100ml），可能无法达到治疗效果，请确认适应症是否充分。',
          suggestedAction: '复核血浆输注指征，如为小剂量输注请在备注中说明原因。',
          severity: SeverityLevel.INFO,
          logLevel: LogLevel.INFO,
          shouldBlock: false,
          reference: '血浆输注指南',
        },
        bloodProductCondition: {
          bloodProductTypes: [BloodProductType.PLASMA],
        },
        urgencyCondition: {
          urgencyLevels: [UrgencyLevel.ROUTINE],
        },
        enabled: true,
        category: '适应症管理',
        tags: ['血浆', '适应症'],
        createdAt: now,
        updatedAt: now,
        author: '系统内置',
      },

      // 规则7：血小板输注阈值
      {
        ruleId: 'RULE-007',
        name: '血小板输注阈值',
        description: '血小板输注应符合计数阈值要求',
        version: '1.0.0',
        conditions: [
          {
            field: 'request.bloodProductType',
            operator: ComparisonOperator.EQUALS,
            value: BloodProductType.PLATELET,
            description: '申请血小板',
          },
        ],
        conditionLogic: 'AND',
        action: {
          blockMessage: '血小板输注申请已记录，请确认患者血小板计数是否符合输注指征（通常<20×10^9/L或活动性出血）。',
          suggestedAction: '在备注中提供患者血小板计数检测值，以便血库评估。',
          severity: SeverityLevel.INFO,
          logLevel: LogLevel.INFO,
          shouldBlock: false,
          reference: '血小板输注指南',
        },
        bloodProductCondition: {
          bloodProductTypes: [BloodProductType.PLATELET],
        },
        urgencyCondition: {
          urgencyLevels: [UrgencyLevel.ROUTINE, UrgencyLevel.URGENT, UrgencyLevel.CRITICAL],
        },
        enabled: true,
        category: '适应症管理',
        tags: ['血小板', '适应症', '阈值'],
        createdAt: now,
        updatedAt: now,
        author: '系统内置',
      },
    ];
  }

  /**
   * 核查输血申请
   */
  async evaluate(
    request: TransfusionRequest,
    patient: PatientRecord,
    history: BloodUsageRecord[]
  ): Promise<OverallCheckResult> {
    const startTime = Date.now();
    const results: CheckResult[] = [];
    let blockedCount = 0;
    let warningCount = 0;

    // 计算辅助数据
    const calculated = this.calculateAuxiliaryData(request, patient, history);

    // 遍历所有启用的规则
    for (const rule of this.rules) {
      if (!rule.enabled) continue;

      // 检查血品类型适用性
      if (!this.isBloodProductApplicable(rule, request)) continue;

      // 检查紧急程度适用性
      if (!this.isUrgencyApplicable(rule, request)) continue;

      // 评估条件
      const conditionMet = this.evaluateConditions(rule, request, patient, history, calculated);

      if (conditionMet) {
        // 构建触发数据（用于调试和追踪）
        const triggerData: Record<string, any> = {
          bloodProductType: request.bloodProductType,
          volume: request.volume,
          urgency: request.urgency,
          usage24h: calculated.usage24h,
          patientRhType: patient.rhType,
          requestRhType: request.rhType,
        };

        const checkResult: CheckResult = {
          passed: !rule.action.shouldBlock,
          blockedReason: rule.action.blockMessage,
          ruleId: rule.ruleId,
          ruleName: rule.name,
          severity: rule.action.severity,
          suggestedAction: rule.action.suggestedAction,
          reference: rule.action.reference,
          chain: this.buildChain(rule, triggerData),
          triggerData,
        };

        results.push(checkResult);

        if (rule.action.shouldBlock) {
          blockedCount++;
        } else if (rule.action.severity === SeverityLevel.WARNING) {
          warningCount++;
        }

        this.log('debug', `规则触发: ${rule.ruleId} - ${rule.name}`);
      }
    }

    const elapsedMs = Date.now() - startTime;

    const overallResult: OverallCheckResult = {
      requestId: request.requestId,
      patientId: patient.patientId,
      request,
      patient,
      results,
      allPassed: blockedCount === 0,
      blockedCount,
      warningCount,
      checkedAt: new Date(),
      elapsedMs,
    };

    // 触发告警通知（异步，不阻塞结果返回）
    this.sendNotification(overallResult).catch(() => {
      // 忽略通知错误，不影响主流程
    });

    return overallResult;
  }

  /**
   * 计算辅助数据
   */
  private calculateAuxiliaryData(
    request: TransfusionRequest,
    patient: PatientRecord,
    history: BloodUsageRecord[]
  ): Record<string, any> {
    const usage24h = this.calculateUsage24h(request.patientId, request.requestTime, history);

    return {
      usage24h,
    };
  }

  /**
   * 计算24小时内用量
   */
  calculateUsage24h(
    patientId: string,
    requestTime: Date | string,
    history: BloodUsageRecord[]
  ): number {
    const requestDate = new Date(requestTime);
    const cutoffTime = new Date(requestDate.getTime() - 24 * 60 * 60 * 1000);

    let totalVolume = 0;

    for (const record of history) {
      if (record.patientId !== patientId) continue;

      const usageDate = new Date(record.usageTime);
      if (usageDate >= cutoffTime && usageDate <= requestDate) {
        // 只统计全血和红细胞的用量
        if (
          record.bloodProductType === BloodProductType.RED_BLOOD_CELL ||
          record.bloodProductType === BloodProductType.WHOLE_BLOOD
        ) {
          totalVolume += record.volume;
        }
      }
    }

    return totalVolume;
  }

  /**
   * 评估规则条件
   */
  private evaluateConditions(
    rule: TransfusionRule,
    request: TransfusionRequest,
    patient: PatientRecord,
    history: BloodUsageRecord[],
    calculated: Record<string, any>
  ): boolean {
    const conditions = rule.conditions;
    const logic = rule.conditionLogic || 'AND';

    const results: boolean[] = [];

    for (const condition of conditions) {
      const result = this.evaluateCondition(condition, request, patient, history, calculated);
      results.push(result);
    }

    if (logic === 'AND') {
      return results.every(r => r);
    } else {
      return results.some(r => r);
    }
  }

  /**
   * 评估单个条件
   */
  private evaluateCondition(
    condition: RuleCondition,
    request: TransfusionRequest,
    patient: PatientRecord,
    history: BloodUsageRecord[],
    calculated: Record<string, any>
  ): boolean {
    const { field, operator, value } = condition;

    // 获取字段值
    const fieldValue = this.getFieldValue(field, request, patient, history, calculated);

    return this.compareValues(fieldValue, operator, value);
  }

  /**
   * 获取字段值
   */
  private getFieldValue(
    field: string,
    request: TransfusionRequest,
    patient: PatientRecord,
    history: BloodUsageRecord[],
    calculated: Record<string, any>
  ): any {
    // 首先检查 calculated 数据（计算得出的辅助数据）
    if (field.startsWith('calculated.')) {
      const key = field.replace('calculated.', '');
      return calculated[key];
    }

    // 检查 request 字段
    if (field.startsWith('request.')) {
      const key = field.replace('request.', '');
      return (request as any)[key];
    }

    // 检查 patient 字段
    if (field.startsWith('patient.')) {
      const key = field.replace('patient.', '');
      return (patient as any)[key];
    }

    // 检查 history 字段（目前仅支持获取历史记录数量）
    if (field.startsWith('history.')) {
      const key = field.replace('history.', '');
      if (key === 'count') {
        return history.filter(h => h.patientId === patient.patientId).length;
      }
      if (key === 'totalVolume') {
        return history
          .filter(h => h.patientId === patient.patientId)
          .reduce((sum, h) => sum + h.volume, 0);
      }
    }

    // 直接字段名（尝试从 request 获取）
    return (request as any)[field];
  }

  /**
   * 比较值
   */
  private compareValues(fieldValue: any, operator: ComparisonOperator, compareValue: any): boolean {
    // 处理空值情况
    if (fieldValue === null || fieldValue === undefined || fieldValue === '') {
      if (operator === ComparisonOperator.IS_NULL) {
        return true;
      }
      return false;
    }

    if (operator === ComparisonOperator.IS_NOT_NULL) {
      return fieldValue !== null && fieldValue !== undefined;
    }

    // 数值比较
    switch (operator) {
      case ComparisonOperator.EQUALS:
        return fieldValue === compareValue;

      case ComparisonOperator.NOT_EQUALS:
        // 处理数组和对象的深度比较
        if (Array.isArray(fieldValue) && Array.isArray(compareValue)) {
          return JSON.stringify(fieldValue) !== JSON.stringify(compareValue);
        }
        if (typeof fieldValue === 'object' && typeof compareValue === 'object') {
          return JSON.stringify(fieldValue) !== JSON.stringify(compareValue);
        }
        return fieldValue !== compareValue;

      case ComparisonOperator.GREATER_THAN:
        return typeof fieldValue === 'number' && fieldValue > compareValue;

      case ComparisonOperator.GREATER_THAN_OR_EQUALS:
        return typeof fieldValue === 'number' && fieldValue >= compareValue;

      case ComparisonOperator.LESS_THAN:
        return typeof fieldValue === 'number' && fieldValue < compareValue;

      case ComparisonOperator.LESS_THAN_OR_EQUALS:
        return typeof fieldValue === 'number' && fieldValue <= compareValue;

      case ComparisonOperator.IN:
        if (Array.isArray(compareValue)) {
          return compareValue.includes(fieldValue);
        }
        return false;

      case ComparisonOperator.NOT_IN:
        if (Array.isArray(compareValue)) {
          return !compareValue.includes(fieldValue);
        }
        return true;

      case ComparisonOperator.CONTAINS:
        return String(fieldValue).includes(String(compareValue));

      case ComparisonOperator.NOT_CONTAINS:
        return !String(fieldValue).includes(String(compareValue));

      case ComparisonOperator.BETWEEN:
        if (Array.isArray(compareValue) && compareValue.length === 2) {
          const num = Number(fieldValue);
          return num >= compareValue[0] && num <= compareValue[1];
        }
        return false;

      default:
        return false;
    }
  }

  /**
   * 检查血品类型是否适用
   */
  private isBloodProductApplicable(rule: TransfusionRule, request: TransfusionRequest): boolean {
    const { bloodProductCondition } = rule;

    // 空数组表示全部适用
    if (!bloodProductCondition.bloodProductTypes || bloodProductCondition.bloodProductTypes.length === 0) {
      return true;
    }

    // 检查是否在适用列表中
    if (!bloodProductCondition.bloodProductTypes.includes(request.bloodProductType)) {
      return false;
    }

    // 检查是否在排除列表中
    if (bloodProductCondition.excludeBloodProductTypes?.includes(request.bloodProductType)) {
      return false;
    }

    return true;
  }

  /**
   * 检查紧急程度是否适用
   */
  private isUrgencyApplicable(rule: TransfusionRule, request: TransfusionRequest): boolean {
    const { urgencyCondition } = rule;

    // 空数组表示全部适用
    if (!urgencyCondition.urgencyLevels || urgencyCondition.urgencyLevels.length === 0) {
      return true;
    }

    return urgencyCondition.urgencyLevels.includes(request.urgency);
  }

  /**
   * 生成拦截原因描述
   */
  private generateBlockReason(rule: TransfusionRule): string {
    return rule.action.blockMessage;
  }

  /**
   * 构建完整的消息链：从触发规则 → 违规详情 → 建议操作 → 参考依据
   */
  private buildChain(rule: TransfusionRule, triggerData?: Record<string, any>): MessageChainNode[] {
    const now = new Date().toISOString();
    const chain: MessageChainNode[] = [];

    // 节点1：触发规则
    chain.push({
      message: `触发规则: ${rule.name} (${rule.ruleId})`,
      type: 'rule_trigger',
      ruleId: rule.ruleId,
      timestamp: now,
    });

    // 节点2：违规详情
    chain.push({
      message: rule.action.blockMessage,
      type: 'violation_detail',
      ruleId: rule.ruleId,
      timestamp: now,
    });

    // 节点3：建议操作
    if (rule.action.suggestedAction) {
      chain.push({
        message: `建议操作: ${rule.action.suggestedAction}`,
        type: 'suggested_action',
        ruleId: rule.ruleId,
        timestamp: now,
      });
    }

    // 节点4：参考依据
    if (rule.action.reference) {
      chain.push({
        message: `参考依据: ${rule.action.reference}`,
        type: 'reference',
        ruleId: rule.ruleId,
        timestamp: now,
      });
    }

    // 节点5：附加数据（用于调试）
    if (triggerData && Object.keys(triggerData).length > 0) {
      chain.push({
        message: `触发数据: ${JSON.stringify(triggerData)}`,
        type: 'violation_detail',
        ruleId: rule.ruleId,
        timestamp: now,
      });
    }

    return chain;
  }

  /**
   * 日志记录
   */
  private log(level: 'debug' | 'info' | 'warn' | 'error', message: string): void {
    if (this.debugMode || level === 'error' || level === 'warn') {
      const timestamp = new Date().toISOString();
      console.log(`[${timestamp}] [${level.toUpperCase()}] ${message}`);
    }
  }

  /**
   * 获取所有规则
   */
  getRules(): TransfusionRule[] {
    return [...this.rules];
  }

  /**
   * 获取启用的规则
   */
  getEnabledRules(): TransfusionRule[] {
    return this.rules.filter(r => r.enabled);
  }

  /**
   * 启用/禁用规则
   */
  setRuleEnabled(ruleId: string, enabled: boolean): boolean {
    const rule = this.rules.find(r => r.ruleId === ruleId);
    if (rule) {
      rule.enabled = enabled;
      return true;
    }
    return false;
  }

  /**
   * 获取规则分类统计
   */
  getRuleStats(): Record<string, number> {
    const stats: Record<string, number> = {};

    for (const rule of this.rules) {
      if (!stats[rule.category]) {
        stats[rule.category] = 0;
      }
      stats[rule.category]++;
    }

    return stats;
  }

  /**
   * 获取规则引擎版本
   */
  getVersion(): string {
    return RULE_ENGINE_VERSION;
  }

  /**
   * 获取规则Schema版本
   */
  getSchemaVersion(): string {
    return RULE_SCHEMA_VERSION;
  }

  /**
   * 检查版本兼容性
   */
  checkVersionCompatibility(): VersionCheckResult {
    const warnings: string[] = [];

    // 检查所有规则的版本是否与引擎兼容
    for (const rule of this.rules) {
      if (rule.version && rule.version !== RULE_SCHEMA_VERSION) {
        // 主版本号相同则兼容
        const ruleMajor = rule.version.split('.')[0];
        const schemaMajor = RULE_SCHEMA_VERSION.split('.')[0];

        if (ruleMajor !== schemaMajor) {
          warnings.push(
            `规则 ${rule.ruleId} (${rule.name}) 的版本 ${rule.version} 与引擎Schema版本 ${RULE_SCHEMA_VERSION} 不兼容`
          );
        }
      }
    }

    return {
      compatible: warnings.length === 0,
      engineVersion: RULE_ENGINE_VERSION,
      schemaVersion: RULE_SCHEMA_VERSION,
      warnings,
    };
  }
}

/**
 * 创建规则引擎实例（便捷函数）
 */
export function createRuleEngine(config?: Partial<RuleEngineConfig>): RuleEngine {
  const engine = new RuleEngine(config);
  engine.loadRules();
  return engine;
}

/**
 * 格式化核查结果为控制台输出字符串
 */
export function toConsoleString(result: OverallCheckResult): string {
  const lines: string[] = [];
  const border = '═'.repeat(60);

  lines.push(`\n${border}`);
  lines.push(`  输血安全核查报告`);
  lines.push(`  申请单: ${result.requestId}  |  患者: ${result.patientId}`);
  lines.push(`  核查时间: ${result.checkedAt.toLocaleString('zh-CN')}`);
  lines.push(border);

  if (result.allPassed) {
    lines.push(`  ✓ 核查通过 (${result.results.length} 项检查均无异议)`);
  } else {
    lines.push(`  ✗ 核查拦截 (${result.blockedCount} 项拦截, ${result.warningCount} 项警告)`);
  }

  lines.push('');

  // 显示各项检查结果
  for (const check of result.results) {
    if (!check.passed || check.severity === SeverityLevel.WARNING || check.severity === SeverityLevel.INFO) {
      const icon = check.passed ? '⚠' : '✗';
      lines.push(`  ${icon} [${check.ruleId}] ${check.ruleName}`);
      lines.push(`    级别: ${localizeSeverity(check.severity)}`);

      if (check.blockedReason) {
        lines.push(`    原因: ${check.blockedReason}`);
      }

      if (check.suggestedAction) {
        lines.push(`    建议: ${check.suggestedAction}`);
      }

      if (check.reference) {
        lines.push(`    依据: ${check.reference}`);
      }

      // 显示完整消息链
      if (check.chain && check.chain.length > 0) {
        lines.push(`    --- 完整消息链 ---`);
        check.chain.forEach((node, idx) => {
          lines.push(`    [${idx + 1}] ${node.message}`);
        });
      }

      lines.push('');
    }
  }

  lines.push(border);

  return lines.join('\n');
}

/**
 * 格式化核查结果为JSON对象
 */
export function toJSON(result: OverallCheckResult): object {
  return {
    requestId: result.requestId,
    patientId: result.patientId,
    allPassed: result.allPassed,
    blockedCount: result.blockedCount,
    warningCount: result.warningCount,
    checkedAt: result.checkedAt.toISOString(),
    results: result.results.map(r => ({
      passed: r.passed,
      ruleId: r.ruleId,
      ruleName: r.ruleName,
      severity: r.severity,
      blockedReason: r.blockedReason,
      suggestedAction: r.suggestedAction,
      reference: r.reference,
      chain: r.chain || [],
      triggerData: r.triggerData || {},
    })),
  };
}
