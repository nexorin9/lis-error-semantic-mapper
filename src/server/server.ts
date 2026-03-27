/**
 * JSON API 服务器
 * 提供 HTTP API 接口调用分析功能
 */
import express, { Express } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { createHealthRouter } from './routes/health.js';
import { createAnalyzeRouter } from './routes/analyze.js';
import { createReportRouter, ReportRouterOptions } from './routes/report.js';

// 获取当前文件路径（ESM 模式下）
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ServerOptions {
  port: number;
  inputDir: string;
  staticDir?: string;
}

/**
 * 创建 Express 应用
 */
export function createApp(options: ServerOptions): Express {
  const app = express();

  // CORS 支持
  app.use((_req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    next();
  });

  // 处理 preflight 请求
  app.options('*', (_req, res) => {
    res.sendStatus(200);
  });

  // JSON body 解析（增加限制）
  app.use(express.json({ limit: '10mb' }));

  // 静态文件服务
  const staticPath = options.staticDir || path.join(__dirname, '..', '..', 'public');
  if (fs.existsSync(staticPath)) {
    app.use(express.static(staticPath));
    console.log(`📁 静态文件目录: ${staticPath}`);
  }

  // 挂载路由
  app.use('/api/health', createHealthRouter());
  app.use('/api/analyze', createAnalyzeRouter());

  const reportOptions: ReportRouterOptions = { inputDir: options.inputDir };
  app.use('/api/report', createReportRouter(reportOptions));
  app.use('/api/reports', createReportRouter(reportOptions));

  // 全局错误处理
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('服务器错误:', err);
    res.status(500).json({
      success: false,
      error: '服务器内部错误',
      message: err.message,
    });
  });

  return app;
}

/**
 * 启动服务器
 */
export async function startServer(options: ServerOptions): Promise<void> {
  const app = createApp(options);

  return new Promise((resolve) => {
    app.listen(options.port, () => {
      console.log('\n✅ JSON API 服务器已启动');
      console.log(`📡 端口: ${options.port}`);
      console.log(`📂 数据目录: ${options.inputDir}`);
      console.log(`\n可用端点:`);
      console.log(`   GET  http://localhost:${options.port}/api/health`);
      console.log(`   POST http://localhost:${options.port}/api/analyze`);
      console.log(`   GET  http://localhost:${options.port}/api/reports`);
      console.log(`   GET  http://localhost:${options.port}/api/report/:jobId`);
      console.log(`\n按 Ctrl+C 停止服务\n`);
      resolve();
    });
  });
}

// 主入口（直接运行此文件时）
const DEFAULT_PORT = 3000;
const DEFAULT_INPUT_DIR = './output';

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = parseInt(process.env.PORT || String(DEFAULT_PORT), 10);
  const inputDir = process.env.INPUT_DIR || DEFAULT_INPUT_DIR;
  const staticDir = process.env.STATIC_DIR || undefined;

  console.log('🌐 启动 LIS 错误语义归因 API 服务器...\n');

  startServer({ port, inputDir, staticDir }).catch((err) => {
    console.error('服务器启动失败:', err);
    process.exit(1);
  });
}
