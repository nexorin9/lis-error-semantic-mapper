/**
 * Webhook 通知模块 - 支持钉钉、企业微信、飞书机器人
 */
import type { WorkOrder } from '../types/workorder.js';
import type { AttributionSummary } from '../types/attribution.js';
import { getMessage, getLocale, type Locale } from '../i18n/index.js';

export type WebhookType = 'dingtalk' | 'wecom' | 'feishu';

export interface WebhookConfig {
  url: string;
  type: WebhookType;
}

export interface WebhookResult {
  success: boolean;
  message: string;
  statusCode?: number;
}

export interface WebhookSummaryData {
  totalErrors: number;
  highPriorityCount: number;
  byErrorType: Record<string, number>;
  byResponsibleParty: Record<string, number>;
  reportUrl?: string;
}

/** 发送 Webhook 通知 */
export async function sendWebhookNotification(
  config: WebhookConfig,
  summary: WebhookSummaryData,
  workOrders: WorkOrder[]
): Promise<WebhookResult> {
  try {
    const payload = buildPayload(config.type, summary, workOrders);
    const response = await fetch(config.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      return { success: false, message: `HTTP ${response.status}: ${response.statusText}`, statusCode: response.status };
    }
    return { success: true, message: getMessage('webhook.sendSuccess'), statusCode: response.status };
  } catch (err) {
    return { success: false, message: err instanceof Error ? err.message : String(err) };
  }
}

function buildPayload(type: WebhookType, summary: WebhookSummaryData, workOrders: WorkOrder[]): Record<string, unknown> {
  const locale = getLocale();
  const allItems = workOrders.flatMap(wo => wo.items);
  const highPriorityItems = allItems.filter(item => item.urgency <= 2).slice(0, 3);
  switch (type) {
    case 'dingtalk': return buildDingTalkPayload(summary, highPriorityItems, locale);
    case 'wecom': return buildWeComPayload(summary, highPriorityItems, locale);
    case 'feishu': return buildFeishuPayload(summary, highPriorityItems, locale);
    default: return buildDingTalkPayload(summary, highPriorityItems, locale);
  }
}

function buildDingTalkPayload(
  summary: WebhookSummaryData,
  highPriorityItems: import('../types/workorder.js').WorkOrderItem[],
  locale: Locale
): Record<string, unknown> {
  const errorTypeStr = Object.entries(summary.byErrorType).map(([k, v]) => `${getErrorTypeLabel(k)}: ${v}`).join('\n');
  const partyStr = Object.entries(summary.byResponsibleParty).map(([k, v]) => `${k}: ${v}`).join('\n');
  const itemsMd = highPriorityItems.length > 0
    ? highPriorityItems.map(item =>
        `#### ${item.problemSummary}\n` +
        `- ${getMessage('workOrder.responsibleParty', locale)}: ${item.responsibleParty}\n` +
        `- ${getMessage('workOrder.urgency', locale)}: P${item.urgency}\n` +
        `- ${getMessage('workOrder.errorType', locale)}: ${getErrorTypeLabel(item.errorType)}`
      ).join('\n\n')
    : getMessage('webhook.noHighPriority', locale);
  return {
    msgtype: 'markdown',
    markdown: {
      title: `${getMessage('webhook.title', locale)} - LIS ${getMessage('webhook.errorReport', locale)}`,
      text: [
        `## ${getMessage('webhook.title', locale)}`,
        `> ${getMessage('webhook.subtitle', locale)}`,
        '',
        `### ${getMessage('webhook.summary', locale)}`,
        `- ${getMessage('webhook.totalErrors', locale)}: **${summary.totalErrors}**`,
        `- ${getMessage('webhook.highPriority', locale)}: **${summary.highPriorityCount}**`,
        '',
        `### ${getMessage('webhook.errorTypeDist', locale)}`,
        errorTypeStr || getMessage('webhook.noData', locale),
        '',
        `### ${getMessage('webhook.responsiblePartyDist', locale)}`,
        partyStr || getMessage('webhook.noData', locale),
        '',
        `### ${getMessage('webhook.highPriorityItems', locale)}`,
        itemsMd,
        '',
        summary.reportUrl ? `📊 [${getMessage('webhook.viewReport', locale)}](${summary.reportUrl})` : '',
      ].filter(Boolean).join('\n'),
    },
  };
}

function buildWeComPayload(
  summary: WebhookSummaryData,
  highPriorityItems: import('../types/workorder.js').WorkOrderItem[],
  locale: Locale
): Record<string, unknown> {
  const errorTypeStr = Object.entries(summary.byErrorType).map(([k, v]) => `${getErrorTypeLabel(k)}: ${v}`).join(' | ');
  const partyStr = Object.entries(summary.byResponsibleParty).map(([k, v]) => `${k}: ${v}`).join(' | ');
  const itemsText = highPriorityItems.length > 0
    ? highPriorityItems.map(item => `[P${item.urgency}] ${item.problemSummary} (${item.responsibleParty})`).join('\n')
    : getMessage('webhook.noHighPriority', locale);
  return {
    msgtype: 'text',
    text: {
      content: [
        `${getMessage('webhook.title', locale)} - LIS ${getMessage('webhook.errorReport', locale)}`,
        `=========================================`,
        `${getMessage('webhook.totalErrors', locale)}: ${summary.totalErrors}`,
        `${getMessage('webhook.highPriority', locale)}: ${summary.highPriorityCount}`,
        `${getMessage('webhook.errorTypeDist', locale)}: ${errorTypeStr || '-'}`,
        `${getMessage('webhook.responsiblePartyDist', locale)}: ${partyStr || '-'}`,
        `-----------------------------------------`,
        `${getMessage('webhook.highPriorityItems', locale)}:`,
        itemsText,
        summary.reportUrl ? `\n📊 ${getMessage('webhook.viewReport', locale)}: ${summary.reportUrl}` : '',
      ].filter(Boolean).join('\n'),
    },
  };
}

function buildFeishuPayload(
  summary: WebhookSummaryData,
  highPriorityItems: import('../types/workorder.js').WorkOrderItem[],
  locale: Locale
): Record<string, unknown> {
  const errorTypeStr = Object.entries(summary.byErrorType).map(([k, v]) => `・${getErrorTypeLabel(k)}: ${v}`).join('\n');
  const partyStr = Object.entries(summary.byResponsibleParty).map(([k, v]) => `・${k}: ${v}`).join('\n');
  const itemsElement = highPriorityItems.length > 0
    ? {
        tag: 'div',
        text: {
          tag: 'lark_md',
          content: highPriorityItems.map(item =>
            `**[P${item.urgency}]** ${item.problemSummary}\n` +
            `> ${getMessage('workOrder.responsibleParty', locale)}: ${item.responsibleParty} | ` +
            `${getMessage('workOrder.errorType', locale)}: ${getErrorTypeLabel(item.errorType)}`
          ).join('\n\n'),
        },
      }
    : { tag: 'div', text: { tag: 'lark_md', content: getMessage('webhook.noHighPriority', locale) } };
  return {
    msg_type: 'interactive',
    card: {
      header: {
        title: { tag: 'plain_text', content: `${getMessage('webhook.title', locale)} - LIS ${getMessage('webhook.errorReport', locale)}` },
        template: 'red',
      },
      elements: [
        { tag: 'div', text: { tag: 'lark_md', content: [`**${getMessage('webhook.summary', locale)}**`, `・${getMessage('webhook.totalErrors', locale)}: **${summary.totalErrors}**`, `・${getMessage('webhook.highPriority', locale)}: **${summary.highPriorityCount}**`].join('\n') } },
        { tag: 'hr' },
        { tag: 'div', text: { tag: 'lark_md', content: `**${getMessage('webhook.errorTypeDist', locale)}**\n${errorTypeStr || '-'}` } },
        { tag: 'hr' },
        { tag: 'div', text: { tag: 'lark_md', content: `**${getMessage('webhook.responsiblePartyDist', locale)}**\n${partyStr || '-'}` } },
        { tag: 'hr' },
        { tag: 'div', text: { tag: 'lark_md', content: `**${getMessage('webhook.highPriorityItems', locale)}**` } },
        itemsElement,
        ...(summary.reportUrl ? [{ tag: 'action', actions: [{ tag: 'link', text: { tag: 'plain_text', content: getMessage('webhook.viewReport', locale) }, href: summary.reportUrl }] }] : []),
      ],
    },
  };
}

function getErrorTypeLabel(errorType: string): string {
  const keyMap: Record<string, string> = { DATA_ISSUE: '数据问题', CONFIG_ISSUE: '配置问题', NETWORK_ISSUE: '网络问题', CONTRACT_ISSUE: '接口契约问题' };
  return keyMap[errorType] || errorType;
}

export function buildWebhookSummaryData(
  _workOrders: WorkOrder[],
  attributionSummary: AttributionSummary,
  reportUrl?: string
): WebhookSummaryData {
  return {
    totalErrors: attributionSummary.totalErrors,
    highPriorityCount: attributionSummary.highPriorityCount,
    byErrorType: Object.fromEntries(Object.entries(attributionSummary.byErrorType).map(([k, v]) => [k, v as number])),
    byResponsibleParty: attributionSummary.byResponsibility,
    reportUrl,
  };
}
