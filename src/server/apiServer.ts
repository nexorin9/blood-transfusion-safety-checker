/**
 * 输血安全核查 API Server
 * 提供 HTTP API 接口与 HIS 系统对接
 */

import * as http from 'http';
import * as url from 'url';
import { RuleEngine, OverallCheckResult } from '../engine/ruleEngine';
import { TransfusionRequest, PatientRecord, BloodUsageRecord } from '../types';
import {
  TransfusionRequestLoader,
  PatientRecordLoader,
  BloodUsageRecordLoader,
} from '../loaders/csvLoader';

const DEFAULT_PORT = 3000;
const VERSION = '1.0.0';

// 存储最后一次加载的规则用于热重载
let lastRulesLoadTime = 0;
const RULES_RELOAD_INTERVAL = 5000; // 5秒内不重复加载

/**
 * API Server 类
 */
class ApiServer {
  private port: number;
  private hostname: string;
  private engine: RuleEngine;
  private server: http.Server | null = null;
  private dataPath: string;
  private rulesPath: string;

  constructor(
    port: number = DEFAULT_PORT,
    hostname: string = '0.0.0.0',
    dataPath: string = './data',
    rulesPath: string = './rules'
  ) {
    this.port = port;
    this.hostname = hostname;
    this.dataPath = dataPath;
    this.rulesPath = rulesPath;
    this.engine = new RuleEngine({ rulesPath });
    this.engine.loadRules();
  }

  /**
   * 启动服务器
   */
  async start(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        this.handleRequest(req, res);
      });

      this.server.on('error', (err) => {
        console.error('服务器启动失败:', err.message);
        reject(err);
      });

      this.server.listen(this.port, this.hostname, () => {
        console.log(`输血安全核查 API Server 已启动`);
        console.log(`监听地址: http://${this.hostname}:${this.port}`);
        console.log(`版本: ${VERSION}`);
        console.log('');
        console.log('可用端点:');
        console.log('  GET  /health          - 健康检查');
        console.log('  POST /check           - 核查输血申请单');
        console.log('  GET  /rules           - 查看已加载规则');
        console.log('  POST /rules/reload    - 热重载规则');
        resolve();
      });
    });
  }

  /**
   * 停止服务器
   */
  async stop(): Promise<void> {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => {
          console.log('API Server 已停止');
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  /**
   * 处理 HTTP 请求
   */
  private handleRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const parsedUrl = url.parse(req.url || '', true);
    const pathname = parsedUrl.pathname;
    const method = req.method?.toUpperCase() || 'GET';

    // 设置 CORS 头
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Version');
    res.setHeader('X-Version', VERSION);

    // 处理 OPTIONS 预检请求
    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    // 路由分发
    try {
      if (pathname === '/health' && method === 'GET') {
        this.handleHealth(res);
      } else if (pathname === '/check' && method === 'POST') {
        this.handleCheck(req, res);
      } else if (pathname === '/rules' && method === 'GET') {
        this.handleGetRules(res);
      } else if (pathname === '/rules/reload' && method === 'POST') {
        this.handleRulesReload(res);
      } else {
        this.handleNotFound(res, req.url || '');
      }
    } catch (error) {
      this.handleError(res, error);
    }
  }

  /**
   * 健康检查
   */
  private handleHealth(res: http.ServerResponse): void {
    const health = {
      status: 'ok',
      version: VERSION,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      rulesLoaded: this.engine.getRules().length,
    };

    this.sendJSON(res, 200, health);
  }

  /**
   * 核查输血申请单
   */
  private async handleCheck(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    let body = '';

    req.on('data', (chunk: Buffer) => {
      body += chunk.toString();
    });

    req.on('end', async () => {
      try {
        const input = JSON.parse(body);

        // 解析请求数据
        const request = input.request as TransfusionRequest;
        const patient = input.patient as PatientRecord;
        const history = (input.history || []) as BloodUsageRecord[];

        // 如果没有提供患者和历史数据，尝试从数据文件加载
        let actualPatient = patient;
        let actualHistory = history;

        if (!actualPatient && request?.patientId) {
          const loader = new PatientRecordLoader();
          const patients = loader.loadFromFile(`${this.dataPath}/sample-patients.csv`);
          const found = patients.find((p: PatientRecord) => p.patientId === request.patientId);
          if (found) {
            actualPatient = found;
          }
        }

        if (actualHistory.length === 0 && request?.patientId) {
          const loader = new BloodUsageRecordLoader();
          const allHistory = loader.loadFromFile(`${this.dataPath}/sample-history.csv`);
          actualHistory = allHistory.filter((h: BloodUsageRecord) => h.patientId === request.patientId);
        }

        // 验证必填数据
        if (!request) {
          this.sendError(res, 400, '请求体中缺少 request 字段');
          return;
        }

        if (!actualPatient) {
          this.sendError(res, 400, `找不到患者记录: ${request.patientId}`);
          return;
        }

        // 执行核查
        const result = await this.engine.evaluate(request, actualPatient, actualHistory);

        // 返回结果
        this.sendJSON(res, 200, {
          success: true,
          data: this.formatResult(result),
        });
      } catch (error: unknown) {
        if (error instanceof SyntaxError) {
          this.sendError(res, 400, '请求体必须是有效的 JSON 格式');
        } else {
          this.handleError(res, error);
        }
      }
    });
  }

  /**
   * 获取已加载的规则列表
   */
  private handleGetRules(res: http.ServerResponse): void {
    const rules = this.engine.getRules().map(rule => ({
      ruleId: rule.ruleId,
      name: rule.name,
      description: rule.description,
      enabled: rule.enabled,
      category: rule.category,
      severity: rule.action?.severity,
    }));

    this.sendJSON(res, 200, {
      success: true,
      count: rules.length,
      data: rules,
    });
  }

  /**
   * 热重载规则
   */
  private handleRulesReload(res: http.ServerResponse): void {
    const now = Date.now();

    // 防止频繁重载
    if (now - lastRulesLoadTime < RULES_RELOAD_INTERVAL) {
      this.sendError(res, 429, '操作过于频繁，请稍后再试');
      return;
    }

    lastRulesLoadTime = now;
    this.engine.loadRules(this.rulesPath);

    const rules = this.engine.getRules();
    console.log(`[${new Date().toISOString()}] 规则已热重载，当前 ${rules.length} 条规则`);

    this.sendJSON(res, 200, {
      success: true,
      message: `规则已重载，当前 ${rules.length} 条规则`,
      count: rules.length,
    });
  }

  /**
   * 格式化核查结果
   */
  private formatResult(result: OverallCheckResult): object {
    return {
      requestId: result.requestId,
      patientId: result.patientId,
      allPassed: result.allPassed,
      blockedCount: result.blockedCount,
      warningCount: result.warningCount,
      checkedAt: result.checkedAt.toISOString(),
      elapsedMs: result.elapsedMs,
      results: result.results.map(r => ({
        passed: r.passed,
        ruleId: r.ruleId,
        ruleName: r.ruleName,
        severity: r.severity,
        blockedReason: r.blockedReason,
        suggestedAction: r.suggestedAction,
        reference: r.reference,
      })),
    };
  }

  /**
   * 404 处理
   */
  private handleNotFound(res: http.ServerResponse, requestUrl: string): void {
    this.sendError(res, 404, `路由不存在: ${requestUrl}`);
  }

  /**
   * 错误处理
   */
  private handleError(res: http.ServerResponse, error: unknown): void {
    console.error('请求处理错误:', error);
    const message = error instanceof Error ? error.message : '服务器内部错误';
    this.sendError(res, 500, message);
  }

  /**
   * 发送 JSON 响应
   */
  private sendJSON(res: http.ServerResponse, statusCode: number, data: object): void {
    res.writeHead(statusCode, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(data, null, 2));
  }

  /**
   * 发送错误响应
   */
  private sendError(res: http.ServerResponse, statusCode: number, message: string): void {
    res.writeHead(statusCode, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: false, error: message }, null, 2));
  }
}

/**
 * 从命令行参数解析配置
 */
function parseArgs(): { port: number; dataPath: string; rulesPath: string } {
  const args = process.argv.slice(2);
  let port = DEFAULT_PORT;
  let dataPath = './data';
  let rulesPath = './rules';

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--port' && args[i + 1]) {
      port = parseInt(args[i + 1], 10);
      i++;
    } else if (args[i] === '--data' && args[i + 1]) {
      dataPath = args[i + 1];
      i++;
    } else if (args[i] === '--rules' && args[i + 1]) {
      rulesPath = args[i + 1];
      i++;
    }
  }

  return { port, dataPath, rulesPath };
}

/**
 * 主入口
 */
async function main() {
  const { port, dataPath, rulesPath } = parseArgs();

  console.log('═══════════════════════════════════════════════════');
  console.log('    输血安全核查系统 - API Server');
  console.log('═══════════════════════════════════════════════════');
  console.log('');

  const server = new ApiServer(port, '0.0.0.0', dataPath, rulesPath);

  // 处理进程终止信号
  process.on('SIGINT', async () => {
    console.log('\n正在停止服务器...');
    await server.stop();
    process.exit(0);
  });

  process.on('SIGTERM', async () => {
    console.log('\n正在停止服务器...');
    await server.stop();
    process.exit(0);
  });

  try {
    await server.start();
  } catch (error) {
    console.error('启动失败:', error);
    process.exit(1);
  }
}

// 运行主入口
main().catch(console.error);

// 导出类供其他模块使用
export { ApiServer };
