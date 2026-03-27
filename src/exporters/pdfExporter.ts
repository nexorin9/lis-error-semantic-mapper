/**
 * PDF 导出器
 * 将工单数据导出为 PDF 格式
 */

import type { WorkOrder } from '../types/workorder.js';
import { ErrorType } from '../types/attribution.js';
import { Urgency as UrgencyEnum, WorkOrderStatus } from '../types/workorder.js';

/** PDF 导出选项 */
export interface PDFExportOptions {
  title?: string;
  includeDetails?: boolean;
  includeSummary?: boolean;
  pageSize?: 'A4' | 'Letter';
}

/** 异步保存 PDF 文件 */
export async function savePDF(
  workOrders: WorkOrder[],
  filepath: string,
  options: PDFExportOptions = {}
): Promise<void> {
  const {
    title = 'LIS中间件错误工单报告',
    includeDetails = true,
    includeSummary = true,
    pageSize = 'A4',
  } = options;

  const PDFDocument = (await import('pdfkit')).default;
  const doc = new PDFDocument({
    size: pageSize,
    margin: 50,
    info: {
      Title: title,
      Author: 'LIS Error Semantic Mapper',
      Subject: 'LIS中间件错误工单报告',
    },
  });

  const stream = doc.pipe(
    (await import('fs')).createWriteStream(filepath)
  );

  // 标题
  doc.fontSize(20).font('Helvetica-Bold').text(title, { align: 'center' });
  doc.moveDown();
  doc.fontSize(10).font('Helvetica').text(`生成时间: ${new Date().toLocaleString('zh-CN')}`, { align: 'center' });
  doc.moveDown(2);

  // 汇总统计
  if (includeSummary) {
    const totalItems = workOrders.reduce((sum, wo) => sum + wo.items.length, 0);
    const pendingItems = workOrders.reduce(
      (sum, wo) => sum + wo.items.filter(item => item.status === WorkOrderStatus.PENDING).length,
      0
    );
    const highPriorityItems = workOrders.reduce(
      (sum, wo) => sum + wo.items.filter(item => item.urgency <= UrgencyEnum.P2_HIGH).length,
      0
    );

    doc.fontSize(14).font('Helvetica-Bold').text('汇总统计');
    doc.moveDown(0.5);
    doc.fontSize(11).font('Helvetica');

    const summaryData = [
      ['总工单数', totalItems.toString()],
      ['待处理', pendingItems.toString()],
      ['已解决', (totalItems - pendingItems).toString()],
      ['高优先级(P1/P2)', highPriorityItems.toString()],
    ];

    for (const [label, value] of summaryData) {
      doc.text(`${label}: ${value}`);
    }

    doc.moveDown(2);
  }

  // 工单详情
  if (includeDetails) {
    for (const workOrder of workOrders) {
      // 检查是否需要换页
      if (doc.y > doc.page.height - 150) {
        doc.addPage();
      }

      doc.fontSize(14).font('Helvetica-Bold').text(workOrder.title);
      doc.moveDown(0.5);

      for (const item of workOrder.items) {
        // 检查是否需要换页
        if (doc.y > doc.page.height - 100) {
          doc.addPage();
        }

        // 工单条目
        doc.fontSize(12).font('Helvetica-Bold');
        doc.text(`${getUrgencyText(item.urgency)} - ${getErrorTypeText(item.errorType)}`);
        doc.moveDown(0.3);

        doc.fontSize(10).font('Helvetica');

        // 错误详情
        doc.text(`错误码: ${item.errorDetails.errorCode}`, { indent: 10 });
        doc.text(`错误位置: ${item.errorDetails.errorLocation}`, { indent: 10 });
        doc.text(`严重程度: ${item.errorDetails.severity}`, { indent: 10 });
        doc.moveDown(0.3);

        // 问题概述
        doc.font('Helvetica-Bold').text('问题概述:', { indent: 10 });
        doc.font('Helvetica').text(item.problemSummary, { indent: 20 });
        doc.moveDown(0.3);

        // 可能原因
        if (item.possibleCauses.length > 0) {
          doc.font('Helvetica-Bold').text('可能原因:', { indent: 10 });
          for (const cause of item.possibleCauses.slice(0, 3)) {
            doc.font('Helvetica').text(`• ${cause}`, { indent: 20 });
          }
          doc.moveDown(0.3);
        }

        // 建议步骤
        if (item.suggestedSteps.length > 0) {
          doc.font('Helvetica-Bold').text('建议排查步骤:', { indent: 10 });
          for (let i = 0; i < Math.min(item.suggestedSteps.length, 4); i++) {
            doc.font('Helvetica').text(`${i + 1}. ${item.suggestedSteps[i]}`, { indent: 20 });
          }
          doc.moveDown(0.3);
        }

        // 责任方
        doc.text(`责任人: ${item.responsibleParty}`, { indent: 10 });
        doc.text(`状态: ${getStatusText(item.status)}`, { indent: 10 });
        doc.text(`创建时间: ${item.createdAt}`, { indent: 10 });

        // 根因分析（如果有）
        if (item.rootCause) {
          doc.moveDown(0.3);
          doc.font('Helvetica-Bold').text('根因分析:', { indent: 10 });
          doc.font('Helvetica').text(item.rootCause, { indent: 20 });
        }

        doc.moveDown();
        doc.moveTo(50, doc.y).lineTo(doc.page.width - 50, doc.y).stroke();
        doc.moveDown();
      }
    }
  }

  // 页脚
  const totalPages = doc.bufferedPageRange().count;
  for (let i = 0; i < totalPages; i++) {
    doc.switchToPage(i);
    doc.fontSize(8).font('Helvetica').text(
      `第 ${i + 1} / ${totalPages} 页`,
      50,
      doc.page.height - 30,
      { align: 'center', width: doc.page.width - 100 }
    );
  }

  doc.end();

  return new Promise((resolve, reject) => {
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

/** 获取错误类型文本 */
function getErrorTypeText(errorType: ErrorType): string {
  switch (errorType) {
    case ErrorType.DATA_ISSUE:
      return '数据问题';
    case ErrorType.CONFIG_ISSUE:
      return '配置问题';
    case ErrorType.NETWORK_ISSUE:
      return '网络问题';
    case ErrorType.CONTRACT_ISSUE:
      return '接口契约问题';
    default:
      return '未知问题';
  }
}

/** 获取紧急程度文本 */
function getUrgencyText(urgency: UrgencyEnum): string {
  switch (urgency) {
    case UrgencyEnum.P1_CRITICAL:
      return 'P1-紧急';
    case UrgencyEnum.P2_HIGH:
      return 'P2-高紧急';
    case UrgencyEnum.P3_MEDIUM:
      return 'P3-中等';
    case UrgencyEnum.P4_LOW:
      return 'P4-低紧急';
    case UrgencyEnum.P5_PLANNED:
      return 'P5-计划性';
    default:
      return '未知';
  }
}

/** 获取状态文本 */
function getStatusText(status: WorkOrderStatus): string {
  switch (status) {
    case WorkOrderStatus.PENDING:
      return '待处理';
    case WorkOrderStatus.IN_PROGRESS:
      return '处理中';
    case WorkOrderStatus.RESOLVED:
      return '已解决';
    case WorkOrderStatus.CLOSED:
      return '已关闭';
    default:
      return '未知';
  }
}