/**
 * 健康检查路由
 */
import { Router } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 获取 package.json 获取版本号
const packageJsonPath = path.join(__dirname, '..', '..', '..', 'package.json');
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
const VERSION = packageJson.version;

export function createHealthRouter(): Router {
  const router = Router();

  /**
   * GET /api/health
   * 健康检查端点
   */
  router.get('/', (_req, res) => {
    res.json({
      status: 'ok',
      version: VERSION,
      timestamp: new Date().toISOString(),
      service: 'lis-error-semantic-mapper',
    });
  });

  return router;
}
