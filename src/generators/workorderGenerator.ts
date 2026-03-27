/**
 * 工单描述生成器
 * 基于归因结果和LLM语义归因生成可直接粘贴进工单的自然语言描述
 */

import type { WorkOrder, WorkOrderItem, WorkOrderSummary, WorkOrderGenerationOptions, Urgency } from '../types/workorder.js';
import type { ErrorAttribution } from '../types/attribution.js';
import type { LLMSemanticResult } from '../types/llm.js';
import { ErrorType } from '../types/attribution.js';
import { Urgency as UrgencyEnum, WorkOrderStatus } from '../types/workorder.js';

/** 生成唯一ID */
function generateId(): string {
  return `WO-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
}

/** 格式化日期为ISO字符串 */
function formatDate(): string {
  return new Date().toISOString();
}

/** 根据错误类型获取紧急程度 */
function getUrgencyFromErrorType(errorType: ErrorType, urgency: number): Urgency {
  // 如果归因中已有紧急程度，使用归因的值
  if (urgency >= 1 && urgency <= 5) {
    return urgency as Urgency;
  }

  // 根据错误类型推断紧急程度
  switch (errorType) {
    case ErrorType.DATA_ISSUE:
      return UrgencyEnum.P3_MEDIUM;
    case ErrorType.CONFIG_ISSUE:
      return UrgencyEnum.P3_MEDIUM;
    case ErrorType.NETWORK_ISSUE:
      return UrgencyEnum.P2_HIGH;
    case ErrorType.CONTRACT_ISSUE:
      return UrgencyEnum.P2_HIGH;
    default:
      return UrgencyEnum.P4_LOW;
  }
}

/** 获取错误类型的中文描述 */
function getErrorTypeDescription(errorType: ErrorType): string {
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

/** 获取紧急程度的中文描述 */
function getUrgencyDescription(urgency: Urgency): string {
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

/** 构建问题概述 */
function buildProblemSummary(attribution: ErrorAttribution): string {
  const { ack, errorType, responsibility } = attribution;
  const errorCode = ack.errors[0]?.errorCode || 'Unknown';
  const textMessage = ack.msa?.textMessage || '';
  const sendingApp = ack.msh?.sendingApplication || '未知系统';

  let summary = `${sendingApp} 报告了${getErrorTypeDescription(errorType)}。`;

  if (textMessage) {
    // 截断过长的错误消息
    const truncatedMsg = textMessage.length > 100 ? textMessage.substring(0, 100) + '...' : textMessage;
    summary += `错误信息：「${truncatedMsg}」`;
  }

  summary += `错误码：${errorCode}。建议联系${responsibility.name || '相关责任方'}处理。`;

  return summary;
}

/** 构建可能原因列表 */
function buildPossibleCauses(attribution: ErrorAttribution, semantic?: LLMSemanticResult): string[] {
  const causes: string[] = [];

  // 基于归因理由添加原因
  if (attribution.reason) {
    causes.push(attribution.reason);
  }

  // 基于错误类型添加典型原因
  switch (attribution.errorType) {
    case ErrorType.DATA_ISSUE:
      causes.push('数据格式不符合接口规范要求');
      causes.push('数据值域超出允许范围');
      causes.push('必填字段缺失或为空');
      break;
    case ErrorType.CONFIG_ISSUE:
      causes.push('系统配置参数不一致');
      causes.push('映射表数据未同步');
      causes.push('版本升级后配置未更新');
      break;
    case ErrorType.NETWORK_ISSUE:
      causes.push('网络连接超时或中断');
      causes.push('防火墙或安全策略阻止');
      causes.push('DNS解析失败');
      break;
    case ErrorType.CONTRACT_ISSUE:
      causes.push('接口版本不兼容');
      causes.push('消息格式与契约定义不匹配');
      causes.push('字段名称或位置不一致');
      break;
  }

  // 如果有LLM语义归因结果，添加根因分析
  if (semantic?.rootCause) {
    causes.unshift(`[LLM分析] 根因：${semantic.rootCause}`);
  }

  // 去重
  return [...new Set(causes)];
}

/** 构建建议排查步骤 */
function buildSuggestedSteps(attribution: ErrorAttribution, semantic?: LLMSemanticResult): string[] {
  const steps: string[] = [];

  // 添加归因中的建议步骤
  if (attribution.suggestedSteps && attribution.suggestedSteps.length > 0) {
    steps.push(...attribution.suggestedSteps);
  }

  // 基于错误类型添加典型步骤
  const { errorType, responsibility } = attribution;

  switch (errorType) {
    case ErrorType.DATA_ISSUE:
      steps.push('1. 检查源系统数据生成逻辑');
      steps.push('2. 核对HL7消息字段与接口规范');
      steps.push('3. 验证数据值域和格式要求');
      steps.push('4. 联系数据提供方确认数据质量');
      break;
    case ErrorType.CONFIG_ISSUE:
      steps.push('1. 检查目标系统的配置参数');
      steps.push('2. 核对双方的配置是否一致');
      steps.push('3. 确认映射表数据是否正确');
      steps.push('4. 查看系统日志获取更多信息');
      break;
    case ErrorType.NETWORK_ISSUE:
      steps.push('1. 检查网络连通性（ping/telnet）');
      steps.push('2. 查看防火墙和安全策略配置');
      steps.push('3. 确认DNS解析是否正常');
      steps.push('4. 检查网络带宽和负载情况');
      break;
    case ErrorType.CONTRACT_ISSUE:
      steps.push('1. 核对双方接口版本号');
      steps.push('2. 对比HL7消息格式与契约文档');
      steps.push('3. 确认字段定义是否一致');
      steps.push('4. 如有必要，协调双方进行接口联调');
      break;
  }

  // 如果有LLM语义归因，添加详细步骤
  if (semantic?.detailedSteps && semantic.detailedSteps.length > 0) {
    steps.push('--- LLM建议的详细排查步骤 ---');
    semantic.detailedSteps.forEach((step) => {
      steps.push(`${steps.length + 1}. ${step}`);
    });
  }

  // 添加联系责任方的提示
  if (responsibility.name) {
    steps.push(`--- 建议联系 ---`);
    steps.push(`责任方：${responsibility.name} (${responsibility.type})`);
    steps.push(`建议优先级：P${responsibility.priority || 3}`);
  }

  return steps;
}

/** 生成单个工单条目 */
function generateWorkOrderItem(
  attribution: ErrorAttribution,
  semantic?: LLMSemanticResult
): WorkOrderItem {
  const ack = attribution.ack;
  const firstError = ack.errors[0] || {
    errorCode: 'Unknown',
    errorLocation: 'Unknown',
    severity: 'Unknown',
  };

  return {
    id: generateId(),
    messageControlId: ack.msa?.messageControlId || 'Unknown',
    errorType: attribution.errorType,
    problemSummary: buildProblemSummary(attribution),
    possibleCauses: buildPossibleCauses(attribution, semantic),
    suggestedSteps: buildSuggestedSteps(attribution, semantic),
    responsibleParty: attribution.responsibility.name || '未知',
    urgency: getUrgencyFromErrorType(attribution.errorType, attribution.urgency),
    status: WorkOrderStatus.PENDING,
    errorDetails: {
      errorCode: firstError.errorCode,
      errorLocation: firstError.errorLocation,
      severity: firstError.severity,
      textMessage: firstError.description || ack.msa?.textMessage || '',
    },
    semanticExplanation: semantic?.semanticExplanation,
    rootCause: semantic?.rootCause,
    businessImpact: semantic?.businessImpact,
    createdAt: formatDate(),
  };
}

/** 生成工单汇总统计 */
function generateWorkOrderSummary(items: WorkOrderItem[]): WorkOrderSummary {
  const summary: WorkOrderSummary = {
    totalCount: items.length,
    pendingCount: items.filter(item => item.status === WorkOrderStatus.PENDING).length,
    byErrorType: {},
    byResponsibleParty: {},
    byUrgency: {},
    highPriorityItems: [],
  };

  items.forEach(item => {
    // 按错误类型统计
    const errorTypeKey = getErrorTypeDescription(item.errorType);
    summary.byErrorType[errorTypeKey] = (summary.byErrorType[errorTypeKey] || 0) + 1;

    // 按责任方统计
    summary.byResponsibleParty[item.responsibleParty] =
      (summary.byResponsibleParty[item.responsibleParty] || 0) + 1;

    // 按紧急程度统计
    const urgencyKey = getUrgencyDescription(item.urgency);
    summary.byUrgency[urgencyKey] = (summary.byUrgency[urgencyKey] || 0) + 1;

    // 高优先级工单
    if (item.urgency <= UrgencyEnum.P2_HIGH) {
      summary.highPriorityItems.push(item.id);
    }
  });

  return summary;
}

/**
 * 基于归因结果生成单个工单的自然语言描述
 * @param attribution 错误归因结果
 * @param semantic LLM语义归因结果（可选）
 * @returns 生成的工单
 */
export function generateWorkOrderDescription(
  attribution: ErrorAttribution,
  semantic?: LLMSemanticResult
): WorkOrder {
  const item = generateWorkOrderItem(attribution, semantic);
  const summary = generateWorkOrderSummary([item]);

  const title = `${getErrorTypeDescription(attribution.errorType)} - ${item.responsibleParty} - ${formatDate().split('T')[0]}`;

  const description = `
## 工单详情

### 问题概述
${item.problemSummary}

### 错误详情
- 错误码：${item.errorDetails.errorCode}
- 错误位置：${item.errorDetails.errorLocation}
- 严重程度：${item.errorDetails.severity}
- 错误消息：${item.errorDetails.textMessage}

### 可能原因
${item.possibleCauses.map((cause, i) => `${i + 1}. ${cause}`).join('\n')}

### 建议排查步骤
${item.suggestedSteps.join('\n')}

### 责任方信息
- 责任人：${item.responsibleParty}
- 紧急程度：${getUrgencyDescription(item.urgency)}
- 当前状态：${item.status}

${semantic ? `
### LLM语义分析
${semantic.semanticExplanation}

### 业务影响
${semantic.businessImpact || '暂无'}

### 关联系统
${semantic.relatedSystems?.join(', ') || '暂无'}
` : ''}
`.trim();

  return {
    title,
    description,
    items: [item],
    summary,
    generatedAt: formatDate(),
    generatorVersion: '1.0.0',
  };
}

/**
 * 批量生成工单
 * @param attributions 错误归因结果列表
 * @param semantics LLM语义归因结果列表（可选）
 * @param options 生成选项
 * @returns 生成的工单列表
 */
export function generateAllWorkOrders(
  attributions: ErrorAttribution[],
  semantics?: LLMSemanticResult[],
  options?: WorkOrderGenerationOptions
): WorkOrder[] {
  const {
    includeSemanticDetails = true,
    minUrgency,
    responsiblePartyFilter,
    errorTypeFilter,
  } = options || {};

  // 创建语义结果映射
  const semanticMap = new Map<string, LLMSemanticResult>();
  if (semantics) {
    semantics.forEach(s => {
      const key = s.error.code + '-' + s.attribution.ack.msa?.messageControlId;
      semanticMap.set(key, s);
    });
  }

  // 过滤并生成工单
  const filteredAttributions = attributions.filter(attr => {
    // 按紧急程度过滤
    if (minUrgency && attr.urgency > minUrgency) {
      return false;
    }

    // 按责任方过滤
    if (responsiblePartyFilter && responsiblePartyFilter.length > 0) {
      if (!responsiblePartyFilter.includes(attr.responsibility.name || '未知')) {
        return false;
      }
    }

    // 按错误类型过滤
    if (errorTypeFilter && errorTypeFilter.length > 0) {
      if (!errorTypeFilter.includes(attr.errorType)) {
        return false;
      }
    }

    return true;
  });

  // 按责任方分组
  const groupedByParty = new Map<string, ErrorAttribution[]>();
  filteredAttributions.forEach(attr => {
    const party = attr.responsibility.name || '未知';
    if (!groupedByParty.has(party)) {
      groupedByParty.set(party, []);
    }
    groupedByParty.get(party)!.push(attr);
  });

  // 为每个责任方生成一个工单
  const workOrders: WorkOrder[] = [];
  const allItems: WorkOrderItem[] = [];

  groupedByParty.forEach((attrs, party) => {
    const items: WorkOrderItem[] = attrs.map(attr => {
      const key = attr.ack.errors[0]?.errorCode + '-' + attr.ack.msa?.messageControlId;
      const semantic = includeSemanticDetails ? semanticMap.get(key) : undefined;
      return generateWorkOrderItem(attr, semantic);
    });

    allItems.push(...items);

    const summary = generateWorkOrderSummary(items);

    const title = `${party} - 错误处理工单 - ${formatDate().split('T')[0]}`;

    const description = `
## ${party} 错误处理工单

### 工单概要
- 工单数量：${items.length}
- 生成时间：${formatDate()}
- 责任方：${party}

### 错误统计
${Object.entries(summary.byErrorType).map(([type, count]) => `- ${type}：${count}条`).join('\n')}

### 高优先级工单
${summary.highPriorityItems.length > 0
  ? summary.highPriorityItems.map(id => {
      const item = items.find(i => i.id === id);
      return `- [${getUrgencyDescription(item?.urgency || UrgencyEnum.P4_LOW)}] ${item?.problemSummary || id}`;
    }).join('\n')
  : '无高优先级工单'}

### 工单详情
${items.map((item, index) => `
#### ${index + 1}. ${getErrorTypeDescription(item.errorType)}
- 错误码：${item.errorDetails.errorCode}
- 问题概述：${item.problemSummary}
- 可能原因：${item.possibleCauses.slice(0, 2).join('；')}
- 建议步骤：${item.suggestedSteps[0] || '暂无'}
`).join('\n')}
`.trim();

    workOrders.push({
      title,
      description,
      items,
      summary,
      generatedAt: formatDate(),
      generatorVersion: '1.0.0',
    });
  });

  // 如果只有一个责任方，返回简化版本
  if (groupedByParty.size === 1) {
    return [{
      title: `LIS中间件错误处理工单 - ${formatDate().split('T')[0]}`,
      description: workOrders[0].description,
      items: allItems,
      summary: generateWorkOrderSummary(allItems),
      generatedAt: formatDate(),
      generatorVersion: '1.0.0',
    }];
  }

  return workOrders;
}

/** 将工单导出为JSON字符串 */
export function workOrderToJson(workOrder: WorkOrder): string {
  return JSON.stringify(workOrder, null, 2);
}

/** 从JSON字符串解析工单 */
export function workOrderFromJson(json: string): WorkOrder {
  return JSON.parse(json);
}
