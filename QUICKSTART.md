# 快速启动指南

5 分钟内上手输血安全规则核查系统。

## 步骤 1：安装

```bash
# 方式一：本地安装后运行
npm install

# 方式二：直接使用 npx（无需安装）
npx ts-node src/cli/main.ts --help
```

## 步骤 2：准备示例数据

系统已内置示例数据，位于 `data/` 目录：

- `data/sample-requests.csv` - 输血申请单（10 条，含异常案例）
- `data/sample-patients.csv` - 患者档案（10 条，含 Rh 阴性患者）
- `data/sample-history.csv` - 历史用血记录

可直接使用这些示例数据验证系统功能。

## 步骤 3：运行首次核查

```bash
# 单条申请单核查
npx ts-node src/cli/main.ts \
  --request data/sample-requests.csv \
  --patient data/sample-patients.csv \
  --history data/sample-history.csv

# 批量核查（data/ 目录下所有 CSV）
npx ts-node src/cli/main.ts --file data/

# 交互模式（引导式输入）
npx ts-node src/cli/main.ts --interactive

# 启动 API 服务（另一终端）
npx ts-node src/server/apiServer.ts
```

预期输出示例：

```
[输血安全核查]
申请单: TRQ-2024-0001
患者ID: P001
核查结果: 通过
----------------------------------------
申请单: TRQ-2024-0002
患者ID: P002
核查结果: 拦截
拦截原因: 24小时用血量超过上限（4单位）
建议操作: 请分批申请或等待超过24小时后再申请
```

## 步骤 4：查看 HTML 报告

批量核查后，系统会在 `output/` 目录生成 HTML 报告：

```bash
# 查看 output 目录
ls -la output/

# 报告文件名格式：transfusion-report-YYYY-MM-DD-HHMMSS.html
# 使用浏览器打开
open output/transfusion-report-2024-04-22-143000.html
```

HTML 报告包含：
- 核查汇总统计（通过数、拦截数、通过率）
- 拦截清单（可筛选）
- 各规则拦截次数排名

## 常见错误排查

### 错误 1：Node.js 版本过低

```
Error: Node.js version 12.x is not supported
```

**解决方法**：升级 Node.js 至 >= 14

```bash
# 检查版本
node --version

# 使用 nvm 升级（Linux/Mac）
nvm install 18
nvm use 18

# Windows: 下载安装包 https://nodejs.org/
```

### 错误 2：找不到数据文件

```
Error: File not found: data/sample-requests.csv
```

**解决方法**：确保在项目根目录执行命令，或使用绝对路径：

```bash
npx ts-node src/cli/main.ts \
  --request /absolute/path/to/sample-requests.csv
```

### 错误 3：规则文件格式错误

```
Error: Invalid rule format at line 5
```

**解决方法**：检查 `rules/` 目录下的 JSON 文件语法，或使用内置默认规则（无需指定 `--rules` 参数）。

### 错误 4：端口已被占用（API Server）

```
Error: listen EADDRINUSE 0.0.0.0:3000
```

**解决方法**：更换端口或终止占用进程：

```bash
# Windows
netstat -ano | findstr :3000
taskkill /PID <PID> /F

# Linux/Mac
lsof -i :3000
kill -9 <PID>
```

### 错误 5：中文乱码

确保终端编码为 UTF-8：

```bash
# Windows PowerShell
chcp 65001

# Linux/Mac（通常默认 UTF-8）
export LANG=zh_CN.UTF-8
```

## 下一步

- 查看完整功能：[README.md](./README.md)
- 配置自定义规则：[rules/README.md](./rules/README.md)
- API 对接说明：[api-examples.md](./api-examples.md)
- 运行系统健康检查：

```bash
npx ts-node src/cli/main.ts doctor
```