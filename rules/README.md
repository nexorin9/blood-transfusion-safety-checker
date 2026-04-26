# 输血安全规则配置说明

## 规则文件位置

- 默认规则集：`rules/default-rules.json`
- 自定义规则：`rules/custom-rules.json`

## 规则配置方法

### 规则结构

每个规则包含以下字段：

| 字段 | 类型 | 说明 |
|------|------|------|
| ruleId | string | 规则唯一标识（如：RULE-001） |
| name | string | 规则名称 |
| description | string | 规则描述 |
| version | string | 规则版本号 |
| conditions | array | 条件数组（所有条件都满足时触发） |
| conditionLogic | string | 条件逻辑关系（AND/OR） |
| action | object | 规则动作（拦截消息、严重级别等） |
| bloodProductCondition | object | 适用血品类型条件 |
| urgencyCondition | object | 适用紧急程度条件 |
| enabled | boolean | 规则启用状态 |
| category | string | 规则分类 |
| tags | array | 规则标签 |

### 条件字段说明

| 字段 | 说明 |
|------|------|
| field | 字段路径（如：request.volume, patient.rhType） |
| operator | 比较操作符 |
| value | 比较值 |
| description | 条件描述（可选） |

### 支持的比较操作符

- `equals` - 等于
- `not_equals` - 不等于
- `greater_than` - 大于
- `gte` - 大于等于
- `less_than` - 小于
- `lte` - 小于等于
- `in` - 包含在列表中
- `not_in` - 不包含在列表中
- `contains` - 字符串包含
- `not_contains` - 字符串不包含
- `between` - 在范围内
- `is_null` - 为空
- `is_not_null` - 不为空

### 字段路径说明

规则中使用的字段路径：

| 路径 | 说明 |
|------|------|
| request.requestId | 申请单ID |
| request.patientId | 患者ID |
| request.aboType | ABO血型 |
| request.rhType | RH血型 |
| request.bloodProductType | 血品类型 |
| request.volume | 申请血量 |
| request.requestTime | 申请时间 |
| request.urgency | 紧急程度 |
| request.crossMatchId | 交叉配血记录ID |
| request.approvalStatus | 审批状态 |
| patient.patientId | 患者ID |
| patient.rhType | 患者RH血型 |
| patient.aboType | 患者ABO血型 |
| context.usage24h | 24小时累计用血量 |

### 严重级别

- `info` - 提示信息
- `warning` - 警告（可通过审批放行）
- `blocking` - 拦截（必须处理）
- `critical` - 严重（立即处理）

### 添加自定义规则

1. 编辑 `rules/default-rules.json` 或创建新的规则文件
2. 确保规则JSON格式正确
3. 使用 CLI 命令验证规则：`transfusion-check validate-rules --path rules/`

### 规则验证

```bash
# 验证规则文件
transfusion-check validate-rules --path rules/default-rules.json

# 验证所有规则文件
transfusion-check validate-rules --path rules/
```

### 示例规则

```json
{
  "ruleId": "RULE-006",
  "name": "示例规则",
  "description": "这是一个示例规则",
  "version": "1.0.0",
  "conditions": [
    {
      "field": "request.volume",
      "operator": "greater_than",
      "value": 10,
      "description": "申请血量大于10单位"
    }
  ],
  "conditionLogic": "AND",
  "action": {
    "blockMessage": "单次申请血量过大，请分次申请或说明原因",
    "suggestedAction": "请将大剂量申请拆分为多次，或提供详细临床依据",
    "severity": "warning",
    "logLevel": "warn",
    "shouldBlock": false
  },
  "bloodProductCondition": {
    "bloodProductTypes": ["红细胞", "全血"]
  },
  "urgencyCondition": {
    "urgencyLevels": ["常规", "急诊", "危重"]
  },
  "enabled": true,
  "category": "剂量管理",
  "tags": ["大剂量", "限制"]
}
```