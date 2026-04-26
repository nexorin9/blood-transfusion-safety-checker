/**
 * 输血安全规则核查系统 - 日志模块
 * 记录每次核查的时间、输入参数、结果
 */

import * as fs from 'fs';
import * as path from 'path';
import { TransfusionRequest } from '../types';

// 定义简化的 OverallCheckResult 类型（避免循环导入）
interface CheckResultBasic {
  passed: boolean;
  ruleId?: string;
  ruleName?: string;
  blockedReason?: string;
  severity?: string;
}

interface OverallCheckResultBasic {
  requestId: string;
  patientId: string;
  allPassed: boolean;
  blockedCount: number;
  passedCount: number;
  results: CheckResultBasic[];
  checkedAt: Date | string;
  elapsedMs?: number;
}

// 日志级别
export enum LogLevel {
  DEBUG = 'DEBUG',
  INFO = 'INFO',
  WARN = 'WARN',
  ERROR = 'ERROR',
}

// 日志条目接口
export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  requestId?: string;
  patientId?: string;
  request?: Partial<TransfusionRequest>;
  result?: Partial<OverallCheckResultBasic>;
  duration?: number; // 耗时（毫秒）
  error?: string;
}

// 单次核查日志内容
export interface CheckLogEntry {
  timestamp: string;
  requestId: string;
  patientId: string;
  request: {
    aboType: string;
    rhType: string;
    bloodProductType: string;
    volume: number;
    urgency: string;
    department: string;
    doctor: string;
  };
  result: {
    allPassed: boolean;
    blockedCount: number;
    passedCount: number;
    blockedRules: Array<{
      ruleId: string;
      ruleName: string;
      blockedReason: string;
      severity: string;
    }>;
  };
  duration: number;
  status: 'PASS' | 'BLOCK';
}

class Logger {
  private logsDir: string;
  private currentDate: string;
  private logFile: string;
  private logStream: fs.WriteStream | null = null;
  private minLevel: LogLevel;

  constructor(logsDir: string = './logs', minLevel: LogLevel = LogLevel.INFO) {
    this.logsDir = logsDir;
    this.minLevel = minLevel;
    this.currentDate = this.getDateString(new Date());
    this.logFile = path.join(this.logsDir, `check-${this.currentDate}.log`);
    this.ensureLogDirectory();
  }

  /**
   * 获取日期字符串（YYYY-MM-DD）
   */
  private getDateString(date: Date): string {
    return date.toISOString().split('T')[0];
  }

  /**
   * 确保日志目录存在
   */
  private ensureLogDirectory(): void {
    if (!fs.existsSync(this.logsDir)) {
      fs.mkdirSync(this.logsDir, { recursive: true });
    }
  }

  /**
   * 获取日志流
   */
  private getLogStream(): fs.WriteStream {
    // 检查是否需要切换日志文件（日期变化）
    const today = this.getDateString(new Date());
    if (today !== this.currentDate) {
      this.currentDate = today;
      this.logFile = path.join(this.logsDir, `check-${this.currentDate}.log`);
      if (this.logStream) {
        this.logStream.end();
        this.logStream = null;
      }
    }

    if (!this.logStream) {
      this.ensureLogDirectory();
      this.logStream = fs.createWriteStream(this.logFile, { flags: 'a', encoding: 'utf-8' });
    }

    return this.logStream;
  }

  /**
   * 写日志到文件
   */
  private writeLog(entry: LogEntry): void {
    const stream = this.getLogStream();
    const logLine = JSON.stringify(entry) + '\n';
    stream.write(logLine);
  }

  /**
   * 检查日志级别是否满足
   */
  private shouldLog(level: LogLevel): boolean {
    const levels = [LogLevel.DEBUG, LogLevel.INFO, LogLevel.WARN, LogLevel.ERROR];
    const currentLevelIndex = levels.indexOf(this.minLevel);
    const entryLevelIndex = levels.indexOf(level);
    return entryLevelIndex >= currentLevelIndex;
  }

  /**
   * 记录DEBUG级别日志
   */
  debug(message: string, context?: Partial<LogEntry>): void {
    if (!this.shouldLog(LogLevel.DEBUG)) return;
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: LogLevel.DEBUG,
      message,
      ...context,
    };
    this.writeLog(entry);
    console.debug(`[DEBUG] ${message}`);
  }

  /**
   * 记录INFO级别日志
   */
  info(message: string, context?: Partial<LogEntry>): void {
    if (!this.shouldLog(LogLevel.INFO)) return;
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: LogLevel.INFO,
      message,
      ...context,
    };
    this.writeLog(entry);
    console.info(`[INFO] ${message}`);
  }

  /**
   * 记录WARN级别日志
   */
  warn(message: string, context?: Partial<LogEntry>): void {
    if (!this.shouldLog(LogLevel.WARN)) return;
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: LogLevel.WARN,
      message,
      ...context,
    };
    this.writeLog(entry);
    console.warn(`[WARN] ${message}`);
  }

  /**
   * 记录ERROR级别日志
   */
  error(message: string, error?: Error, context?: Partial<LogEntry>): void {
    if (!this.shouldLog(LogLevel.ERROR)) return;
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: LogLevel.ERROR,
      message,
      error: error?.stack || error?.message,
      ...context,
    };
    this.writeLog(entry);
    console.error(`[ERROR] ${message}`, error ? error.message : '');
  }

  /**
   * 记录核查日志
   */
  logCheck(request: TransfusionRequest, result: OverallCheckResultBasic, durationMs?: number): void {
    const blockedRules = result.results
      .filter((r: CheckResultBasic) => !r.passed)
      .map((r: CheckResultBasic) => ({
        ruleId: r.ruleId || '',
        ruleName: r.ruleName || '',
        blockedReason: r.blockedReason || '',
        severity: r.severity || '',
      }));

    const checkLog: CheckLogEntry = {
      timestamp: new Date().toISOString(),
      requestId: request.requestId,
      patientId: request.patientId,
      request: {
        aboType: request.aboType?.toString() || '',
        rhType: request.rhType?.toString() || '',
        bloodProductType: request.bloodProductType?.toString() || '',
        volume: request.volume || 0,
        urgency: request.urgency?.toString() || '',
        department: request.department || '',
        doctor: request.doctor || '',
      },
      result: {
        allPassed: result.allPassed,
        blockedCount: result.blockedCount,
        passedCount: result.passedCount,
        blockedRules,
      },
      duration: durationMs || result.elapsedMs || 0,
      status: result.allPassed ? 'PASS' : 'BLOCK',
    };

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level: result.allPassed ? LogLevel.INFO : LogLevel.WARN,
      message: result.allPassed
        ? `核查通过: 申请单 ${request.requestId}`
        : `核查拦截: 申请单 ${request.requestId} (${result.blockedCount}条规则拦截)`,
      requestId: request.requestId,
      patientId: request.patientId,
      request: checkLog.request,
      result: {
        requestId: result.requestId,
        patientId: result.patientId,
        allPassed: result.allPassed,
        blockedCount: result.blockedCount,
        passedCount: result.passedCount,
        checkedAt: result.checkedAt instanceof Date ? result.checkedAt.toISOString() : result.checkedAt,
      } as any,
      duration: durationMs,
    };

    this.writeLog(entry);

    // 同时输出到控制台
    if (result.allPassed) {
      console.info(`[INFO] 核查通过: 申请单 ${request.requestId} | 患者 ${request.patientId} | 耗时 ${durationMs || 0}ms`);
    } else {
      console.warn(`[WARN] 核查拦截: 申请单 ${request.requestId} | 患者 ${request.patientId} | 拦截 ${result.blockedCount}条规则 | 耗时 ${durationMs || 0}ms`);
    }
  }

  /**
   * 获取日志文件路径
   */
  getLogFilePath(date?: string): string {
    if (date) {
      return path.join(this.logsDir, `check-${date}.log`);
    }
    return this.logFile;
  }

  /**
   * 读取指定日期的日志
   */
  readLogs(date?: string): LogEntry[] {
    const logFile = this.getLogFilePath(date);
    const entries: LogEntry[] = [];

    if (fs.existsSync(logFile)) {
      const content = fs.readFileSync(logFile, 'utf-8');
      const lines = content.split('\n').filter(line => line.trim());
      for (const line of lines) {
        try {
          entries.push(JSON.parse(line));
        } catch {
          // 忽略解析失败的行
        }
      }
    }

    return entries;
  }

  /**
   * 关闭日志流
   */
  close(): void {
    if (this.logStream) {
      this.logStream.end();
      this.logStream = null;
    }
  }
}

// 导出单例
let loggerInstance: Logger | null = null;

export function getLogger(logsDir?: string, minLevel?: LogLevel): Logger {
  if (!loggerInstance) {
    loggerInstance = new Logger(logsDir, minLevel);
  }
  return loggerInstance;
}

export function createLogger(logsDir?: string, minLevel?: LogLevel): Logger {
  loggerInstance = new Logger(logsDir, minLevel);
  return loggerInstance;
}

export { Logger };
