# Blood Transfusion Safety Checker

**Blood Transfusion Safety Checker** — A deterministic rule engine-based transfusion safety verification tool.

## Overview

Reads transfusion requests, patient records, and historical blood usage data, using a deterministic rule engine to verify:

- 24-hour blood usage exceeding limits
- Blood reservation expired
- Rh-negative isolation
- Emergency blood use approval
- Cross-match records

Outputs "Pass/Block+Reason". Pure rule engine, no LLM required, reliable and fast.

## Core Features

- **Pure Rule Engine**: Deterministic verification, no LLM hallucination risk
- **Multi-mode Support**: CLI single/batch verification, API Server, scan mode, interactive mode
- **Chinese Localization**: All outputs, block messages, and reports in Chinese
- **Configurable Rules**: JSON rule files, flexible extension
- **Multiple Output Formats**: Console color output, JSON, HTML report, CSV export
- **Webhook Notifications**: Support for WeCom/DingTalk bot alerts

## Tech Stack

- **Runtime**: Node.js (>=14)
- **Language**: TypeScript
- **CLI Framework**: commander
- **Color Output**: chalk

## Quick Start

### Installation

```bash
npm install
```

### Build

```bash
npm run build
```

### Sample Data Verification

```bash
# Single verification
npx ts-node src/cli/main.ts --request data/sample-requests.csv --patient data/sample-patients.csv --history data/sample-history.csv

# Batch verification
npx ts-node src/cli/main.ts --file data/

# Start API service
npx ts-node src/server/apiServer.ts
```

### Usage Examples

```bash
# Single request verification
npx ts-node src/cli/main.ts \
  --request ./data/sample-requests.csv \
  --patient ./data/sample-patients.csv \
  --history ./data/sample-history.csv

# Specify rule file
npx ts-node src/cli/main.ts \
  --request ./data/sample-requests.csv \
  --rules ./rules/default-rules.json

# Output JSON format
npx ts-node src/cli/main.ts \
  --request ./data/sample-requests.csv \
  --format json

# Start interactive mode
npx ts-node src/cli/main.ts --interactive

# Start API service
npx ts-node src/server/apiServer.ts
```

## Rule Configuration

Rules are stored as JSON files in the `rules/` directory. Example:

```json
{
  "ruleId": "RULE_001",
  "name": "24-hour blood usage limit",
  "description": "Whole blood/red blood cells not to exceed 4 units within 24 hours",
  "condition": {
    "field": "usage24h",
    "operator": "greaterThan",
    "threshold": 4
  },
  "action": {
    "blockedReason": "24-hour blood usage exceeds limit (4 units)",
    "severity": "error",
    "suggestedAction": "Please apply in batches or wait until after 24 hours"
  },
  "bloodProductType": ["红细胞", "全血"],
  "enabled": true
}
```

## Project Structure

```
blood-transfusion-safety-checker/
├── src/
│   ├── cli/           # CLI entry
│   ├── engine/        # Rule engine core
│   ├── loaders/       # CSV/TSV data loaders
│   ├── reports/       # Report generators
│   ├── server/        # API Server
│   ├── types/         # TypeScript type definitions
│   ├── utils/         # Utility modules
│   └── notifiers/     # Alert notifications
├── rules/             # Rule configuration files
├── data/              # Sample data
└── logs/              # Log directory
```

## Use Cases

- **Blood Bank / Transfusion Department**: Blood request verification
- **Medical Affairs / Quality Control Office**: Transfusion safety supervision
- **Information科**: HIS system integration
- **Nursing Station**: Self-check before blood request submission

## Notes

- This tool is for auxiliary verification only; final clinical decisions must be made by medical staff
- Rule configuration should be adjusted according to your hospital's actual situation
- It is recommended to regularly update rules to comply with the latest clinical guidelines and regulations

## FAQ

### Q1: How to add custom rules?
Create a new JSON file in the `rules/` directory, referring to the format in `default-rules.json`. Rule files include: rule ID, name, conditions (field, comparison operator, threshold), block action (message, severity level, suggested action). Use the `--rules` parameter to specify the rule file path.

### Q2: What blood product types are supported?
Supported: Red blood cells, whole blood, plasma, platelets, cryoprecipitate. Specify applicable blood product types via the `bloodProductType` array in rule configuration.

### Q3: How to integrate with HIS system?
The API Server mode (`src/server/apiServer.ts`) is recommended, providing HTTP POST `/check` endpoint that accepts JSON-formatted request data and returns verification results. See `api-examples.md` for detailed examples.

### Q4: What is the maximum data volume for batch verification?
A single batch verification is recommended to not exceed 1000 records. For larger volumes, execute in batches or use the API Server's batch interface.

### Q5: What comparison operators does the rule engine support?
Supported: `equals`, `notEquals`, `greaterThan`, `lessThan`, `greaterThanOrEqual`, `lessThanOrEqual`, `contains`, `in`.

### Q6: How to view complete verification logs?
Logs are saved in `logs/check-YYYY-MM-DD.log`. Use `transfusion-check logs --date <date>` to query logs.

### Q7: What output formats are supported?
Supported: Console color output (default), JSON (`--format json`), HTML report (`src/reports/htmlReporter.ts`), CSV export (`src/reports/csvExporter.ts`).

### Q8: How to set configuration file path?
Three methods: 1) Default reads `config.json`; 2) Specify via `--config` parameter; 3) Environment variable override (`.env` file).

### Q9: How to enable/disable specific rules?
Use `transfusion-check rules disable <ruleId>` to disable a rule, `transfusion-check rules enable <ruleId>` to enable a rule. Modified rules take effect immediately.

### Q10: How to use scan mode?
Scan mode listens to standard input, parses barcode data (format configurable, e.g., `BLD-XXXXXX`), and automatically triggers verification. Supports terminal color and sound prompts.

## License

MIT License

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
