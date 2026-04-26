/**
 * 输血安全规则核查系统 - 错误处理模块
 * 提供友好的错误消息和修复建议
 */

/**
 * 应用错误类
 */
export class AppError extends Error {
  public readonly code: string;
  public readonly details?: Record<string, any>;
  public readonly suggestedFix?: string;
  public readonly originalError?: Error;

  constructor(
    message: string,
    code: string,
    options?: {
      details?: Record<string, any>;
      suggestedFix?: string;
      originalError?: Error;
    }
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.details = options?.details;
    this.suggestedFix = options?.suggestedFix;
    this.originalError = options?.originalError;
  }
}

/**
 * 数据加载错误
 */
export class DataLoadError extends AppError {
  constructor(message: string, options?: {
    filePath?: string;
    row?: number;
    field?: string;
    suggestedFix?: string;
    originalError?: Error;
  }) {
    super(message, 'DATA_LOAD_ERROR', {
      details: {
        filePath: options?.filePath,
        row: options?.row,
        field: options?.field,
      },
      suggestedFix: options?.suggestedFix,
      originalError: options?.originalError,
    });
    this.name = 'DataLoadError';
  }
}

/**
 * 规则解析错误
 */
export class RuleParseError extends AppError {
  constructor(message: string, options?: {
    ruleId?: string;
    filePath?: string;
    suggestedFix?: string;
    originalError?: Error;
  }) {
    super(message, 'RULE_PARSE_ERROR', {
      details: {
        ruleId: options?.ruleId,
        filePath: options?.filePath,
      },
      suggestedFix: options?.suggestedFix,
      originalError: options?.originalError,
    });
    this.name = 'RuleParseError';
  }
}

/**
 * 验证错误
 */
export class ValidationError extends AppError {
  public readonly validationErrors: Array<{
    row?: number;
    field?: string;
    message: string;
    value?: any;
  }>;

  constructor(message: string, validationErrors: Array<{
    row?: number;
    field?: string;
    message: string;
    value?: any;
  }>) {
    super(message, 'VALIDATION_ERROR', {
      details: { validationErrors },
    });
    this.name = 'ValidationError';
    this.validationErrors = validationErrors;
  }
}

/**
 * 错误格式化为友好字符串（中文本地化）
 */
export function formatError(error: Error, verbose: boolean = false): string {
  const lines: string[] = [];

  if (error instanceof AppError) {
    lines.push(`[${error.code}] ${error.message}`);

    if (error.details) {
      const details = Object.entries(error.details)
        .filter(([_, v]) => v !== undefined && v !== null)
        .map(([k, v]) => `  - ${k}: ${JSON.stringify(v)}`)
        .join('\n');
      if (details) {
        lines.push('详细信息:');
        lines.push(details);
      }
    }

    if (error.suggestedFix) {
      lines.push(`修复建议: ${error.suggestedFix}`);
    }

    if (verbose && error.originalError) {
      lines.push('\n原始错误:');
      lines.push(error.originalError.stack || error.originalError.message);
    }
  } else {
    lines.push(`错误: ${error.message}`);
    if (verbose) {
      lines.push('\n堆栈跟踪:');
      lines.push(error.stack || '无可用堆栈');
    }
  }

  return lines.join('\n');
}

/**
 * 错误代码到修复建议的映射
 */
const ERROR_FIX_SUGGESTIONS: Record<string, string> = {
  DATA_LOAD_ERROR: '请检查数据文件格式是否正确（CSV/TSV/JSON），并确认文件存在且可读。',
  FILE_NOT_FOUND: '请确认文件路径正确，文件存在且有读取权限。',
  INVALID_CSV_FORMAT: '请检查CSV格式：确认分隔符正确（逗号或制表符），字段数量一致，无未闭合的引号。',
  INVALID_JSON: '请检查JSON格式：确保使用双引号，末尾无多余逗号，特殊字符已转义。',
  MISSING_REQUIRED_FIELD: '请检查必填字段是否完整，参考数据格式说明文档。',
  INVALID_DATE_FORMAT: '日期格式应为 ISO 8601（如 2024-04-22T09:00:00）或常见日期格式（如 2024-04-22 09:00:00）。',
  RULE_PARSE_ERROR: '请检查规则JSON文件格式，参考 rules/README.md 中的规则配置说明。',
  VALIDATION_ERROR: '请修正数据中的错误后重新运行。',
};

/**
 * 根据错误代码获取修复建议
 */
export function getSuggestedFix(errorCode: string): string | undefined {
  return ERROR_FIX_SUGGESTIONS[errorCode];
}

/**
 * 安全执行函数，捕获错误并返回结果
 */
export function safeExecute<T>(
  fn: () => T,
  errorMessage: string,
  errorCode: string = 'EXECUTION_ERROR',
  suggestedFix?: string
): { success: true; data: T } | { success: false; error: AppError } {
  try {
    return { success: true, data: fn() };
  } catch (err) {
    const error = err instanceof AppError
      ? err
      : new AppError(errorMessage, errorCode, {
          suggestedFix: suggestedFix || getSuggestedFix(errorCode),
          originalError: err instanceof Error ? err : undefined,
        });
    return { success: false, error };
  }
}

/**
 * 异步安全执行函数
 */
export async function safeExecuteAsync<T>(
  fn: () => Promise<T>,
  errorMessage: string,
  errorCode: string = 'EXECUTION_ERROR',
  suggestedFix?: string
): Promise<{ success: true; data: T } | { success: false; error: AppError }> {
  try {
    const data = await fn();
    return { success: true, data };
  } catch (err) {
    const error = err instanceof AppError
      ? err
      : new AppError(errorMessage, errorCode, {
          suggestedFix: suggestedFix || getSuggestedFix(errorCode),
          originalError: err instanceof Error ? err : undefined,
        });
    return { success: false, error };
  }
}

/**
 * 为数据加载错误创建增强的错误消息
 */
export function enhanceDataLoadError(
  originalError: Error,
  context: {
    filePath?: string;
    row?: number;
    field?: string;
  }
): DataLoadError {
  const messages: string[] = [originalError.message];

  if (context.filePath) {
    messages.push(`文件: ${context.filePath}`);
  }

  if (context.row !== undefined) {
    messages.push(`行号: ${context.row}`);
  }

  if (context.field) {
    messages.push(`字段: ${context.field}`);
  }

  // 根据错误类型提供特定建议
  let suggestedFix: string | undefined;

  if (originalError.message.includes('ENOENT') || originalError.message.includes('不存在')) {
    suggestedFix = '请确认文件路径正确，文件存在且有读取权限。';
  } else if (originalError.message.includes('JSON')) {
    suggestedFix = '请检查JSON格式：确保使用双引号，末尾无多余逗号，特殊字符已转义。';
  } else if (originalError.message.includes('CSV') || originalError.message.includes('parse')) {
    suggestedFix = '请检查CSV格式：确认分隔符正确（逗号或制表符），字段数量一致，无未闭合的引号。';
  } else {
    suggestedFix = getSuggestedFix('DATA_LOAD_ERROR');
  }

  return new DataLoadError(messages.join(' | '), {
    ...context,
    suggestedFix,
    originalError,
  });
}

/**
 * 为规则解析错误创建增强的错误消息
 */
export function enhanceRuleParseError(
  originalError: Error,
  context: {
    ruleId?: string;
    filePath?: string;
  }
): RuleParseError {
  let suggestedFix = getSuggestedFix('RULE_PARSE_ERROR');

  if (originalError.message.includes('JSON')) {
    suggestedFix = '规则文件必须是有效的JSON格式，请检查JSON语法。';
  } else if (context.ruleId) {
    suggestedFix = `请检查规则 ${context.ruleId} 的配置是否完整，参考 rules/README.md。`;
  }

  return new RuleParseError(originalError.message, {
    ...context,
    suggestedFix,
    originalError,
  });
}

/**
 * 导出错误到可序列化的格式
 */
export function serializeError(error: Error): Record<string, any> {
  if (error instanceof AppError) {
    return {
      name: error.name,
      message: error.message,
      code: error.code,
      details: error.details,
      suggestedFix: error.suggestedFix,
    };
  }

  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
  };
}
