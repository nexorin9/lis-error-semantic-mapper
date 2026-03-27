/**
 * 分析路由
 * POST /api/analyze - 分析 HL7 错误日志
 */
import { Router } from 'express';
import { parseHL7Text } from '../../parsers/hl7Parser.js';
import { classifyAndAttribute, generateAttributionSummary } from '../../classifiers/errorClassifier.js';
import { generateAllWorkOrders } from '../../generators/workorderGenerator.js';
import { generateReportData } from '../../generators/reportGenerator.js';

export function createAnalyzeRouter(): Router {
  const router = Router();

  /**
   * POST /api/analyze
   * 接受 HL7 日志文本，返回归因结果
   */
  router.post('/', async (req, res) => {
    try {
      const { hl7Text } = req.body;

      if (!hl7Text) {
        res.status(400).json({
          success: false,
          error: '缺少 hl7Text 参数',
          message: '请在请求体中提供 hl7Text 字段，包含要分析的 HL7 ACK/NACK 报文文本',
        });
        return;
      }

      console.log('📨 收到分析请求...');
      console.log(`   输入长度: ${hl7Text.length} 字符`);

      // 解析 HL7 文本
      const parseResult = parseHL7Text(hl7Text);
      console.log(`   解析完成: ${parseResult.acks.length} 个 ACK/NACK，${parseResult.failedCount} 个失败`);

      // 错误分类和归因
      const attributions = classifyAndAttribute(parseResult.acks);
      const summary = generateAttributionSummary(attributions);

      // 生成工单
      const workOrders = generateAllWorkOrders(attributions);

      // 生成报告数据
      const reportData = generateReportData(attributions, workOrders);

      res.json({
        success: true,
        parseResult,
        attributions,
        summary,
        workOrders,
        reportData,
      });
    } catch (err) {
      console.error('分析失败:', err);
      res.status(500).json({
        success: false,
        error: '分析失败',
        message: err instanceof Error ? err.message : '未知错误',
      });
    }
  });

  return router;
}
