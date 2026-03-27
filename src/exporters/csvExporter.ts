/**
 * CSV 导出器
 * 将工单数据导出为 CSV 格式
 */

import type { WorkOrder } from '../types/workorder.js';
import { ErrorType } from '../types/attribution.js';
import { Urgency as UrgencyEnum, WorkOrderStatus } from '../types/workorder.js';

/** 将工单数据转换为 CSV 格式 */
export function workOrdersToCSV(workOrders: WorkOrder[]): string {
  const headers = [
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

  const rows: string[][] = [];

  for (const workOrder of workOrders) {
    for (const item of workOrder.items) {
      rows.push([
        escapeCSV(workOrder.title),
        escapeCSV(item.id),
        escapeCSV(item.messageControlId),
        escapeCSV(getErrorTypeText(item.errorType)),
        escapeCSV(item.problemSummary),
        escapeCSV(item.possibleCauses.join('; ')),
        escapeCSV(item.suggestedSteps.join('; ')),
        escapeCSV(item.responsibleParty),
        escapeCSV(getUrgencyText(item.urgency)),
        escapeCSV(getStatusText(item.status)),
        escapeCSV(item.errorDetails.errorCode),
        escapeCSV(item.errorDetails.errorLocation),
        escapeCSV(item.errorDetails.severity),
        escapeCSV(item.errorDetails.textMessage),
        escapeCSV(item.semanticExplanation || ''),
        escapeCSV(item.rootCause || ''),
        escapeCSV(item.businessImpact || ''),
        escapeCSV(item.createdAt),
      ]);
    }
  }

  const csvContent = [
    headers.join(','),
    ...rows.map(row => row.join(',')),
  ].join('\n');

  return '\ufeff' + csvContent; // BOM for Excel UTF-8
}

/** 导出汇总统计到 CSV */
export function summaryToCSV(workOrders: WorkOrder[]): string {
  const headers = ['统计项', '数值'];
  const rows: string[][] = [];

  // 计算汇总
  const totalItems = workOrders.reduce((sum, wo) => sum + wo.items.length, 0);
  const pendingItems = workOrders.reduce(
    (sum, wo) => sum + wo.items.filter(item => item.status === WorkOrderStatus.PENDING).length,
    0
  );

  // 按错误类型统计
  const byErrorType: Record<string, number> = {};
  // 按责任方统计
  const byResponsibleParty: Record<string, number> = {};
  // 按紧急程度统计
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

  rows.push(['总工单数', totalItems.toString()]);
  rows.push(['待处理', pendingItems.toString()]);
  rows.push(['已解决', (totalItems - pendingItems).toString()]);
  rows.push(['', '']);
  rows.push(['按错误类型统计', '']);
  for (const [type, count] of Object.entries(byErrorType)) {
    rows.push([`  ${type}`, count.toString()]);
  }
  rows.push(['', '']);
  rows.push(['按责任方统计', '']);
  for (const [party, count] of Object.entries(byResponsibleParty)) {
    rows.push([`  ${party}`, count.toString()]);
  }
  rows.push(['', '']);
  rows.push(['按紧急程度统计', '']);
  for (const [urgency, count] of Object.entries(byUrgency)) {
    rows.push([`  ${urgency}`, count.toString()]);
  }

  const csvContent = [
    headers.join(','),
    ...rows.map(row => row.join(',')),
  ].join('\n');

  return '\ufeff' + csvContent;
}

/** 保存 CSV 到文件 */
export function saveCSV(content: string, filepath: string): void {
  // Dynamic import to avoid circular dependency issues
  import('fs').then(fs => {
    fs.writeFileSync(filepath, content, 'utf-8');
  });
}

/** 转义 CSV 特殊字符 */
function escapeCSV(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n') || value.includes('\r')) {
    return '"' + value.replace(/"/g, '""') + '"';
  }
  return value;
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