# LIS 中间件错误语义归因器

[![npm version](https://img.shields.io/npm/v/lis-error-semantic-mapper.svg)](https://www.npmjs.com/package/lis-error-semantic-mapper)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen)](https://nodejs.org/)

输入 LIS 中间件 HL7 错误日志，LLM 自动将技术错误归因到具体业务责任方（数据问题/配置问题/网络问题），生成可直接粘贴进工单的自然语言描述，输出可视化错误语义地图。

## 功能特性

### 核心功能
- **HL7 错误日志解析**：支持解析 HL7 ACK/NAK 报文，提取 MSA、ERR、MSH 段
- **错误分类归因**：将错误归因到具体责任方（数据问题、配置问题、网络问题、接口契约问题）
- **LLM 语义增强**：调用 LLM API 对复杂错误进行深度语义归因
- **工单描述生成**：生成可直接粘贴进工单的自然语言描述

### 输出格式
- **JSON**：结构化归因结果，便于程序处理
- **Markdown**：工单汇总报告，便于内部系统粘贴
- **HTML 可视化报告**：ECharts 图表展示错误分布、责任方饼图、时序趋势

### 技术特性
- **Node.js/TypeScript**：类型安全，性能优异
- **多数据源支持**：支持单文件、目录批量、超大文件流式处理
- **纯规则降级模式**：LLM 不可用时自动降级到规则引擎
- **多语言界面**：支持中文和英文界面

## 技术栈

- **Runtime**: Node.js >= 18
- **Language**: TypeScript
- **CLI**: Commander.js / Yargs
- **LLM**: OpenAI API / Anthropic API
- **Visualization**: ECharts
- **HTTP Server**: Express

## 安装步骤

```bash
# 克隆项目
git clone <repository-url>
cd lis-error-semantic-mapper

# 安装依赖
npm install

# 配置环境变量
cp .env.example .env
# 编辑 .env 填入 API key
```

## 配置说明

在 `.env` 文件中配置以下环境变量：

```env
# OpenAI API（可选，如使用 LLM 功能）
OPENAI_API_KEY=your_openai_api_key
OPENAI_API_BASE=https://api.openai.com/v1

# Anthropic API（可选）
ANTHROPIC_API_KEY=your_anthropic_api_key

# LLM 模型配置
LLM_MODEL=gpt-4

#Webhook 通知（可选）
WEBHOOK_URL=
WEBHOOK_TYPE=dingtalk
```

## 使用示例

### 分析 HL7 错误日志

```bash
# 使用 LLM 进行语义归因
npm start analyze --input data/sample-hl7-errors.txt --output ./output --format html --llm

# 使用纯规则模式（无需 API key）
npm start analyze --input data/sample-hl7-errors.txt --output ./output --format html --no-llm

# 指定输出格式
npm start analyze --input data/sample-hl7-errors.txt --output ./output --format json
npm start analyze --input data/sample-hl7-errors.txt --output ./output --format markdown
```

### 生成可视化报告

```bash
npm start report --input ./output --output ./report.html
```

### 启动 Web 服务

```bash
npm start serve --port 3000 --input ./output
```

### 健康检查

```bash
npm start health
```

### 批量处理

```bash
# 处理整个目录
npm start analyze --input ./logs --output ./output --format html --llm

# 指定语言
npm start analyze --input data/sample-hl7-errors.txt --output ./output --lang en
```

### 导出功能

```bash
# 导出为 CSV
npm start export --format csv --input ./output/result.json --output ./export.csv

# 导出为 Excel
npm start export --format xlsx --input ./output/result.json --output ./export.xlsx

# 导出为 PDF
npm start export --format pdf --input ./output/result.json --output ./export.pdf
```

### Webhook 通知

```bash
# 钉钉通知
npm start analyze --input data/sample-hl7-errors.txt --output ./output --webhook https://oapi.dingtalk.com/robot/send?access_token=xxx --webhook-type dingtalk

# 企业微信通知
npm start analyze --input data/sample-hl7-errors.txt --output ./output --webhook https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=xxx --webhook-type wecom
```

## 项目结构

```
lis-error-semantic-mapper/
├── src/
│   ├── cli.ts                    # CLI 主入口
│   ├── types/                     # 类型定义
│   │   ├── hl7.ts               # HL7 报文类型
│   │   ├── attribution.ts       # 归因类型
│   │   ├── llm.ts               # LLM 类型
│   │   ├── workorder.ts         # 工单类型
│   │   └── report.ts            # 报告类型
│   ├── parsers/                  # 解析器
│   │   └── hl7Parser.ts         # HL7 报文解析
│   ├── classifiers/              # 分类器
│   │   ├── errorClassifier.ts   # 错误分类
│   │   └── ruleBasedClassifier.ts # 规则分类
│   ├── analyzers/                # 分析器
│   │   ├── errorAggregator.ts  # 错误聚合
│   │   └── attributionEnhancer.ts # 归因增强
│   ├── services/                 # 服务
│   │   └── llmService.ts        # LLM 服务
│   ├── generators/               # 生成器
│   │   ├── workorderGenerator.ts # 工单生成
│   │   ├── reportGenerator.ts   # HTML 报告生成
│   │   └── markdownGenerator.ts # Markdown 报告生成
│   ├── exporters/                # 导出器
│   │   ├── csvExporter.ts
│   │   ├── excelExporter.ts
│   │   └── pdfExporter.ts
│   ├── notifiers/                # 通知器
│   │   └── webhookNotifier.ts
│   ├── processors/               # 处理器
│   │   └── batchProcessor.ts
│   ├── i18n/                     # 国际化
│   │   ├── index.ts
│   │   ├── zh-CN.json
│   │   └── en-US.json
│   └── commands/                 # CLI 命令
│       └── health.ts
├── public/                       # 静态资源
│   └── index.html               # 交互式 Web 面板
├── data/                         # 示例数据
│   ├── sample-hl7-errors.txt
│   └── error-code-map.json
├── tests/                       # 测试
├── package.json
├── tsconfig.json
└── README.md
```

## 输出格式说明

### JSON 输出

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
      "网络中心": 2,
      "第三方": 3
    }
  },
  "attributions": [
    {
      "errorId": "ERR001",
      "errorType": "DATA_ISSUE",
      "party": "HIS",
      "reason": "患者主档缺失或ID不匹配",
      "suggestion": "检查患者档案同步"
    }
  ]
}
```

### HTML 报告

包含 ECharts 可视化图表：
- 错误类型分布饼图
- 责任方分布饼图
- 错误时序趋势图
- 错误详情表格

### Markdown 报告

```
# LIS 错误归因报告

## 汇总统计
| 类型 | 数量 |
|------|------|
| 数据问题 | 3 |
| 配置问题 | 2 |

## 错误详情
### ERR001 - 数据问题
**责任方**: HIS
**可能原因**: 患者主档缺失
**建议步骤**: 1. 检查档案同步 2. 核实患者ID
```

## 示例数据

项目提供了示例 HL7 错误日志和预期归因结果，位于 `data/` 目录：

### 示例日志文件

**`data/sample-hl7-errors.txt`** - 包含 10 条模拟 HL7 ACK/NAK 错误报文，覆盖以下错误类型：

| 错误类型 | 描述 | 对应 MessageControlId |
|---------|------|----------------------|
| 数据缺失 | 患者ID(PID)段缺失或无效 | MSG001 |
| 格式错误 | OBR段缺少必填字段 | MSG002 |
| 版本不支持 | 不支持的HL7版本2.3 | MSG003 |
| 超时错误 | 连接超时：LIS服务端未响应 | MSG004 |
| 重复提交 | MessageControlId 已存在 | MSG005 |
| 代码无效 | 检验项目代码在对照表中不存在 | MSG006 |
| 网络中断 | 无法建立到目标系统的连接 | MSG007 |
| 类型不匹配 | OBX段数据类型与规范不符 | MSG008 |
| 非法字符 | 患者姓名包含非法字符 | MSG009 |
| 时间格式错误 | 时间戳格式不符合HL7规范 | MSG010 |

每条报文包含完整的 MSA + ERR + MSH 段，可直接用于测试解析和归因功能。

### 预期归因结果

**`data/sample-attributions.json`** - 包含上述 10 条错误的预期归因结果，包括：
- 错误类型（DATA_ISSUE / CONFIG_ISSUE / NETWORK_ISSUE / CONTRACT_ISSUE）
- 责任方（HIS / EMR / LIS / 网络 / 未知）
- 归因理由和建议排查步骤
- 汇总统计（按类型、按责任方）

可用于验证错误分类器的准确性和端到端测试。

### 使用示例

```bash
# 使用示例数据分析（纯规则模式，无需 API key）
npm start analyze --input data/sample-hl7-errors.txt --output ./output --format html --no-llm

# 验证输出与预期归因是否一致
# 比对 output/ 目录下的结果与 data/sample-attributions.json
```

## API 服务

启动 HTTP API 服务器：

```bash
npm start serve --port 3000
```

### 端点

- `POST /api/analyze` - 提交 HL7 日志分析
- `GET /api/report/:jobId` - 获取报告 URL
- `GET /api/health` - 健康检查

### 请求示例

```bash
curl -X POST http://localhost:3000/api/analyze \
  -H "Content-Type: application/json" \
  -d '{"hl7Logs": "MSH|^~\\&|..."}'
```

## 性能说明

- 单文件处理：~1000 条/秒
- 批量目录处理：支持并行处理
- LLM 调用：支持并发控制（默认 5 并发）
- 缓存：自动缓存相同错误码的归因结果

## 开发指南

```bash
# 构建
npm run build

# 测试
npm test

# 开发模式
npm run dev
```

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
