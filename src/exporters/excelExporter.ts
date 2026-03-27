/**
 * Excel 导出器
 * 将工单数据导出为 Excel 格式（xlsx）
 */

import type { WorkOrder } from '../types/workorder.js';
import { ErrorType } from '../types/attribution.js';
import { Urgency as UrgencyEnum, WorkOrderStatus } from '../types/workorder.js';

/** 将工单数据转换为 Excel 工作表数据 */
export function workOrdersToExcelSheets(workOrders: WorkOrder[]): Record<string, unknown[][]> {
  const sheets: Record<string, unknown[][]> = {};

  // 工单详情表
  const detailHeaders = [
    '工单标题',
    '工单ID',
    '消息控制ID',
    '错误类型',
    '问题概述',
    '可能原因',
    '建议排查步骤',
    '责任人',
    '紧急程度',
    '状态',
    '错误码',
    '错误位置',
    '严重程度',
    '错误消息',
    '语义解释',
    '根因分析',
    '业务影响',
    '创建时间',
  ];

  const detailRows: unknown[][] = [detailHeaders];

  for (const workOrder of workOrders) {
    for (const item of workOrder.items) {
      detailRows.push([
        workOrder.title,
        item.id,
        item.messageControlId,
        getErrorTypeText(item.errorType),
        item.problemSummary,
        item.possibleCauses.join('\n'),
        item.suggestedSteps.join('\n'),
        item.responsibleParty,
        getUrgencyText(item.urgency),
        getStatusText(item.status),
        item.errorDetails.errorCode,
        item.errorDetails.errorLocation,
        item.errorDetails.severity,
        item.errorDetails.textMessage,
        item.semanticExplanation || '',
        item.rootCause || '',
        item.businessImpact || '',
        item.createdAt,
      ]);
    }
  }
  sheets['工单详情'] = detailRows;

  // 汇总统计表
  const totalItems = workOrders.reduce((sum, wo) => sum + wo.items.length, 0);
  const pendingItems = workOrders.reduce(
    (sum, wo) => sum + wo.items.filter(item => item.status === WorkOrderStatus.PENDING).length,
    0
  );

  const byErrorType: Record<string, number> = {};
  const byResponsibleParty: Record<string, number> = {};
  const byUrgency: Record<string, number> = {};

  for (const wo of workOrders) {
    for (const item of wo.items) {
      const errorTypeKey = getErrorTypeText(item.errorType);
      byErrorType[errorTypeKey] = (byErrorType[errorTypeKey] || 0) + 1;
      byResponsibleParty[item.responsibleParty] = (byResponsibleParty[item.responsibleParty] || 0) + 1;
      const urgencyKey = getUrgencyText(item.urgency);
      byUrgency[urgencyKey] = (byUrgency[urgencyKey] || 0) + 1;
    }
  }

  const summaryRows: unknown[][] = [
    ['LIS中间件错误工单汇总统计'],
    ['生成时间', new Date().toISOString()],
    [''],
    ['统计项', '数值'],
    ['总工单数', totalItems],
    ['待处理', pendingItems],
    ['已解决', totalItems - pendingItems],
    [''],
    ['按错误类型统计', ''],
    ...Object.entries(byErrorType).map(([type, count]) => [type, count]),
    [''],
    ['按责任方统计', ''],
    ...Object.entries(byResponsibleParty).map(([party, count]) => [party, count]),
    [''],
    ['按紧急程度统计', ''],
    ...Object.entries(byUrgency).map(([urgency, count]) => [urgency, count]),
  ];
  sheets['汇总统计'] = summaryRows;

  // 高优先级工单表
  const highPriorityRows: unknown[][] = [
    ['工单ID', '错误类型', '问题概述', '责任人', '紧急程度', '错误码', '创建时间'],
  ];

  for (const wo of workOrders) {
    for (const item of wo.items) {
      if (item.urgency <= UrgencyEnum.P2_HIGH) {
        highPriorityRows.push([
          item.id,
          getErrorTypeText(item.errorType),
          item.problemSummary,
          item.responsibleParty,
          getUrgencyText(item.urgency),
          item.errorDetails.errorCode,
          item.createdAt,
        ]);
      }
    }
  }
  sheets['高优先级工单'] = highPriorityRows;

  return sheets;
}

/** 异步保存 Excel 文件 */
export async function saveExcel(
  workOrders: WorkOrder[],
  filepath: string
): Promise<void> {
  const XLSX = await import('xlsx');
  const sheets = workOrdersToExcelSheets(workOrders);
  const workbook = XLSX.utils.book_new();

  for (const [sheetName, data] of Object.entries(sheets) as [string, unknown[][]][]) {
    const worksheet = XLSX.utils.aoa_to_sheet(data);
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  }

  XLSX.writeFile(workbook, filepath);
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