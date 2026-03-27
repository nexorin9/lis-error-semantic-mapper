/**
 * 报告路由
 * GET /api/report/:jobId - 获取指定报告
 * GET /api/reports - 列出所有可用报告
 */
import { Router } from 'express';
import * as fs from 'fs';
import * as path from 'path';

export interface ReportRouterOptions {
  inputDir: string;
}

export function createReportRouter(options: ReportRouterOptions): Router {
  const router = Router();

  /**
   * GET /api/reports
   * 列出所有可用报告
   */
  router.get('/', (_req, res) => {
    try {
      const inputDir = options.inputDir || './output';

      if (!fs.existsSync(inputDir)) {
        res.json({ reports: [] });
        return;
      }

      const files = fs.readdirSync(inputDir)
        .filter(f => f.endsWith('.html'))
        .map(f => {
          const filePath = path.join(inputDir, f);
          return {
            name: f,
            url: `/api/report/${f.replace('.html', '')}`,
            time: fs.statSync(filePath).mtime.toISOString(),
            size: fs.statSync(filePath).size,
          };
        })
        .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime());

      res.json({ reports: files });
    } catch (err) {
      console.error('获取报告列表失败:', err);
      res.json({ reports: [] });
    }
  });

  /**
   * GET /api/report/:jobId
   * 获取指定报告
   */
  router.get('/:jobId', (req, res) => {
    try {
      const { jobId } = req.params;
      const inputDir = options.inputDir || './output';

      // 尝试直接匹配文件
      let reportPath = path.join(inputDir, `${jobId}.html`);

      // 如果不存在，尝试在目录中查找最接近的
      if (!fs.existsSync(reportPath)) {
        const files = fs.readdirSync(inputDir).filter(f => f.includes(jobId) && f.endsWith('.html'));
        if (files.length > 0) {
          reportPath = path.join(inputDir, files[0]);
        }
      }

      if (!fs.existsSync(reportPath)) {
        res.status(404).json({
          success: false,
          error: '报告不存在',
          message: `未找到 ID 为 ${jobId} 的报告`,
        });
        return;
      }

      res.sendFile(reportPath);
    } catch (err) {
      console.error('获取报告失败:', err);
      res.status(500).json({
        success: false,
        error: '获取报告失败',
        message: err instanceof Error ? err.message : '未知错误',
      });
    }
  });

  return router;
}
