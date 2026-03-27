# LIS Middleware Error Semantic Attribution Tool

[![npm version](https://img.shields.io/npm/v/lis-error-semantic-mapper.svg)](https://www.npmjs.com/package/lis-error-semantic-mapper)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen)](https://nodejs.org/)

Input LIS middleware HL7 error logs, and the LLM automatically attributes technical errors to specific business responsible parties (data issues / configuration issues / network issues), generating natural language descriptions that can be directly pasted into work orders, and outputting a visualized error semantic map.

## Features

### Core Features
- **HL7 Error Log Parsing**: Supports parsing HL7 ACK/NAK messages, extracting MSA, ERR, and MSH segments
- **Error Classification Attribution**: Attributes errors to specific responsible parties (data issues, configuration issues, network issues, interface contract issues)
- **LLM Semantic Enhancement**: Calls LLM API for deep semantic attribution of complex errors
- **Work Order Description Generation**: Generates natural language descriptions that can be directly pasted into work orders

### Output Formats
- **JSON**: Structured attribution results for easy program processing
- **Markdown**: Work order summary report for easy pasting into internal systems
- **HTML Visual Report**: ECharts charts displaying error distribution, responsible party pie charts, and time-series trends

### Technical Features
- **Node.js/TypeScript**: Type-safe with excellent performance
- **Multi-data Source Support**: Supports single files, directory batch processing, and large file streaming
- **Pure Rule Fallback Mode**: Automatically falls back to rule engine when LLM is unavailable
- **Multi-language Interface**: Supports Chinese and English interfaces

## Tech Stack

- **Runtime**: Node.js >= 18
- **Language**: TypeScript
- **CLI**: Commander.js / Yargs
- **LLM**: OpenAI API / Anthropic API
- **Visualization**: ECharts
- **HTTP Server**: Express

## Installation

```bash
# Clone the project
git clone <repository-url>
cd lis-error-semantic-mapper

# Install dependencies
npm install

# Configure environment variables
cp .env.example .env
# Edit .env and fill in the API key
```

## Configuration

Configure the following environment variables in the `.env` file:

```env
# OpenAI API (optional, if using LLM functionality)
OPENAI_API_KEY=your_openai_api_key
OPENAI_API_BASE=https://api.openai.com/v1

# Anthropic API (optional)
ANTHROPIC_API_KEY=your_anthropic_api_key

# LLM Model Configuration
LLM_MODEL=gpt-4

# Webhook Notification (optional)
WEBHOOK_URL=
WEBHOOK_TYPE=dingtalk
```

## Usage Examples

### Analyze HL7 Error Logs

```bash
# Use LLM for semantic attribution
npm start analyze --input data/sample-hl7-errors.txt --output ./output --format html --llm

# Use pure rule mode (no API key required)
npm start analyze --input data/sample-hl7-errors.txt --output ./output --format html --no-llm

# Specify output format
npm start analyze --input data/sample-hl7-errors.txt --output ./output --format json
npm start analyze --input data/sample-hl7-errors.txt --output ./output --format markdown
```

### Generate Visual Report

```bash
npm start report --input ./output --output ./report.html
```

### Start Web Service

```bash
npm start serve --port 3000 --input ./output
```

### Health Check

```bash
npm start health
```

### Batch Processing

```bash
# Process entire directory
npm start analyze --input ./logs --output ./output --format html --llm

# Specify language
npm start analyze --input data/sample-hl7-errors.txt --output ./output --lang en
```

### Export

```bash
# Export as CSV
npm start export --format csv --input ./output/result.json --output ./export.csv

# Export as Excel
npm start export --format xlsx --input ./output/result.json --output ./export.xlsx

# Export as PDF
npm start export --format pdf --input ./output/result.json --output ./export.pdf
```

### Webhook Notifications

```bash
# DingTalk notification
npm start analyze --input data/sample-hl7-errors.txt --output ./output --webhook https://oapi.dingtalk.com/robot/send?access_token=xxx --webhook-type dingtalk

# WeChat Work notification
npm start analyze --input data/sample-hl7-errors.txt --output ./output --webhook https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxx --webhook-type wecom
```

## Project Structure

```
lis-error-semantic-mapper/
├── src/
│   ├── cli.ts                    # CLI main entry
│   ├── types/                     # Type definitions
│   │   ├── hl7.ts               # HL7 message types
│   │   ├── attribution.ts       # Attribution types
│   │   ├── llm.ts               # LLM types
│   │   ├── workorder.ts         # Work order types
│   │   └── report.ts            # Report types
│   ├── parsers/                  # Parsers
│   │   └── hl7Parser.ts         # HL7 message parsing
│   ├── classifiers/              # Classifiers
│   │   ├── errorClassifier.ts   # Error classification
│   │   └── ruleBasedClassifier.ts # Rule-based classification
│   ├── analyzers/                # Analyzers
│   │   ├── errorAggregator.ts  # Error aggregation
│   │   └── attributionEnhancer.ts # Attribution enhancement
│   ├── services/                 # Services
│   │   └── llmService.ts        # LLM service
│   ├── generators/               # Generators
│   │   ├── workorderGenerator.ts # Work order generation
│   │   ├── reportGenerator.ts   # HTML report generation
│   │   └── markdownGenerator.ts # Markdown report generation
│   ├── exporters/                # Exporters
│   │   ├── csvExporter.ts
│   │   ├── excelExporter.ts
│   │   └── pdfExporter.ts
│   ├── notifiers/                # Notifiers
│   │   └── webhookNotifier.ts
│   ├── processors/               # Processors
│   │   └── batchProcessor.ts
│   ├── i18n/                     # Internationalization
│   │   ├── index.ts
│   │   ├── zh-CN.json
│   │   └── en-US.json
│   └── commands/                 # CLI commands
│       └── health.ts
├── public/                       # Static resources
│   └── index.html               # Interactive web panel
├── data/                         # Sample data
│   ├── sample-hl7-errors.txt
│   └── error-code-map.json
├── tests/                       # Tests
├── package.json
├── tsconfig.json
└── README.md
```

## Output Format Description

### JSON Output

```json
{
  "summary": {
    "total": 10,
    "byType": {
      "DATA_ISSUE": 3,
      "CONFIG_ISSUE": 2,
      "NETWORK_ISSUE": 4,
      "CONTRACT_ISSUE": 1
    },
    "byParty": {
      "HIS": 2,
      "LIS": 3,
      "Network Center": 2,
      "Third Party": 3
    }
  },
  "attributions": [
    {
      "errorId": "ERR001",
      "errorType": "DATA_ISSUE",
      "party": "HIS",
      "reason": "Patient master record missing or ID mismatch",
      "suggestion": "Check patient record synchronization"
    }
  ]
}
```

### HTML Report

Contains ECharts visualization charts:
- Error type distribution pie chart
- Responsible party distribution pie chart
- Error time-series trend chart
- Error detail table

### Markdown Report

```
# LIS Error Attribution Report

## Summary Statistics
| Type | Count |
|------|-------|
| Data Issue | 3 |
| Configuration Issue | 2 |

## Error Details
### ERR001 - Data Issue
**Responsible Party**: HIS
**Possible Cause**: Patient master record missing
**Suggested Steps**: 1. Check record synchronization 2. Verify patient ID
```

## Sample Data

The project provides sample HL7 error logs and expected attribution results in the `data/` directory:

### Sample Log File

**`data/sample-hl7-errors.txt`** - Contains 10 simulated HL7 ACK/NAK error messages, covering the following error types:

| Error Type | Description | Corresponding MessageControlId |
|---------|------|----------------------|
| Missing Data | Patient ID (PID) segment missing or invalid | MSG001 |
| Format Error | OBR segment missing required field | MSG002 |
| Version Not Supported | Unsupported HL7 version 2.3 | MSG003 |
| Timeout Error | Connection timeout: LIS server not responding | MSG004 |
| Duplicate Submission | MessageControlId already exists | MSG005 |
| Invalid Code | Test item code does not exist in mapping table | MSG006 |
| Network Interruption | Cannot establish connection to target system | MSG007 |
| Type Mismatch | OBX segment data type does not conform to specification | MSG008 |
| Illegal Character | Patient name contains illegal characters | MSG009 |
| Time Format Error | Timestamp format does not conform to HL7 specification | MSG010 |

Each message contains complete MSA + ERR + MSH segments and can be used directly for testing parsing and attribution functionality.

### Expected Attribution Results

**`data/sample-attributions.json`** - Contains expected attribution results for the above 10 errors, including:
- Error type (DATA_ISSUE / CONFIG_ISSUE / NETWORK_ISSUE / CONTRACT_ISSUE)
- Responsible party (HIS / EMR / LIS / Network / Unknown)
- Attribution reason and suggested troubleshooting steps
- Summary statistics (by type, by responsible party)

Can be used to verify error classifier accuracy and end-to-end testing.

### Usage Example

```bash
# Analyze sample data (pure rule mode, no API key required)
npm start analyze --input data/sample-hl7-errors.txt --output ./output --format html --no-llm

# Verify output matches expected attribution
# Compare results in output/ directory with data/sample-attributions.json
```

## API Service

Start the HTTP API server:

```bash
npm start serve --port 3000
```

### Endpoints

- `POST /api/analyze` - Submit HL7 log analysis
- `GET /api/report/:jobId` - Get report URL
- `GET /api/health` - Health check

### Request Example

```bash
curl -X POST http://localhost:3000/api/analyze \
  -H "Content-Type: application/json" \
  -d '{"hl7Logs": "MSH|^~\\&|..."}'
```

## Performance

- Single file processing: ~1000 records/sec
- Batch directory processing: Supports parallel processing
- LLM calls: Supports concurrency control (default 5 concurrent)
- Caching: Automatically caches attribution results for identical error codes

## Development Guide

```bash
# Build
npm run build

# Test
npm test

# Development mode
npm run dev
```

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
