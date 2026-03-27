/**
 * Markdown报告生成器单元测试
 */

// Uses jest globals (describe, it, expect)
import { generateMarkdownReport, generateSimpleMarkdownReport } from '../src/generators/markdownGenerator.js';
import type { WorkOrder, WorkOrderItem, WorkOrderSummary } from '../src/types/workorder.js';
import { Urgency, WorkOrderStatus } from '../src/types/workorder.js';
import { ErrorType } from '../src/types/attribution.js';

function createMockWorkOrder(items: WorkOrderItem[]): WorkOrder {
  const summary: WorkOrderSummary = {
    totalCount: items.length,
    pendingCount: items.filter(i => i.status === WorkOrderStatus.PENDING).length,
    byErrorType: {},
    byResponsibleParty: {},
    byUrgency: {},
    highPriorityItems: items.filter(i => i.urgency <= Urgency.P2_HIGH).map(i => i.id),
  };

  items.forEach(item => {
    const typeName = item.errorType === ErrorType.DATA_ISSUE ? '数据问题'
      : item.errorType === ErrorType.CONFIG_ISSUE ? '配置问题'
      : item.errorType === ErrorType.NETWORK_ISSUE ? '网络问题'
      : '接口契约问题';
    summary.byErrorType[typeName] = (summary.byErrorType[typeName] || 0) + 1;
    summary.byResponsibleParty[item.responsibleParty] = (summary.byResponsibleParty[item.responsibleParty] || 0) + 1;
    const urgencyName = item.urgency === Urgency.P1_CRITICAL ? 'P1-紧急'
      : item.urgency === Urgency.P2_HIGH ? 'P2-高紧急'
      : item.urgency === Urgency.P3_MEDIUM ? 'P3-中等'
      : item.urgency === Urgency.P4_LOW ? 'P4-低紧急'
      : 'P5-计划性';
    summary.byUrgency[urgencyName] = (summary.byUrgency[urgencyName] || 0) + 1;
  });

  return {
    title: '测试工单',
    description: '测试工单描述',
    items,
    summary,
    generatedAt: new Date().toISOString(),
    generatorVersion: '1.0.0',
  };
}

function createMockItem(overrides: Partial<WorkOrderItem> = {}): WorkOrderItem {
  return {
    id: 'WO-TEST-001',
    messageControlId: 'MSG-001',
    errorType: ErrorType.DATA_ISSUE,
    problemSummary: '测试问题概述',
    possibleCauses: ['原因1', '原因2'],
    suggestedSteps: ['步骤1', '步骤2'],
    responsibleParty: '信息科',
    urgency: Urgency.P3_MEDIUM,
    status: WorkOrderStatus.PENDING,
    errorDetails: {
      errorCode: 'ERR-001',
      errorLocation: 'MSH-10',
      severity: 'E',
      textMessage: '测试错误消息',
    },
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('MarkdownGenerator', () => {
  describe('generateMarkdownReport', () => {
    it('应生成包含标题的Markdown报告', () => {
      const workOrder = createMockWorkOrder([createMockItem()]);
      const report = generateMarkdownReport([workOrder]);

      expect(report).toContain('# LIS中间件错误工单汇总报告');
      expect(report).toContain('生成时间');
      expect(report).toContain('工单数量');
    });

    it('应包含汇总统计表', () => {
      const workOrder = createMockWorkOrder([createMockItem()]);
      const report = generateMarkdownReport([workOrder]);

      expect(report).toContain('### 汇总统计');
      expect(report).toContain('| 总工单数 | 1 |');
      expect(report).toContain('### 按错误类型统计');
      expect(report).toContain('### 按责任方统计');
      expect(report).toContain('### 按紧急程度统计');
    });

    it('应包含工单详情', () => {
      const item = createMockItem();
      const workOrder = createMockWorkOrder([item]);
      const report = generateMarkdownReport([workOrder]);

      expect(report).toContain('### 工单详情');
      expect(report).toContain('<details');
      expect(report).toContain('</details>');
      expect(report).toContain('**问题概述**');
      expect(report).toContain('**可能原因**');
      expect(report).toContain('**建议排查步骤**');
    });

    it('应包含高优先级工单', () => {
      const highPriorityItem = createMockItem({
        urgency: Urgency.P1_CRITICAL,
        id: 'WO-P1-001',
      });
      const workOrder = createMockWorkOrder([highPriorityItem]);
      const report = generateMarkdownReport([workOrder]);

      expect(report).toContain('### 高优先级工单 (P1/P2)');
      expect(report).toContain('P1-紧急');
    });

    it('应处理多责任方工单', () => {
      const items = [
        createMockItem({ responsibleParty: '信息科', errorType: ErrorType.DATA_ISSUE }),
        createMockItem({ responsibleParty: '检验科', errorType: ErrorType.NETWORK_ISSUE }),
      ];
      const workOrder = createMockWorkOrder(items);
      const report = generateMarkdownReport([workOrder]);

      expect(report).toContain('信息科');
      expect(report).toContain('检验科');
    });

    it('应使用折叠详情格式', () => {
      const workOrder = createMockWorkOrder([createMockItem()]);
      const report = generateMarkdownReport([workOrder]);

      expect(report).toContain('<details');
      expect(report).toContain('<summary>');
      expect(report).toContain('</details>');
    });
  });

  describe('generateSimpleMarkdownReport', () => {
    it('应生成简化版报告', () => {
      const workOrder = createMockWorkOrder([createMockItem()]);
      const report = generateSimpleMarkdownReport(workOrder);

      expect(report).toContain('# 测试工单');
      expect(report).toContain('## 统计概览');
      expect(report).toContain('## 错误分布');
    });

    it('应包含表格形式的错误列表', () => {
      const workOrder = createMockWorkOrder([createMockItem()]);
      const report = generateSimpleMarkdownReport(workOrder);

      expect(report).toContain('| # | 错误类型 |');
      expect(report).toContain('| 1 | 数据问题 |');
    });
  });
});
