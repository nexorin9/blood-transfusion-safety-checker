# 输血安全规则核查系统

**Blood Transfusion Safety Checker** — 基于确定性规则引擎的输血安全核查工具。

## 项目简介

读取输血申请单、患者档案、历史用血记录，用确定性规则引擎核查：

- 24小时用血量超限
- 备血过期
- Rh阴性隔离
- 紧急用血审批
- 交叉配血记录

输出「通过/拦截+原因」。纯规则引擎，无需LLM，可靠且快速。

## 核心特性

- **纯规则引擎**：确定性核查，无LLM幻觉风险
- **多模式支持**：CLI单条/批量核查、API Server、扫码模式、交互模式
- **中文本地化**：所有输出、拦截消息、报告均为中文
- **可配置规则**：支持 JSON 规则文件，灵活扩展
- **多种输出格式**：控制台彩色输出、JSON、HTML报告、CSV导出
- **Webhook通知**：支持企业微信/钉钉机器人告警

## 技术栈

- **运行时**：Node.js (>=14)
- **语言**：TypeScript
- **CLI框架**：commander
- **彩色输出**：chalk

## 快速开始

### 安装

```bash
npm install
```

### 编译

```bash
npm run build
```

### 示例数据核查

```bash
# 单条核查
npx ts-node src/cli/main.ts --request data/sample-requests.csv --patient data/sample-patients.csv --history data/sample-history.csv

# 批量核查
npx ts-node src/cli/main.ts --file data/

# 启动API服务
npx ts-node src/server/apiServer.ts
```

### 使用示例

```bash
# 单条申请单核查
npx ts-node src/cli/main.ts \
  --request ./data/sample-requests.csv \
  --patient ./data/sample-patients.csv \
  --history ./data/sample-history.csv

# 指定规则文件
npx ts-node src/cli/main.ts \
  --request ./data/sample-requests.csv \
  --rules ./rules/default-rules.json

# 输出JSON格式
npx ts-node src/cli/main.ts \
  --request ./data/sample-requests.csv \
  --format json

# 启动交互模式
npx ts-node src/cli/main.ts --interactive

# 启动API服务
npx ts-node src/server/apiServer.ts
```

## 规则配置

规则以 JSON 文件形式存储在 `rules/` 目录，示例：

```json
{
  "ruleId": "RULE_001",
  "name": "24小时用血量上限",
  "description": "全血/红细胞24小时内使用不超过4单位",
  "condition": {
    "field": "usage24h",
    "operator": "greaterThan",
    "threshold": 4
  },
  "action": {
    "blockedReason": "24小时用血量超过上限（4单位）",
    "severity": "error",
    "suggestedAction": "请分批申请或等待超过24小时后再申请"
  },
  "bloodProductType": ["红细胞", "全血"],
  "enabled": true
}
```

## 项目结构

```
blood-transfusion-safety-checker/
├── src/
│   ├── cli/           # CLI入口
│   ├── engine/        # 规则引擎核心
│   ├── loaders/       # CSV/TSV数据加载器
│   ├── reports/       # 报告生成器
│   ├── server/        # API Server
│   ├── types/         # TypeScript类型定义
│   ├── utils/         # 工具模块
│   └── notifiers/     # 告警通知
├── rules/             # 规则配置文件
├── data/              # 示例数据
└── logs/              # 日志目录
```

## 适用场景

- **输血科/血库**：用血申请核查
- **医务科/质控办**：输血安全监督
- **信息科**：HIS系统集成对接
- **科室护理站**：用血申请提交前自查

## 注意事项

- 本工具仅作为辅助核查使用，最终临床决策需由医务人员判断
- 规则配置需结合本院实际情况调整
- 建议定期更新规则以符合最新临床指南和法规

## 常见问题

### Q1: 如何添加自定义规则？
在 `rules/` 目录下创建新的 JSON 文件，参考 `default-rules.json` 的格式。规则文件包含：规则ID、名称、条件（字段、比较操作符、阈值）、拦截动作（消息、严重级别、建议操作）。使用 `--rules` 参数指定规则文件路径。

### Q2: 支持哪些血品类型？
支持：红细胞、全血、血浆、血小板、冷沉淀。在规则配置中通过 `bloodProductType` 数组指定适用的血品类型。

### Q3: 如何对接 HIS 系统？
推荐使用 API Server 模式（`src/server/apiServer.ts`），提供 HTTP POST `/check` 端点，接收 JSON 格式的申请单数据，返回核查结果。详细示例见 `api-examples.md`。

### Q4: 批量核查支持多大数据量？
单次批量核查建议不超过 1000 条记录。如需更大数据量，可分批执行或使用 API Server 的批量接口。

### Q5: 规则引擎支持哪些比较操作符？
支持：`equals`、`notEquals`、`greaterThan`、`lessThan`、`greaterThanOrEqual`、`lessThanOrEqual`、`contains`、`in`。

### Q6: 如何查看完整的核查日志？
日志文件保存在 `logs/check-YYYY-MM-DD.log`。使用 `transfusion-check logs --date <日期>` 命令查询日志。

### Q7: 支持哪些输出格式？
支持：控制台彩色输出（默认）、JSON（`--format json`）、HTML报告（`src/reports/htmlReporter.ts`）、CSV导出（`src/reports/csvExporter.ts`）。

### Q8: 配置文件路径如何设置？
支持三种方式：1）默认读取 `config.json`；2）通过 `--config` 参数指定；3）通过环境变量覆盖（`.env` 文件）。

### Q9: 如何启用/禁用特定规则？
使用 `transfusion-check rules disable <ruleId>` 禁用规则，`transfusion-check rules enable <ruleId>` 启用规则。修改后的规则立即生效。

### Q10: 扫码模式如何使用？
扫码模式监听标准输入，解析条码数据（格式可配置，如 `BLD-XXXXXX`），自动触发核查。支持终端颜色和声音提示。

## 许可证

MIT License

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
