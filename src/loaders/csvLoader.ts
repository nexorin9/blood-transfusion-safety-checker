/**
 * CSV/TSV 数据加载器
 * 用于加载输血申请单、患者档案、历史用血记录
 */

import * as fs from 'fs';
import * as path from 'path';
import {
  TransfusionRequest,
  PatientRecord,
  BloodUsageRecord,
  LoadOptions,
  ValidationResult,
  ValidationError,
  BloodProductType,
  UrgencyLevel,
  RhType,
  ABOType,
  Gender,
} from '../types';

export class CSVLoader<T> {
  private delimiter: string;
  private skipHeader: boolean;
  private fieldMapping: Record<string, string>;

  constructor(options?: LoadOptions) {
    this.delimiter = options?.delimiter || ',';
    this.skipHeader = options?.skipHeader ?? true;
    this.fieldMapping = options?.fieldMapping || {};
  }

  /**
   * 从文件路径加载数据
   */
  loadFromFile(filePath: string, options?: LoadOptions): T[] {
    if (!fs.existsSync(filePath)) {
      throw new Error(`文件不存在: ${filePath}`);
    }

    const content = fs.readFileSync(filePath, 'utf-8');

    return this.loadFromString(content, options);
  }

  /**
   * 从字符串内容加载数据
   */
  loadFromString(content: string, options?: LoadOptions): T[] {
    const delimiter = options?.delimiter || this.delimiter;
    const skipHeader = options?.skipHeader ?? this.skipHeader;
    const fieldMapping = options?.fieldMapping || this.fieldMapping;

    const lines = content.trim().split(/\r?\n/);

    if (lines.length === 0) {
      return [];
    }

    // 解析表头
    const headerLine = lines[0];
    const headers = this.parseLine(headerLine, delimiter);

    // 确定跳过的行数
    const startIndex = skipHeader ? 1 : 0;

    // 解析数据行
    const records: T[] = [];
    for (let i = startIndex; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const values = this.parseLine(line, delimiter);
      const record = this.mapToRecord(headers, values, fieldMapping);

      if (record) {
        records.push(record as unknown as T);
      }
    }

    return records;
  }

  /**
   * 解析CSV行，处理引号包裹的字段
   */
  private parseLine(line: string, delimiter: string): string[] {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
      const char = line[i];

      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          // 转义的引号
          current += '"';
          i++;
        } else {
          // 引号开始或结束
          inQuotes = !inQuotes;
        }
      } else if (char === delimiter && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }

    // 最后一列
    result.push(current.trim());

    return result;
  }

  /**
   * 将CSV行映射为对象
   */
  private mapToRecord(
    headers: string[],
    values: string[],
    fieldMapping: Record<string, string>
  ): Record<string, any> | null {
    const record: Record<string, any> = {};

    for (let i = 0; i < headers.length && i < values.length; i++) {
      let header = headers[i].trim();
      let value = values[i].trim();

      // 应用字段映射
      if (fieldMapping[header]) {
        header = fieldMapping[header];
      }

      // 跳过空值
      if (value === '' || value === '-') {
        continue;
      }

      record[header] = this.parseValue(value, header);
    }

    return record;
  }

  /**
   * 根据字段名解析值
   */
  private parseValue(value: string, fieldName: string): any {
    // 日期字段
    if (fieldName.toLowerCase().includes('time') ||
        fieldName.toLowerCase().includes('date') ||
        fieldName === 'createdAt' ||
        fieldName === 'updatedAt') {
      const date = new Date(value);
      if (!isNaN(date.getTime())) {
        return date;
      }
    }

    // 数值字段
    if (fieldName === 'volume' ||
        fieldName === 'age' ||
        fieldName === 'reservationHours') {
      const num = parseFloat(value);
      if (!isNaN(num)) {
        return num;
      }
    }

    // 布尔字段
    if (fieldName === 'adverseReaction') {
      return value === '是' || value === 'true' || value === '1' || value === '有';
    }

    // 数组字段（逗号分隔）
    if (fieldName === 'transfusionHistory' ||
        fieldName === 'allergyHistory' ||
        fieldName === 'infectiousHistory') {
      if (value) {
        return value.split(/[,，]/).map(s => s.trim()).filter(s => s);
      }
      return [];
    }

    return value;
  }

  /**
   * 验证数据完整性
   */
  validate(records: any[], requiredFields: string[]): ValidationResult {
    const errors: ValidationError[] = [];
    let validCount = 0;
    let invalidCount = 0;

    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      const rowNum = i + 2; // CSV行号（表头是第1行）

      let isValid = true;

      for (const field of requiredFields) {
        const value = record[field];
        if (value === undefined || value === null || value === '') {
          errors.push({
            row: rowNum,
            field: field,
            message: `缺少必填字段: ${field}`,
            value: value,
          });
          isValid = false;
        }
      }

      // 日期格式验证
      const dateFields = ['requestTime', 'usageTime', 'createdAt', 'updatedAt'];
      for (const field of dateFields) {
        if (record[field]) {
          const date = new Date(record[field]);
          if (isNaN(date.getTime())) {
            errors.push({
              row: rowNum,
              field: field,
              message: `日期格式错误: ${record[field]}`,
              value: record[field],
            });
            isValid = false;
          }
        }
      }

      if (isValid) {
        validCount++;
      } else {
        invalidCount++;
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      validCount,
      invalidCount,
    };
  }
}

/**
 * 输血申请单加载器
 */
export class TransfusionRequestLoader extends CSVLoader<TransfusionRequest> {
  constructor(options?: LoadOptions) {
    super(options);
  }

  loadFromFile(filePath: string, options?: LoadOptions): TransfusionRequest[] {
    const records = super.loadFromFile(filePath, options);
    return records.map(r => this.normalizeRecord(r));
  }

  loadFromString(content: string, options?: LoadOptions): TransfusionRequest[] {
    const records = super.loadFromString(content, options);
    return records.map(r => this.normalizeRecord(r));
  }

  private normalizeRecord(r: any): TransfusionRequest {
    return {
      requestId: r.requestId || r.申请单ID || r.id || '',
      patientId: r.patientId || r.患者ID || '',
      aboType: r.aboType || r.ABO血型 || r.abotype || 'O',
      rhType: r.rhType || r.RH血型 || r.rhtype || '阳性',
      bloodProductType: r.bloodProductType || r.血品类型 || r.bloodproducttype || BloodProductType.RED_BLOOD_CELL,
      volume: typeof r.volume === 'number' ? r.volume : (parseFloat(r.volume) || parseFloat(r.申请血量) || 0),
      requestTime: r.requestTime || r.申请时间 || new Date(),
      department: r.department || r.科室 || '',
      urgency: r.urgency || r.紧急程度 || UrgencyLevel.ROUTINE,
      doctor: r.doctor || r.申请医生 || '',
      reservationHours: r.reservationHours || r.备血有效期 || 24,
      crossMatchId: r.crossMatchId || r.交叉配血ID || undefined,
      approvalStatus: r.approvalStatus || r.审批状态 || 'pending',
      approver: r.approver || r.审批人 || undefined,
      notes: r.notes || r.备注 || undefined,
    };
  }

  validate(records: TransfusionRequest[]): ValidationResult {
    return super.validate(records, ['requestId', 'patientId', 'volume']);
  }
}

/**
 * 患者档案加载器
 */
export class PatientRecordLoader extends CSVLoader<PatientRecord> {
  constructor(options?: LoadOptions) {
    super(options);
  }

  loadFromFile(filePath: string, options?: LoadOptions): PatientRecord[] {
    const records = super.loadFromFile(filePath, options);
    return records.map(r => this.normalizeRecord(r));
  }

  loadFromString(content: string, options?: LoadOptions): PatientRecord[] {
    const records = super.loadFromString(content, options);
    return records.map(r => this.normalizeRecord(r));
  }

  private normalizeRecord(r: any): PatientRecord {
    // 处理历史输血记录
    let transfusionHistory: BloodUsageRecord[] = [];
    if (r.transfusionHistory && Array.isArray(r.transfusionHistory)) {
      transfusionHistory = r.transfusionHistory;
    } else if (r.history) {
      // 如果有嵌套的history字段
      try {
        transfusionHistory = typeof r.history === 'string'
          ? JSON.parse(r.history)
          : r.history;
      } catch {
        transfusionHistory = [];
      }
    }

    return {
      patientId: r.patientId || r.患者ID || '',
      name: r.name || r.姓名 || '',
      gender: r.gender || r.性别 || Gender.UNKNOWN,
      age: typeof r.age === 'number' ? r.age : (parseInt(r.age) || 0),
      aboType: r.aboType || r.ABO血型 || 'O',
      rhType: r.rhType || r.RH血型 || '阳性',
      ward: r.ward || r.病区 || r.科室 || '',
      bedNumber: r.bedNumber || r.床号 || undefined,
      diagnosis: r.diagnosis || r.诊断 || '',
      transfusionHistory,
      allergyHistory: r.allergyHistory || [],
      infectiousHistory: r.infectiousHistory || [],
      createdAt: r.createdAt || new Date(),
      updatedAt: r.updatedAt || new Date(),
    };
  }

  validate(records: PatientRecord[]): ValidationResult {
    return super.validate(records, ['patientId', 'name']);
  }
}

/**
 * 历史用血记录加载器
 */
export class BloodUsageRecordLoader extends CSVLoader<BloodUsageRecord> {
  constructor(options?: LoadOptions) {
    super(options);
  }

  loadFromFile(filePath: string, options?: LoadOptions): BloodUsageRecord[] {
    const records = super.loadFromFile(filePath, options);
    return records.map(r => this.normalizeRecord(r));
  }

  loadFromString(content: string, options?: LoadOptions): BloodUsageRecord[] {
    const records = super.loadFromString(content, options);
    return records.map(r => this.normalizeRecord(r));
  }

  private normalizeRecord(r: any): BloodUsageRecord {
    return {
      recordId: r.recordId || r.记录ID || r.id || '',
      patientId: r.patientId || r.患者ID || '',
      requestId: r.requestId || r.申请单ID || undefined,
      bloodProductType: r.bloodProductType || r.血品类型 || BloodProductType.RED_BLOOD_CELL,
      volume: typeof r.volume === 'number' ? r.volume : (parseFloat(r.volume) || parseFloat(r.用血量) || 0),
      usageTime: r.usageTime || r.用血时间 || new Date(),
      transfusionStartTime: r.transfusionStartTime || r.输血开始时间 || undefined,
      transfusionEndTime: r.transfusionEndTime || r.输血结束时间 || undefined,
      bloodBagNumber: r.bloodBagNumber || r.血袋编号 || undefined,
      department: r.department || r.科室 || '',
      performer: r.performer || r.执行人 || '',
      adverseReaction: r.adverseReaction || false,
      notes: r.notes || r.备注 || undefined,
    };
  }

  validate(records: BloodUsageRecord[]): ValidationResult {
    return super.validate(records, ['recordId', 'patientId', 'volume', 'usageTime']);
  }
}

/**
 * 创建示例CSV数据文件
 */
export function createSampleData(): {
  requests: string;
  patients: string;
  history: string;
} {
  // 示例输血申请单数据
  const requests = `申请单ID,患者ID,ABO血型,RH血型,血品类型,申请血量,申请时间,科室,紧急程度,申请医生,备血有效期,交叉配血ID
TR001,P001,A,阳性,红细胞,2,2024-04-22 09:00:00,血液科,常规,张医生,24,
TR002,P002,O,阳性,血浆,400,2024-04-22 10:30:00,ICU,危重,李医生,12,CM001
TR003,P003,B,阴性,红细胞,4,2024-04-22 11:00:00,心外科,急诊,王医生,24,
TR004,P004,AB,阳性,血小板,2,2024-04-22 14:00:00,肿瘤科,常规,赵医生,24,CM002
TR005,P005,O,阴性,红细胞,3,2024-04-22 15:30:00,急诊科,急诊,刘医生,12,
TR006,P001,A,阳性,红细胞,2,2024-04-22 16:00:00,血液科,常规,张医生,24,CM003
TR007,P006,B,阳性,全血,4,2024-04-22 08:00:00,普外科,常规,陈医生,24,
TR008,P007,O,阳性,血浆,200,2024-04-22 09:30:00,消化科,常规,周医生,24,
TR009,P008,A,阴性,红细胞,4,2024-04-22 12:00:00,血液科,危重,张医生,12,CM004
TR010,P009,AB,阳性,血小板,1,2024-04-22 13:30:00,ICU,急诊,李医生,12,`;

  // 示例患者档案数据
  const patients = `患者ID,姓名,性别,年龄,ABO血型,RH血型,病区,床号,诊断
P001,张三,男,45,A,阳性,血液科,001,再生障碍性贫血
P002,李四,女,62,O,阳性,ICU,008,消化道出血
P003,王五,男,55,B,阴性,心外科,012,先天性心脏病
P004,赵六,女,38,AB,阳性,肿瘤科,005,淋巴瘤
P005,孙七,男,28,O,阴性,急诊科,001,交通事故外伤
P006,周八,女,67,B,阳性,普外科,015,结肠癌
P007,吴九,男,72,O,阳性,消化科,003,肝硬化
P008,郑十,女,52,A,阴性,血液科,007,白血病
P009,钱十一,男,41,AB,阳性,ICU,010,急性胰腺炎`;

  // 示例历史用血记录
  const history = `记录ID,患者ID,申请单ID,血品类型,用血量,用血时间,血袋编号,科室,执行人,不良反应
UR001,P001,TR001,红细胞,2,2024-04-20 09:00:00,BAG001,血液科,李护士,无
UR002,P001,TR001,红细胞,2,2024-04-21 09:00:00,BAG002,血液科,李护士,无
UR003,P002,,血浆,400,2024-04-21 14:00:00,BAG003,ICU,王护士,无
UR004,P003,,红细胞,4,2024-04-20 16:00:00,BAG004,心外科,张护士,无
UR005,P007,,血浆,200,2024-04-21 10:00:00,BAG005,消化科,赵护士,无
UR006,P001,TR006,红细胞,2,2024-04-22 08:00:00,BAG006,血液科,李护士,无
UR007,P008,,红细胞,2,2024-04-19 11:00:00,BAG007,血液科,陈护士,无
UR008,P008,,红细胞,2,2024-04-20 11:00:00,BAG008,血液科,陈护士,无
UR009,P008,,红细胞,2,2024-04-21 11:00:00,BAG009,血液科,陈护士,无`;

  return { requests, patients, history };
}

// 导出默认实例工厂函数
export function createLoaders(options?: LoadOptions) {
  return {
    transfusionRequestLoader: new TransfusionRequestLoader(options),
    patientRecordLoader: new PatientRecordLoader(options),
    bloodUsageRecordLoader: new BloodUsageRecordLoader(options),
  };
}
