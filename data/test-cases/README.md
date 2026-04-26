# 集成测试数据说明

本目录包含用于验证输血安全规则引擎的集成测试案例。

## 测试案例列表

| 文件名 | 测试内容 | 覆盖规则 |
|--------|----------|----------|
| test-case-01-normal-pass.csv | 正常申请：通过 | 无 |
| test-case-02-24h-overlimit.csv | 24小时用血超量 | RULE-001 |
| test-case-03-reservation-expired.csv | 备血有效期不足 | RULE-002 |
| test-case-04-rh-negative-isolation.csv | Rh阴性隔离 | RULE-003 |
| test-case-05-urgent-critical-override.csv | 危重患者超量（不拦截） | RULE-004 |
| test-case-06-crossmatch-missing.csv | 交叉配血记录缺失 | RULE-005 |
| test-case-07-plasma-low-volume.csv | 血浆输注量过少 | RULE-006 |
| test-case-08-platelet-request.csv | 血小板输注指征 | RULE-007 |
| test-case-09-urgent-overlimit-unapproved.csv | 急诊超量未审批 | RULE-004 |
| test-case-10-rh-negative-plasma.csv | Rh阴性患者申请血浆（不适用） | 无 |

## 支持数据文件

- `test-patients.csv` - 测试用患者档案
- `test-history.csv` - 测试用历史用血记录

## 预期结果

`expected-results.json` 文件定义了每个测试案例的预期结果，包括：
- `expectedPass`: 是否应通过
- `expectedBlockedCount`: 预期拦截数量
- `expectedRules`: 预期触发的规则ID列表
- `expectedWarnings`: 预期出现的警告消息关键词

## 运行测试

```bash
# 使用npm脚本
npm test

# 或直接运行
ts-node src/tools/testRunner.ts

# 或使用shell脚本
./test-runner.sh
```

## 测试报告

测试完成后会自动生成 `test-report.json` 文件，包含详细的测试结果。
