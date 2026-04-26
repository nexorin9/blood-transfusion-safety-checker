# Blood Transfusion Safety Checker - 项目说明

## 项目概述

输血安全规则核查系统：读取输血申请单+患者档案+历史用血记录，用确定性规则引擎核查安全规则，输出「通过/拦截+原因」。纯规则引擎，无需LLM，可靠且快速。

## 架构

```
blood-transfusion-safety-checker/
├── src/
│   ├── cli/           # CLI 命令入口
│   ├── config/        # 配置管理
│   ├── engine/        # 规则引擎核心
│   ├── i18n/          # 国际化（中文）
│   ├── loaders/       # 数据加载器
│   ├── notifiers/     # 告警通知（webhook/企微/钉钉）
│   ├── reports/       # 报告生成器
│   ├── rules/         # 内置规则
│   ├── server/        # API Server
│   ├── tools/         # 工具（验证器、健康检查等）
│   ├── types/         # TypeScript 类型定义
│   └── utils/         # 工具函数
├── bin/               # CLI 入口脚本
├── data/              # 示例数据
├── rules/             # 规则配置文件
├── bench/             # 性能基准测试
└── Makefile           # 快捷命令
```

## 规则配置方法

规则文件位于 `rules/` 目录，为 JSON 格式。每条规则包含：

- `ruleId`: 规则唯一标识
- `name`: 规则名称
- `description`: 规则描述
- `conditions`: 触发条件数组
- `action`: 拦截动作（blockMessage、severity、shouldBlock）

### 内置规则

1. **24小时用血量上限** - 全血/红细胞≤4单位
2. **备血有效期** - 普通备血24h内有效
3. **Rh阴性隔离** - 阴性患者必须使用阴性血
4. **急诊/危重审批** - 突破限制需审批记录
5. **交叉配血** - 同血型需配血记录

### 添加自定义规则

1. 编辑 `rules/custom-rules.json`
2. 或使用 `transfusion-check rules edit <ruleId>` 交互式编辑
3. 或使用 `transfusion-check generate-rule` 生成规则模板

## 数据源扩展

### 添加新数据源

1. 在 `src/loaders/` 创建新的加载器
2. 实现数据模型接口（见 `src/types/`)
3. 在 `src/cli/main.ts` 添加加载逻辑

### 支持的输入格式

- CSV（逗号分隔）
- TSV（制表符分隔）
- JSON

## HIS 系统对接

### API Server 模式

```bash
# 启动 API Server
npm run server

# 测试端点
curl -X POST http://localhost:3000/check \
  -H "Content-Type: application/json" \
  -d '{"requestId":"REQ001",...}'
```

### Webhook 模式

配置 `config.json` 中的 `notification` 项：

```json
{
  "notification": {
    "enabled": true,
    "webhookUrl": "https://your-webhook-url",
    "wechatWebhook": "https://qyapi.weixin.qq.com/...",
    "dingtalkWebhook": "https://oapi.dingtalk.com/..."
  }
}
```

## 开发

```bash
# 安装依赖
npm install

# 编译
npm run build

# 运行 CLI
npm run start

# 开发模式（ts-node）
npm run dev

# 运行测试
npm run test
```

## 常用命令

```bash
# 单条核查
transfusion-check --request data/sample-requests.csv

# 批量核查
transfusion-check batch -i ./data

# 交互模式
transfusion-check interactive

# 系统健康检查
transfusion-check doctor

# 初始化配置
transfusion-check init --yes

# 规则管理
transfusion-check rules list
transfusion-check rules show <ruleId>
transfusion-check rules enable <ruleId>
transfusion-check rules disable <ruleId>
transfusion-check rules edit <ruleId>
transfusion-check rules export -o output.json
transfusion-check rules import -i input.json

# 日志查询
transfusion-check logs --from 2024-01-01 --to 2024-01-31
transfusion-check logs --request-id REQ001
transfusion-check logs --patient-id P001 -f csv -o logs.csv
```

## 扩展开发

### 添加新的通知渠道

1. 在 `src/notifiers/` 创建新的 notifier 类
2. 实现 `notify(payload)` 方法
3. 在 `src/notifiers/index.ts` 的 `NotifierManager` 中注册

### 添加新的报告格式

1. 在 `src/reports/` 创建新的报告生成器
2. 实现 `generateReport(results)` 方法
3. 在 CLI 中添加对应的 `--format` 选项

## 注意事项

- 规则引擎完全确定性，不依赖 LLM
- 所有时间使用 ISO 8601 格式
- 日志文件按日期分割（check-YYYY-MM-DD.log）
- 配置文件支持 .env 环境变量覆盖