/**
 * 输血安全规则核查系统 - 数据类型定义
 */

// 血品类型枚举
export enum BloodProductType {
  RED_BLOOD_CELL = '红细胞',      // 红细胞
  PLASMA = '血浆',                 // 血浆
  PLATELET = '血小板',             // 血小板
  CRYOPRECIPITATE = '冷沉淀',      // 冷沉淀
  WHOLE_BLOOD = '全血',            // 全血
}

// 紧急程度枚举
export enum UrgencyLevel {
  ROUTINE = '常规',    // 常规
  URGENT = '急诊',     // 急诊
  CRITICAL = '危重',   // 危重
}

// RH血型枚举
export enum RhType {
  POSITIVE = '阳性',   // Rh阳性
  NEGATIVE = '阴性',   // Rh阴性
}

// ABO血型枚举
export enum ABOType {
  A = 'A',
  B = 'B',
  AB = 'AB',
  O = 'O',
}

// 性别枚举
export enum Gender {
  MALE = '男',
  FEMALE = '女',
  UNKNOWN = '未知',
}

// 输血申请单接口
export interface TransfusionRequest {
  // 申请单ID
  requestId: string;
  // 患者ID
  patientId: string;
  // ABO血型
  aboType: ABOType | string;
  // RH阴性/阳性
  rhType: RhType | string;
  // 申请血品类型
  bloodProductType: BloodProductType | string;
  // 申请血量（单位）
  volume: number;
  // 申请时间
  requestTime: Date | string;
  // 申请科室
  department: string;
  // 紧急程度
  urgency: UrgencyLevel | string;
  // 申请医生
  doctor: string;
  // 备血有效期（小时）
  reservationHours?: number;
  // 交叉配血记录ID（若有）
  crossMatchId?: string;
  // 审批状态
  approvalStatus?: 'pending' | 'approved' | 'rejected';
  // 审批人
  approver?: string;
  // 备注
  notes?: string;
}

// 患者档案接口
export interface PatientRecord {
  // 患者ID
  patientId: string;
  // 姓名
  name: string;
  // 性别
  gender: Gender | string;
  // 年龄
  age: number;
  // ABO血型
  aboType: ABOType | string;
  // RH阴性/阳性
  rhType: RhType | string;
  // 科室/病区
  ward: string;
  // 床号
  bedNumber?: string;
  // 诊断
  diagnosis: string;
  // 历史输血记录列表
  transfusionHistory: BloodUsageRecord[];
  // 过敏史
  allergyHistory?: string[];
  // 传染病史
  infectiousHistory?: string[];
  // 创建时间
  createdAt: Date | string;
  // 更新时间
  updatedAt: Date | string;
}

// 历史用血记录接口
export interface BloodUsageRecord {
  // 用血记录ID
  recordId: string;
  // 患者ID
  patientId: string;
  // 申请单ID
  requestId?: string;
  // 血品类型
  bloodProductType: BloodProductType | string;
  // 用血量（单位）
  volume: number;
  // 用血时间
  usageTime: Date | string;
  // 输血开始时间
  transfusionStartTime?: Date | string;
  // 输血结束时间
  transfusionEndTime?: Date | string;
  // 血袋编号
  bloodBagNumber?: string;
  // 执行科室
  department: string;
  // 执行人
  performer: string;
  // 不良反应标记
  adverseReaction?: boolean;
  // 备注
  notes?: string;
}

// 数据加载器接口
export interface DataLoader<T> {
  /**
   * 从文件路径加载数据
   * @param filePath 文件路径
   * @param options 加载选项
   */
  loadFromFile(filePath: string, options?: LoadOptions): T[];

  /**
   * 从字符串内容加载数据
   * @param content 字符串内容
   * @param options 加载选项
   */
  loadFromString(content: string, options?: LoadOptions): T[];

  /**
   * 验证数据完整性
   * @param records 数据记录
   */
  validate(records: T[]): ValidationResult;
}

// 数据加载选项
export interface LoadOptions {
  // 字段映射（CSV表头名 -> 接口字段名）
  fieldMapping?: Record<string, string>;
  // 日期格式
  dateFormat?: string;
  // 编码格式
  encoding?: string;
  // 分隔符（CSV默认逗号，TSV默认制表符）
  delimiter?: string;
  // 是否跳过表头行
  skipHeader?: boolean;
}

// 数据验证结果
export interface ValidationResult {
  // 是否有效
  valid: boolean;
  // 错误消息列表
  errors: ValidationError[];
  // 有效记录数
  validCount: number;
  // 无效记录数
  invalidCount: number;
}

// 验证错误
export interface ValidationError {
  // 行号
  row: number;
  // 字段名
  field: string;
  // 错误消息
  message: string;
  // 错误值
  value?: any;
}

