/**
 * CLI 主入口
 * 提供命令行接口进行 HL7 错误日志分析和报告生成
 */

import { Command } from 'commander';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

// 获取当前文件路径（ESM 模式下）
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 读取 package.json 获取版本号
const packageJsonPath = path.join(__dirname, '..', 'package.json');
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
const VERSION = packageJson.version;

// 导入各模块（延迟导入避免循环依赖）
import { parseFile } from './parsers/hl7Parser.js';
import { classifyAndAttribute, generateAttributionSummary } from './classifiers/errorClassifier.js';
import { generateAllWorkOrders } from './generators/workorderGenerator.js';
import { generateReportData, saveHTMLReport } from './generators/reportGenerator.js';
import { LLMService, buildSemanticPrompt, parseLLMResponse } from './services/llmService.js';
import { startServer } from './server/server.js';
import { isRuleBasedMode, generateRuleBasedWorkOrders } from './classifiers/ruleBasedClassifier.js';
import { runHealthCheck, formatHealthReport } from './commands/health.js';
import { setLocale, parseLocale, getMessage } from './i18n/index.js';
import { LLMBatcher } from './concurrency/llmBatcher.js';
import { CacheContext } from './cache/resultCache.js';
import { workOrdersToCSV } from './exporters/csvExporter.js';
import { saveExcel } from './exporters/excelExporter.js';
import { savePDF } from './exporters/pdfExporter.js';
import { sendWebhookNotification, buildWebhookSummaryData, type WebhookType } from './notifiers/webhookNotifier.js';

// 输出目录
const DEFAULT_OUTPUT_DIR = './output';

/**
 * 确保输出目录存在
 */
function ensureOutputDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    console.log(`📁 创建输出目录: ${dirPath}`);
  }
}

/**
 * analyze 子命令 - 分析 HL7 错误日志
 */
async function handleAnalyze(options: {
  input: string;
  output: string;
  format: 'json' | 'html' | 'markdown';
  llm: boolean;
  cache: boolean;
  lang: string;
  webhook?: string;
  webhookType?: WebhookType;
}): Promise<void> {
  // 设置语言
  setLocale(parseLocale(options.lang));

  // 禁用缓存
  if (options.cache === false) {
    process.env.DISABLE_CACHE = 'true';
  }

  // 检测是否强制使用规则模式
  const forceRuleBased = options.llm === false;
  const usingRuleBased = forceRuleBased || isRuleBasedMode();

  console.log('🔍 ' + getMessage('cliMessages.startAnalyze') + '\n');
  console.log(`📂 ${getMessage('cliMessages.inputFile')}: ${options.input}`);
  console.log(`📤 ${getMessage('cliMessages.outputDir')}: ${options.output}`);
  console.log(`📊 ${getMessage('cliMessages.outputFormat')}: ${options.format}`);
  console.log(`🤖 ${usingRuleBased ? getMessage('cliMessages.llmDisabled') : getMessage('cliMessages.llmEnabled')}`);
  console.log(`💾 ${options.cache === false ? getMessage('cliMessages.cacheDisabled') : getMessage('cliMessages.cacheEnabled')}`);
  if (forceRuleBased) {
    console.log('   ' + getMessage('cliMessages.llmForced') + '\n');
  }

  // 解析 HL7 日志文件
  console.log('📖 ' + getMessage('cliMessages.parsing'));
  const parseResult = parseFile(options.input);
  console.log(`   ${getMessage('cliMessages.parseComplete')}: ${parseResult.acks.length} ${getMessage('cliMessages.acksFound')}，${parseResult.failedCount} ${getMessage('cliMessages.parseFailed')}\n`);

  if (parseResult.acks.length === 0) {
    console.log('⚠️  ' + getMessage('cliMessages.noValidMessages'));
    return;
  }

  // 错误分类和归因
  console.log('🔎 ' + getMessage('cliMessages.classifying'));
  const attributions = classifyAndAttribute(parseResult.acks);
  const summary = generateAttributionSummary(attributions);

  console.log(`   ${getMessage('cliMessages.totalErrors')}: ${summary.totalErrors}`);
  console.log(`   ${getMessage('cliMessages.highPriorityErrors')}: ${summary.highPriorityCount}`);
  console.log(`   ${getMessage('cliMessages.errorTypeDistribution')}:`);
  for (const [type, count] of Object.entries(summary.byErrorType)) {
    console.log(`     - ${type}: ${count}`);
  }
  console.log('');

  // 生成归因结果
  let workOrders = generateAllWorkOrders(attributions);

  // 如果启用 LLM 且未强制使用规则模式，进行语义增强
  if (!usingRuleBased && options.llm) {
    console.log('🤖 ' + getMessage('cliMessages.llmAnalyzing'));
    try {
      const llmService = new LLMService();
      if (!llmService.isAvailable()) {
        console.log('⚠️ ' + getMessage('cliMessages.llmUnavailable'));
        console.log('   ' + getMessage('cliMessages.llmUnavailableHint') + '\n');
        console.log('💡 ' + getMessage('cliMessages.llmHint') + '\n');
      } else {
        // 准备 LLM 调用参数
        const items = attributions.map((attr) => {
          const errSegment = attr.ack.errors[0];
          const err: import('./types/hl7.js').HL7Error = errSegment ? {
            code: errSegment.errorCode,
            description: errSegment.description,
            location: errSegment.errorLocation,
            severity: errSegment.severity as 'E' | 'W' | 'I',
          } : {
            code: 'Unknown',
            description: attr.ack.msa.textMessage || 'Unknown error',
            location: 'Unknown',
            severity: 'E' as const,
          };
          return { err, attribution: attr };
        });

        // 创建批处理器（使用缓存和并发控制）
        const cacheContext = new CacheContext();
        const batcher = new LLMBatcher({
          maxConcurrency: 3,
          enableCache: options.cache !== false,
          cacheContext,
        });

        // 使用批处理器执行 LLM 调用
        const semantics = [];
        let processed = 0;
        const total = items.length;

        for (let i = 0; i < items.length; i++) {
          const attr = items[i].attribution;
          console.log(`   ${getMessage('cliMessages.processing')}: ${i + 1}/${total}`);
          try {
            const result = await batcher.processItem(
              { err: items[i].err, attribution: attr },
              async (err, attribution) => {
                const prompt = buildSemanticPrompt(err, attribution);
                const llmResult = await llmService.callLLM(prompt);
                return parseLLMResponse(llmResult, err, attribution);
              }
            );
            semantics.push(result);
            processed++;

            // 显示缓存命中信息
            if (result.timestamp && result.confidence !== undefined) {
              // 结果来自 LLM 调用
            }
          } catch (err) {
            console.log(`   ⚠️ ${getMessage('cliMessages.llmCallFailed')}: ${err instanceof Error ? err.message : 'Unknown error'}`);
          }
        }

        // 使用 LLM 结果重新生成工单
        if (semantics.length > 0) {
          workOrders = generateAllWorkOrders(attributions, semantics);
        }
        console.log('');
      }
    } catch (err) {
      console.log(`⚠️ ${getMessage('cliMessages.llmEnhanceFailed')}: ${err instanceof Error ? err.message : 'Unknown error'}`);
      console.log('   ' + getMessage('cliMessages.llmUnavailableHint') + '\n');
    }
  } else if (usingRuleBased) {
    // 使用纯规则模式生成工单
    console.log('📋 ' + getMessage('cliMessages.usingRuleBased'));
    workOrders = generateRuleBasedWorkOrders(attributions);
    console.log('');
  }

  // 确保输出目录存在
  ensureOutputDir(options.output);

  // 根据格式保存结果
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const baseName = path.basename(options.input, path.extname(options.input));

  let jsonPath: string | undefined;
  let htmlPath: string | undefined;

  if (options.format === 'json' || options.format === 'html') {
    // 保存 JSON 结果
    jsonPath = path.join(options.output, `${baseName}-attributions-${timestamp}.json`);
    fs.writeFileSync(jsonPath, JSON.stringify({
      parseResult,
      attributions,
      summary,
      workOrders,
      generatedAt: new Date().toISOString(),
      generatorVersion: VERSION,
    }, null, 2), 'utf-8');
    console.log(`✅ ${getMessage('cliMessages.saveJson')}: ${jsonPath}`);
  }

  if (options.format === 'html' || options.format === 'markdown') {
    // 生成 HTML 报告
    try {
      const reportData = generateReportData(attributions, workOrders);
      htmlPath = path.join(options.output, `${baseName}-report-${timestamp}.html`);
      saveHTMLReport(reportData, htmlPath);
      console.log(`✅ ${getMessage('cliMessages.generateHtml')}: ${htmlPath}`);
    } catch (err) {
      console.log(`⚠️ ${getMessage('cliMessages.htmlFailed')}: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  }

  // 发送 Webhook 通知（如果配置了）
  if (options.webhook) {
    console.log('\n' + getMessage('webhook.sending'));
    const reportUrl = htmlPath || (jsonPath ? `file://${jsonPath}` : undefined);
    const summaryData = buildWebhookSummaryData(workOrders, summary, reportUrl);
    const webhookResult = await sendWebhookNotification(
      { url: options.webhook, type: options.webhookType || 'dingtalk' },
      summaryData,
      workOrders
    );
    if (webhookResult.success) {
      console.log('✅ ' + getMessage('webhook.sendSuccess'));
    } else {
      console.log('⚠️ ' + getMessage('webhook.sendFailed') + ': ' + webhookResult.message);
    }
  }

  console.log('\n✨ ' + getMessage('cliMessages.analyzeComplete'));
}

/**
 * report 子命令 - 从已有分析结果生成报告
 */
async function handleReport(options: {
  input: string;
  output: string;
  format: 'html' | 'markdown';
  lang: string;
}): Promise<void> {
  // 设置语言
  setLocale(parseLocale(options.lang));

  console.log('📊 ' + getMessage('cliMessages.startReport') + '\n');
  console.log(`📂 ${getMessage('cliMessages.inputDir')}: ${options.input}`);
  console.log(`📤 ${getMessage('cliMessages.outputFile')}: ${options.output}`);
  console.log(`📄 ${getMessage('cliMessages.reportFormat')}: ${options.format}\n`);

  // 查找最新的归因结果文件
  const files = fs.readdirSync(options.input)
    .filter(f => f.endsWith('-attributions-') && f.endsWith('.json'))
    .map(f => ({
      name: f,
      path: path.join(options.input, f),
      time: fs.statSync(path.join(options.input, f)).mtime.getTime()
    }))
    .sort((a, b) => b.time - a.time);

  if (files.length === 0) {
    console.log('⚠️ ' + getMessage('cliMessages.noAttributionFile'));
    return;
  }

  const latestFile = files[0];
  console.log(`📄 ${getMessage('cliMessages.useLatestResult')}: ${latestFile.name}`);

  const data = JSON.parse(fs.readFileSync(latestFile.path, 'utf-8'));
  const { attributions, workOrders } = data;

  // 生成报告
  if (options.format === 'html') {
    const reportData = generateReportData(attributions, workOrders);
    saveHTMLReport(reportData, options.output);
    console.log(`\n✅ ${getMessage('cliMessages.reportComplete')}: ${options.output}`);
  } else {
    console.log('⚠️ Markdown format not yet implemented');
  }
}

/**
 * serve 子命令 - 启动 Web 服务
 */
async function handleServe(options: {
  port: number;
  input: string;
  staticDir?: string;
  lang: string;
}): Promise<void> {
  // 设置语言
  setLocale(parseLocale(options.lang));

  console.log('🌐 ' + getMessage('cliMessages.startServer') + '\n');
  console.log(`📡 ${getMessage('cliMessages.serverPort')}: ${options.port}`);
  console.log(`📂 ${getMessage('cliMessages.serverDataDir')}: ${options.input}`);

  await startServer({
    port: options.port,
    inputDir: options.input,
    staticDir: options.staticDir,
  });
}

/**
 * health 子命令 - 健康检查
 */
async function handleHealth(): Promise<void> {
  const report = runHealthCheck();
  console.log(formatHealthReport(report));

  if (report.overall === 'ERROR') {
    process.exit(1);
  }
}

/**
 * export 子命令 - 导出分析结果为多种格式
 */
async function handleExport(options: {
  input: string;
  output: string;
  format: 'csv' | 'xlsx' | 'pdf';
  lang: string;
}): Promise<void> {
  // 设置语言
  setLocale(parseLocale(options.lang));

  console.log('📤 ' + getMessage('cliMessages.startExport') + '\n');
  console.log(`📂 ${getMessage('cliMessages.inputFile')}: ${options.input}`);
  console.log(`📤 ${getMessage('cliMessages.outputFile')}: ${options.output}`);
  console.log(`📄 ${getMessage('cliMessages.exportFormat')}: ${options.format}\n`);

  // 读取归因结果文件
  let data: {
    workOrders?: import('./types/workorder.js').WorkOrder[];
    attributions?: import('./types/attribution.js').ErrorAttribution[];
  };

  try {
    const content = fs.readFileSync(options.input, 'utf-8');
    const parsed = JSON.parse(content);
    data = parsed;
  } catch (err) {
    console.log('❌ ' + getMessage('cliMessages.exportReadFailed') + ':', err instanceof Error ? err.message : '未知错误');
    process.exit(1);
  }

  const workOrders = data.workOrders || [];

  if (workOrders.length === 0) {
    console.log('⚠️ ' + getMessage('cliMessages.noWorkOrders'));
    return;
  }

  try {
    switch (options.format) {
      case 'csv':
        // 导出 CSV（工单详情）
        const csvContent = workOrdersToCSV(workOrders);
        fs.writeFileSync(options.output, csvContent, 'utf-8');
        console.log(`✅ CSV ${getMessage('cliMessages.exportSuccess')}: ${options.output}`);
        break;

      case 'xlsx':
        // 导出 Excel
        await saveExcel(workOrders, options.output);
        console.log(`✅ Excel ${getMessage('cliMessages.exportSuccess')}: ${options.output}`);
        break;

      case 'pdf':
        // 导出 PDF
        await savePDF(workOrders, options.output, {
          title: 'LIS中间件错误工单报告',
          includeDetails: true,
          includeSummary: true,
        });
        console.log(`✅ PDF ${getMessage('cliMessages.exportSuccess')}: ${options.output}`);
        break;
    }
  } catch (err) {
    console.log(`❌ ${getMessage('cliMessages.exportFailed')}:`, err instanceof Error ? err.message : '未知错误');
    process.exit(1);
  }

  console.log('\n✨ ' + getMessage('cliMessages.exportComplete'));
}

/**
 * 创建 CLI 程序
 */
function createCLI(): Command {
  const program = new Command();

  program
    .name('lis-error-mapper')
    .description('LIS中间件错误语义归因器 - 输入LIS中间件HL7错误日志，LLM自动将技术错误归因到具体业务责任方，生成可直接粘贴进工单的自然语言描述')
    .version(VERSION);

  // analyze 子命令
  program
    .command('analyze')
    .description('分析 HL7 错误日志文件')
    .requiredOption('-i, --input <file>', '输入的 HL7 错误日志文件路径')
    .option('-o, --output <dir>', '输出目录', DEFAULT_OUTPUT_DIR)
    .option('-f, --format <format>', '输出格式: json|html|markdown', 'html')
    .option('--llm', '启用 LLM 语义归因增强', false)
    .option('--no-cache', '禁用缓存')
    .option('--webhook <url>', 'Webhook 通知地址（钉钉/企业微信/飞书）')
    .option('--webhook-type <type>', 'Webhook 类型: dingtalk|wecom|feishu', 'dingtalk')
    .option('--lang <zh|en>', '界面语言', 'zh-CN')
    .action(async (options) => {
      try {
        await handleAnalyze({
          input: options.input,
          output: options.output,
          format: options.format,
          llm: options.llm,
          cache: options.cache,
          lang: options.lang,
          webhook: options.webhook,
          webhookType: options.webhookType as import('./notifiers/webhookNotifier.js').WebhookType,
        });
      } catch (err) {
        console.error('\n❌ ' + getMessage('cliMessages.analyzeFailed') + ':', err instanceof Error ? err.message : '未知错误');
        process.exit(1);
      }
    });

  // report 子命令
  program
    .command('report')
    .description('从已有的分析结果生成报告')
    .requiredOption('-i, --input <dir>', '输入目录（包含归因结果文件）')
    .requiredOption('-o, --output <file>', '输出报告文件路径')
    .option('-f, --format <format>', '报告格式: html|markdown', 'html')
    .option('--lang <zh|en>', '界面语言', 'zh-CN')
    .action(async (options) => {
      try {
        await handleReport({
          input: options.input,
          output: options.output,
          format: options.format,
          lang: options.lang,
        });
      } catch (err) {
        console.error('\n❌ ' + getMessage('cliMessages.reportFailed') + ':', err instanceof Error ? err.message : '未知错误');
        process.exit(1);
      }
    });

  // serve 子命令
  program
    .command('serve')
    .description('启动 Web 服务，提供 HTTP API')
    .option('-p, --port <number>', '服务端口', '3000')
    .option('-i, --input <dir>', '数据目录（存储报告）', './output')
    .option('-s, --static-dir <dir>', '静态文件目录', '')
    .option('--lang <zh|en>', '界面语言', 'zh-CN')
    .action(async (options) => {
      try {
        await handleServe({
          port: parseInt(options.port, 10),
          input: options.input,
          staticDir: options.staticDir || undefined,
          lang: options.lang,
        });
      } catch (err) {
        console.error('\n❌ ' + getMessage('cliMessages.serverFailed') + ':', err instanceof Error ? err.message : '未知错误');
        process.exit(1);
      }
    });

  // health 子命令
  program
    .command('health')
    .description('健康检查，验证环境配置是否正确')
    .option('--lang <zh|en>', '界面语言', 'zh-CN')
    .action(async (options) => {
      try {
        // 设置语言
        setLocale(parseLocale(options.lang));
        await handleHealth();
      } catch (err) {
        console.error('\n❌ ' + getMessage('cliMessages.healthFailed') + ':', err instanceof Error ? err.message : '未知错误');
        process.exit(1);
      }
    });

  // export 子命令
  program
    .command('export')
    .description('将分析结果导出为 CSV/Excel/PDF 格式')
    .requiredOption('-i, --input <file>', '输入的归因结果 JSON 文件路径')
    .requiredOption('-o, --output <file>', '输出文件路径')
    .requiredOption('-f, --format <format>', '导出格式: csv|xlsx|pdf')
    .option('--lang <zh|en>', '界面语言', 'zh-CN')
    .action(async (options) => {
      try {
        await handleExport({
          input: options.input,
          output: options.output,
          format: options.format,
          lang: options.lang,
        });
      } catch (err) {
        console.error('\n❌ ' + getMessage('cliMessages.exportFailed') + ':', err instanceof Error ? err.message : '未知错误');
        process.exit(1);
      }
    });

  return program;
}

// 主入口
const program = createCLI();
program.parse(process.argv);

// 如果没有传入任何参数，显示帮助
if (process.argv.length === 2) {
  program.help();
}