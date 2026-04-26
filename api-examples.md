# API Server 接口文档与测试示例

本文档描述输血安全核查系统 API Server 的接口规范和使用示例。

## 基础信息

- **默认端口**: 3000
- **基础URL**: `http://localhost:3000`
- **版本**: 1.0.0 (响应头 `X-Version`)

## 启动 API Server

```bash
# 使用默认配置启动
npx ts-node src/server/apiServer.ts

# 指定端口和数据路径
npx ts-node src/server/apiServer.ts --port 8080 --data ./data --rules ./rules
```

## 健康检查

### GET /health

检查 API Server 运行状态。

**请求示例:**

```bash
curl -X GET http://localhost:3000/health
```

**响应示例:**

```json
{
  "status": "ok",
  "version": "1.0.0",
  "timestamp": "2024-04-22T12:00:00.000Z",
  "uptime": 3600.5,
  "rulesLoaded": 7
}
```

## 输血申请单核查

### POST /check

核查输血申请单，返回核查结果。

**请求示例:**

```bash
curl -X POST http://localhost:3000/check \
  -H "Content-Type: application/json" \
  -d '{
    "request": {
      "requestId": "TR001",
      "patientId": "P001",
      "bloodType": "A",
      "rhType": "positive",
      "bloodProductType": "RED_BLOOD_CELL",
      "volume": 2,
      "requestTime": "2024-04-22T09:00:00",
      "department": "血液科",
      "urgency": "ROUTINE",
      "reservationHours": 24,
      "crossMatchId": null
    },
    "patient": {
      "patientId": "P001",
      "name": "王明",
      "bloodType": "A",
      "rhType": "positive",
      "gender": "男",
      "age": 45
    },
    "history": []
  }'
```

**响应示例:**

```json
{
  "success": true,
  "data": {
    "requestId": "TR001",
    "patientId": "P001",
    "allPassed": false,
    "blockedCount": 1,
    "warningCount": 0,
    "checkedAt": "2024-04-22T12:30:00.000Z",
    "elapsedMs": 15,
    "results": [
      {
        "passed": false,
        "ruleId": "RULE-001",
        "ruleName": "24小时用血量上限",
        "severity": "BLOCKING",
        "blockedReason": "24小时内累计用血量已超过4单位上限（全血/红细胞类），请评估病情必要性或申请特殊审批。",
        "suggestedAction": "评估患者病情是否必须继续输血，如确需应申请医务科/血库特殊审批。",
        "reference": "《临床输血技术规范》第二章第五条"
      }
    ]
  }
}
```

### JavaScript fetch 示例

```javascript
// 在浏览器或 Node.js 环境中使用 fetch API
async function checkTransfusionRequest(request, patient, history = []) {
  const response = await fetch('http://localhost:3000/check', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Version': '1.0.0'
    },
    body: JSON.stringify({ request, patient, history })
  });

  const result = await response.json();

  if (result.success) {
    console.log('核查结果:', result.data);
    if (result.data.allPassed) {
      console.log('✓ 核查通过');
    } else {
      console.log(`✗ 拦截 ${result.data.blockedCount} 项，警告 ${result.data.warningCount} 项`);
    }
  } else {
    console.error('核查失败:', result.error);
  }

  return result;
}

// 使用示例
const request = {
  requestId: 'TR005',
  patientId: 'P005',
  bloodType: 'O',
  rhType: 'negative',
  bloodProductType: 'RED_BLOOD_CELL',
  volume: 3,
  requestTime: '2024-04-22T15:30:00',
  department: '急诊科',
  urgency: 'URGENT',
  reservationHours: 12,
  crossMatchId: null
};

const patient = {
  patientId: 'P005',
  name: '刘洋',
  bloodType: 'O',
  rhType: 'negative',
  gender: '男',
  age: 28
};

checkTransfusionRequest(request, patient);
```

### Python requests 示例

```python
import requests
import json

def check_transfusion_request(request, patient, history=None):
    url = 'http://localhost:3000/check'
    headers = {'Content-Type': 'application/json'}
    payload = {'request': request, 'patient': patient, 'history': history or []}

    response = requests.post(url, headers=headers, json=payload)
    result = response.json()

    if result.get('success'):
        data = result['data']
        print(f"申请单: {data['requestId']}")
        print(f"患者: {data['patientId']}")
        print(f"结果: {'通过' if data['allPassed'] else '拦截'}")

        for r in data['results']:
            status = '✓' if r['passed'] else '✗'
            print(f"  {status} [{r['ruleId']}] {r['ruleName']}")
            if not r['passed']:
                print(f"     原因: {r['blockedReason']}")
    else:
        print(f"错误: {result.get('error')}")

    return result

# 使用示例
request = {
    "requestId": "TR003",
    "patientId": "P003",
    "bloodType": "B",
    "rhType": "negative",
    "bloodProductType": "RED_BLOOD_CELL",
    "volume": 4,
    "requestTime": "2024-04-22T11:00:00",
    "department": "心外科",
    "urgency": "URGENT",
    "reservationHours": 24,
    "crossMatchId": "CM002"
}

patient = {
    "patientId": "P003",
    "name": "张伟",
    "bloodType": "B",
    "rhType": "negative",
    "gender": "男",
    "age": 55
}

check_transfusion_request(request, patient)
```

## 规则管理

### GET /rules

获取已加载的规则列表。

**请求示例:**

```bash
curl -X GET http://localhost:3000/rules
```

**响应示例:**

```json
{
  "success": true,
  "count": 7,
  "data": [
    {
      "ruleId": "RULE-001",
      "name": "24小时用血量上限",
      "description": "全血或红细胞类制品，24小时内用量不得超过4单位",
      "enabled": true,
      "category": "剂量限制",
      "severity": "BLOCKING"
    },
    {
      "ruleId": "RULE-002",
      "name": "备血有效期核查",
      "description": "备血应在规定时间内使用",
      "enabled": true,
      "category": "有效期管理",
      "severity": "WARNING"
    }
  ]
}
```

### POST /rules/reload

热重载规则文件（修改规则后无需重启服务器）。

**请求示例:**

```bash
curl -X POST http://localhost:3000/rules/reload
```

**响应示例:**

```json
{
  "success": true,
  "message": "规则已重载，当前 7 条规则",
  "count": 7
}
```

## 与 HIS 系统集成

### 集成架构

```
+------------+     +------------------+     +-------------------+
|   HIS 系统  | --> |  API Server      | --> |  规则引擎         |
+------------+     |  (本系统:3000)    |     |  (本地规则文件)    |
                  +------------------+     +-------------------+
                        ^
                        |
                  +------------------+
                  |  数据文件         |
                  |  (CSV/TSV)       |
                  +------------------+
```

### 集成步骤

1. **部署 API Server**: 在服务器上运行 `ts-node src/server/apiServer.ts`
2. **配置 HIS 接口**: 在 HIS 系统中配置调用本 API 的接口地址
3. **调用核查**: HIS 在提交输血申请单前调用 `/check` 接口进行核查
4. **处理结果**:
   - `allPassed: true` → 允许提交
   - `allPassed: false` → 根据 `blockedCount` 和 `warningCount` 判断是否拦截

### 批量数据加载模式

如果 HIS 系统需要在外部提供患者和历史数据，可以使用数据文件模式：

```bash
# 启动时指定数据路径
npx ts-node src/server/apiServer.ts --data /path/to/his-data --rules /path/to/rules

# API 调用时不传 patient 和 history，服务器会自动从指定路径加载
curl -X POST http://localhost:3000/check \
  -H "Content-Type: application/json" \
  -d '{
    "request": {
      "requestId": "TR001",
      "patientId": "P001",
      ...
    }
  }'
```

## 错误码

| HTTP状态码 | 说明 |
|-----------|------|
| 200 | 请求成功 |
| 400 | 请求参数错误（JSON格式错误、缺少必填字段等） |
| 404 | 路由不存在 |
| 429 | 操作过于频繁（热重载限制） |
| 500 | 服务器内部错误 |

## 完整 curl 测试脚本

```bash
#!/bin/bash
# test-api.sh - API Server 测试脚本

BASE_URL="http://localhost:3000"

echo "=== 1. 健康检查 ==="
curl -s -X GET "$BASE_URL/health" | jq .

echo ""
echo "=== 2. 获取规则列表 ==="
curl -s -X GET "$BASE_URL/rules" | jq .

echo ""
echo "=== 3. 正常申请单核查 ==="
curl -s -X POST "$BASE_URL/check" \
  -H "Content-Type: application/json" \
  -d '{
    "request": {
      "requestId": "TR001",
      "patientId": "P001",
      "bloodType": "A",
      "rhType": "positive",
      "bloodProductType": "RED_BLOOD_CELL",
      "volume": 2,
      "requestTime": "2024-04-22T09:00:00",
      "department": "血液科",
      "urgency": "ROUTINE",
      "reservationHours": 24,
      "crossMatchId": null
    },
    "patient": {
      "patientId": "P001",
      "name": "王明",
      "bloodType": "A",
      "rhType": "positive",
      "gender": "男",
      "age": 45
    }
  }' | jq .

echo ""
echo "=== 4. Rh阴性血型不匹配拦截测试 ==="
curl -s -X POST "$BASE_URL/check" \
  -H "Content-Type: application/json" \
  -d '{
    "request": {
      "requestId": "TR003",
      "patientId": "P003",
      "bloodType": "B",
      "rhType": "positive",
      "bloodProductType": "RED_BLOOD_CELL",
      "volume": 4,
      "requestTime": "2024-04-22T11:00:00",
      "department": "心外科",
      "urgency": "URGENT",
      "reservationHours": 24,
      "crossMatchId": "CM002"
    },
    "patient": {
      "patientId": "P003",
      "name": "张伟",
      "bloodType": "B",
      "rhType": "negative",
      "gender": "男",
      "age": 55
    }
  }' | jq .

echo ""
echo "=== 5. 24小时超量测试 ==="
curl -s -X POST "$BASE_URL/check" \
  -H "Content-Type: application/json" \
  -d '{
    "request": {
      "requestId": "TR006",
      "patientId": "P001",
      "bloodType": "A",
      "rhType": "positive",
      "bloodProductType": "RED_BLOOD_CELL",
      "volume": 2,
      "requestTime": "2024-04-22T16:00:00",
      "department": "血液科",
      "urgency": "ROUTINE",
      "reservationHours": 24,
      "crossMatchId": "CM004"
    },
    "patient": {
      "patientId": "P001",
      "name": "王明",
      "bloodType": "A",
      "rhType": "positive",
      "gender": "男",
      "age": 45
    },
    "history": [
      {"patientId": "P001", "bloodProductType": "RED_BLOOD_CELL", "volume": 2, "usageTime": "2024-04-21T09:00:00"},
      {"patientId": "P001", "bloodProductType": "RED_BLOOD_CELL", "volume": 2, "usageTime": "2024-04-21T14:00:00"},
      {"patientId": "P001", "bloodProductType": "RED_BLOOD_CELL", "volume": 2, "usageTime": "2024-04-22T07:00:00"},
      {"patientId": "P001", "bloodProductType": "RED_BLOOD_CELL", "volume": 2, "usageTime": "2024-04-22T08:00:00"}
    ]
  }' | jq .
```