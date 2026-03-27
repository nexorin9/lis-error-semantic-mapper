/**
 * Markdown报告生成器
 * 生成Markdown格式的工单汇总报告，便于粘贴到内部系统
 */

import type { WorkOrder, WorkOrderItem, WorkOrderSummary } from '../types/workorder.js';
import { Urgency as UrgencyEnum } from '../types/workorder.js';
import { ErrorType } from '../types/attribution.js';

/** 错误类型中文映射 */
function getErrorTypeName(errorType: ErrorType): string {
  const map: Record<ErrorType, string> = {
    [ErrorType.DATA_ISSUE]: '数据问题',
    [ErrorType.CONFIG_ISSUE]: '配置问题',
    [ErrorType.NETWORK_ISSUE]: '网络问题',
    [ErrorType.CONTRACT_ISSUE]: '接口契约问题',
  };
  return map[errorType] || '未知问题';
}

/** 紧急程度中文映射 */
function getUrgencyName(urgency: UrgencyEnum): string {
  const map: Record<UrgencyEnum, string> = {
    [UrgencyEnum.P1_CRITICAL]: 'P1-紧急',
    [UrgencyEnum.P2_HIGH]: 'P2-高紧急',
    [UrgencyEnum.P3_MEDIUM]: 'P3-中等',
    [UrgencyEnum.P4_LOW]: 'P4-低紧急',
    [UrgencyEnum.P5_PLANNED]: 'P5-计划性',
  };
  return map[urgency] || '未知';
}

/** 格式化日期 */
function formatDate(dateStr: string): string {
  return dateStr.replace('T', ' ').split('.')[0];
}

/** 生成汇总统计表 */
function buildSummaryTable(summary: WorkOrderSummary): string {
  const lines: string[] = [
    '### 汇总统计',
    '',
    '| 指标 | 数值 |',
    '|------|------|',
    `| 总工单数 | ${summary.totalCount} |`,
    `| 待处理 | ${summary.pendingCount} |`,
    `| P1/P2高优先级 | ${summary.highPriorityItems.length} |`,
    '',
    '### 按错误类型统计',
    '',
    '| 错误类型 | 数量 |',
    '|----------|------|',
  ];

  for (const [type, count] of Object.entries(summary.byErrorType)) {
    lines.push(`| ${type} | ${count} |`);
  }

  lines.push('', '### 按责任方统计', '', '| 责任方 | 数量 |', '|----------|------|');

  for (const [party, count] of Object.entries(summary.byResponsibleParty)) {
    lines.push(`| ${party} | ${count} |`);
  }

  lines.push('', '### 按紧急程度统计', '', '| 紧急程度 | 数量 |', '|----------|------|');

  for (const [urgency, count] of Object.entries(summary.byUrgency)) {
    lines.push(`| ${urgency} | ${count} |`);
  }

  return lines.join('\n');
}

/** 生成单个工单项的折叠详情 */
function buildCollapsibleItem(item: WorkOrderItem, index: number): string {
  const lines: string[] = [];
  const id = `item-${index + 1}`;

  lines.push(`<details id="${id}">`);
  lines.push(`<summary><strong>${index + 1}. ${getErrorTypeName(item.errorType)}</strong> - ${item.responsibleParty} - ${getUrgencyName(item.urgency)}</summary>`);
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('**问题概述**: ' + item.problemSummary);
  lines.push('');
  lines.push('**错误详情**:');
  lines.push(`- 错误码: ${item.errorDetails.errorCode}`);
  lines.push(`- 错误位置: ${item.errorDetails.errorLocation}`);
  lines.push(`- 严重程度: ${item.errorDetails.severity}`);
  lines.push(`- 原始消息: ${item.errorDetails.textMessage || '无'}`);
  lines.push('');
  lines.push('**可能原因**:');
  item.possibleCauses.forEach((cause, i) => {
    lines.push(`${i + 1}. ${cause}`);
  });
  lines.push('');
  lines.push('**建议排查步骤**:');
  item.suggestedSteps.forEach((step) => {
    lines.push(`- ${step}`);
  });
  lines.push('');
  lines.push(`**责任人**: ${item.responsibleParty}`);
  lines.push(`**紧急程度**: ${getUrgencyName(item.urgency)}`);
  lines.push(`**状态**: ${item.status}`);
  lines.push(`**创建时间**: ${formatDate(item.createdAt)}`);

  if (item.semanticExplanation) {
    lines.push('');
    lines.push('**LLM语义分析**:');
    lines.push(item.semanticExplanation);
  }

  if (item.businessImpact) {
    lines.push('');
    lines.push(`**业务影响**: ${item.businessImpact}`);
  }

  lines.push('');
  lines.push('</details>');

  return lines.join('\n');
}

/** 生成高优先级工单列表 */
function buildHighPrioritySection(summary: WorkOrderSummary, items: WorkOrderItem[]): string {
  const lines: string[] = ['### 高优先级工单 (P1/P2)', ''];

  if (summary.highPriorityItems.length === 0) {
    lines.push('暂无高优先级工单。');
    return lines.join('\n');
  }

  lines.push('| # | 错误类型 | 责任方 | 问题概述 |');
  lines.push('|---|----------|--------|----------|');

  summary.highPriorityItems.forEach((id, idx) => {
    const item = items.find(i => i.id === id);
    if (item) {
      const shortSummary = item.problemSummary.length > 50
        ? item.problemSummary.substring(0, 50) + '...'
        : item.problemSummary;
      lines.push(`| ${idx + 1} | ${getErrorTypeName(item.errorType)} | ${item.responsibleParty} | ${shortSummary} |`);
    }
  });

  return lines.join('\n');
}

/**
 * 生成Markdown格式的工单汇总报告
 * @param workOrders 工单列表
 * @returns Markdown格式的报告字符串
 */
export function generateMarkdownReport(workOrders: WorkOrder[]): string {
  const lines: string[] = [];

  // 标题
  lines.push('# LIS中间件错误工单汇总报告');
  lines.push('');
  lines.push(`**生成时间**: ${formatDate(new Date().toISOString())}`);
  lines.push(`**工单数量**: ${workOrders.reduce((sum, wo) => sum + wo.items.length, 0)}`);
  lines.push('');

  // 遍历每个工单
  workOrders.forEach((workOrder, woIndex) => {
    if (workOrders.length > 1) {
      lines.push(`---`);
      lines.push('');
      lines.push(`## 工单 ${woIndex + 1}: ${workOrder.title}`);
      lines.push('');
    } else {
      lines.push(`## ${workOrder.title}`);
      lines.push('');
    }

    // 汇总统计
    lines.push(buildSummaryTable(workOrder.summary));
    lines.push('');

    // 高优先级工单
    lines.push(buildHighPrioritySection(workOrder.summary, workOrder.items));
    lines.push('');

    // 工单详情（折叠形式）
    lines.push('### 工单详情');
    lines.push('');
    workOrder.items.forEach((item, idx) => {
      lines.push(buildCollapsibleItem(item, idx));
      lines.push('');
    });
  });

  // 页脚
  lines.push('---');
  lines.push('');
  lines.push('*本报告由 LIS中间件错误语义归因器 自动生成*');

  return lines.join('\n');
}

/**
 * 生成简化的Markdown报告（单责任方汇总）
 * @param workOrder 单个工单
 * @returns 简化版Markdown报告
 */
export function generateSimpleMarkdownReport(workOrder: WorkOrder): string {
  const lines: string[] = [];

  lines.push('# ' + workOrder.title);
  lines.push('');
  lines.push(`生成时间: ${formatDate(workOrder.generatedAt)}`);
  lines.push('');

  // 统计信息行
  lines.push('## 统计概览');
  lines.push('');
  lines.push(`- 总工单数: ${workOrder.summary.totalCount}`);
  lines.push(`- 待处理: ${workOrder.summary.pendingCount}`);
  lines.push(`- 高优先级: ${workOrder.summary.highPriorityItems.length}`);
  lines.push('');

  // 按类型和责任方交叉表
  lines.push('## 错误分布');
  lines.push('');

  const items = workOrder.items;
  if (items.length > 0) {
    lines.push('| # | 错误类型 | 责任方 | 紧急度 | 问题概述 |');
    lines.push('|---|----------|--------|--------|----------|');

    items.forEach((item, idx) => {
      const shortSummary = item.problemSummary.length > 40
        ? item.problemSummary.substring(0, 40) + '...'
        : item.problemSummary;
      lines.push(`| ${idx + 1} | ${getErrorTypeName(item.errorType)} | ${item.responsibleParty} | ${getUrgencyName(item.urgency)} | ${shortSummary} |`);
    });
  }

  lines.push('');
  lines.push('*自动生成*');

  return lines.join('\n');
}

/**
 * 将Markdown报告保存到文件
 * @param markdown 报告内容
 * @param filepath 输出文件路径
 */
export async function saveMarkdownReport(markdown: string, filepath: string): Promise<void> {
  const fs = await import('fs/promises');
  await fs.writeFile(filepath, markdown, 'utf-8');
}
