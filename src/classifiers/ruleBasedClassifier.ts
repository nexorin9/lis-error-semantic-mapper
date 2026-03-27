/**
 * 纯规则归因分类器
 * 当 LLM 服务不可用时，使用规则引擎生成工单描述
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import type { HL7Error } from '../types/hl7.js';
import type { WorkOrder, WorkOrderItem } from '../types/workorder.js';
import type { ErrorAttribution } from '../types/attribution.js';
import { ErrorType } from '../types/attribution.js';
import { Urgency as UrgencyEnum, WorkOrderStatus } from '../types/workorder.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 错误码映射表缓存
let errorCodeMap: Record<string, any> | null = null;

/**
 * 加载错误码映射表
 */
function loadErrorCodeMap(): Record<string, any> {
  if (errorCodeMap) return errorCodeMap;

  const mapPath = path.join(__dirname, '..', '..', 'data', 'error-code-map.json');
  try {
    const content = fs.readFileSync(mapPath, 'utf-8');
    errorCodeMap = JSON.parse(content);
    return errorCodeMap!;
  } catch {
    // 返回默认映射表
    return getDefaultErrorCodeMap();
  }
}

/**
 * 获取默认错误码映射表
 */
function getDefaultErrorCodeMap(): Record<string, any> {
  return {
    errorTypes: {
      DATA_ISSUE: { errorCodes: { '1': { description: '数据错误' } } },
      CONFIG_ISSUE: { errorCodes: { '2': { description: '配置错误' } } },
      NETWORK_ISSUE: { errorCodes: { '3': { description: '网络错误' } } },
      CONTRACT_ISSUE: { errorCodes: { '4': { description: '契约错误' } } },
    },
  };
}

/**
 * 生成唯一ID
 */
function generateId(): string {
  return `WO-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
}

/**
 * 格式化日期
 */
function formatDate(): string {
  return new Date().toISOString();
}

/**
 * 根据错误码获取错误类型
 */
export function getErrorType(errorCode: string): ErrorType {
  const codePrefix = errorCode.charAt(0);

  switch (codePrefix) {
    case '1': return ErrorType.DATA_ISSUE;
    case '2': return ErrorType.CONFIG_ISSUE;
    case '3': return ErrorType.NETWORK_ISSUE;
    case '4': return ErrorType.CONTRACT_ISSUE;
    default:
      // 尝试从映射表获取
      const map = loadErrorCodeMap();
      for (const [type, typeInfo] of Object.entries(map.errorTypes)) {
        const typeInfoAny = typeInfo as any;
        if (typeInfoAny.errorCodes && typeInfoAny.errorCodes[errorCode]) {
          return type as ErrorType;
        }
      }
      return ErrorType.DATA_ISSUE;
  }
}

/**
 * 根据错误描述关键词增强分类
 */
function enhanceTypeByKeywords(description: string, baseType: ErrorType): ErrorType {
  const map = loadErrorCodeMap();
  const desc = description.toLowerCase();

  for (const [type, keywords] of Object.entries(map.keywordMappings || {})) {
    const keywordList = keywords as string[];
    const matchedCount = keywordList.filter(k => desc.includes(k.toLowerCase())).length;
    if (matchedCount >= 2) {
      return type as ErrorType;
    }
  }

  return baseType;
}

/**
 * 获取错误码对应的详细信息
 */
function getErrorCodeInfo(errorCode: string): { description: string; suggestedSteps: string[] } {
  const map = loadErrorCodeMap();

  for (const typeInfo of Object.values(map.errorTypes)) {
    const typeInfoAny = typeInfo as any;
    if (typeInfoAny.errorCodes && typeInfoAny.errorCodes[errorCode]) {
      return typeInfoAny.errorCodes[errorCode];
    }
  }

  // 默认值
  return {
    description: '未知错误',
    suggestedSteps: ['查看系统日志获取更多详情', '联系技术支持人员'],
  };
}

/**
 * 根据错误位置判断责任方
 */
function determineParty(errorLocation: string, errorType: ErrorType): { name: string; type: string; priority: number } {
  const map = loadErrorCodeMap();
  const location = errorLocation.toUpperCase();

  // 检查位置关键词
  for (const [party, keywords] of Object.entries(map.locationMappings || {})) {
    const keywordList = keywords as string[];
    if (keywordList.some(k => location.includes(k.toUpperCase()))) {
      return { name: party, type: party, priority: 2 };
    }
  }

  // 根据错误类型获取默认责任方
  const typeInfo = map.errorTypes[errorType] as any;
  if (typeInfo && typeInfo.defaultParty) {
    return typeInfo.defaultParty;
  }

  return { name: '未知责任方', type: '未知', priority: 3 };
}

/**
 * 获取错误类型描述
 */
function getErrorTypeDescription(errorType: ErrorType): string {
  const descriptions: Record<ErrorType, string> = {
    [ErrorType.DATA_ISSUE]: '数据问题',
    [ErrorType.CONFIG_ISSUE]: '配置问题',
    [ErrorType.NETWORK_ISSUE]: '网络问题',
    [ErrorType.CONTRACT_ISSUE]: '接口契约问题',
  };
  return descriptions[errorType] || '未知问题';
}

/**
 * 根据严重程度和错误类型判断紧急程度
 */
function determineUrgency(severity: string, errorType: ErrorType): UrgencyEnum {
  if (severity === 'E') {
    return errorType === ErrorType.NETWORK_ISSUE
      ? UrgencyEnum.P1_CRITICAL
      : UrgencyEnum.P2_HIGH;
  }
  if (severity === 'W') {
    return UrgencyEnum.P3_MEDIUM;
  }
  return UrgencyEnum.P4_LOW;
}

/**
 * 构建问题概述
 */
function buildProblemSummary(err: HL7Error, party: { name: string }): string {
  const { code, description, location } = err;
  let summary = `系统报告了${getErrorTypeDescription(getErrorType(code))}。`;

  if (description) {
    const truncatedMsg = description.length > 80 ? description.substring(0, 80) + '...' : description;
    summary += `错误信息：「${truncatedMsg}」`;
  }

  summary += `错误码：${code}。`;
  if (location) {
    summary += `位置：${location}。`;
  }
  summary += `建议联系${party.name}处理。`;

  return summary;
}

/**
 * 生成可能原因列表
 */
function generatePossibleCauses(err: HL7Error, errorType: ErrorType): string[] {
  const causes: string[] = [];
  const { code, description } = err;

  // 从错误码映射表获取
  const errorInfo = getErrorCodeInfo(code);
  if (errorInfo.description) {
    causes.push(errorInfo.description);
  }

  // 基于错误类型的典型原因
  switch (errorType) {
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

  // 从描述中提取原因（如果包含关键词）
  if (description) {
    const desc = description.toLowerCase();
    if (desc.includes('超时')) causes.push('请求处理超时');
    if (desc.includes('拒绝')) causes.push('连接被拒绝');
    if (desc.includes('格式')) causes.push('消息格式不符合规范');
    if (desc.includes('缺失') || desc.includes('为空')) causes.push('必需数据缺失');
  }

  return [...new Set(causes)];
}

/**
 * 生成建议排查步骤
 */
function generateSuggestedSteps(err: HL7Error, errorType: ErrorType, party: { name: string }): string[] {
  const { code } = err;
  const steps: string[] = [];

  // 从错误码映射表获取特定步骤
  const errorInfo = getErrorCodeInfo(code);
  if (errorInfo.suggestedSteps && errorInfo.suggestedSteps.length > 0) {
    steps.push(...errorInfo.suggestedSteps);
  }

  // 添加通用步骤
  switch (errorType) {
    case ErrorType.DATA_ISSUE:
      steps.push('联系数据提供方确认数据质量');
      steps.push('检查源系统数据生成逻辑');
      break;
    case ErrorType.CONFIG_ISSUE:
      steps.push('检查目标系统的配置参数');
      steps.push('核对双方的配置是否一致');
      break;
    case ErrorType.NETWORK_ISSUE:
      steps.push('检查网络连通性（ping/telnet）');
      steps.push('查看防火墙和安全策略配置');
      break;
    case ErrorType.CONTRACT_ISSUE:
      steps.push('核对双方接口版本号');
      steps.push('对比HL7消息格式与契约文档');
      break;
  }

  // 添加责任方联系提示
  steps.push(`--- 建议联系 ---`);
  steps.push(`责任方：${party.name}`);

  return steps;
}

/**
 * 基于错误信息生成工单条目
 */
export function generateRuleBasedWorkOrderItem(err: HL7Error): WorkOrderItem {
  const errorType = getErrorType(err.code);
  const enhancedType = err.description
    ? enhanceTypeByKeywords(err.description, errorType)
    : errorType;

  const party = determineParty(err.location || '', enhancedType);

  return {
    id: generateId(),
    messageControlId: err.code,
    errorType: enhancedType,
    problemSummary: buildProblemSummary(err, party),
    possibleCauses: generatePossibleCauses(err, enhancedType),
    suggestedSteps: generateSuggestedSteps(err, enhancedType, party),
    responsibleParty: party.name,
    urgency: determineUrgency(err.severity, enhancedType),
    status: WorkOrderStatus.PENDING,
    errorDetails: {
      errorCode: err.code,
      errorLocation: err.location || '未知',
      severity: err.severity,
      textMessage: err.description || '',
    },
    createdAt: formatDate(),
  };
}

/**
 * 基于归因结果生成工单（兼容 ErrorAttribution）
 */
export function generateRuleBasedWorkOrder(attribution: ErrorAttribution): WorkOrder {
  const err: HL7Error = {
    code: attribution.ack.errors[0]?.errorCode || 'Unknown',
    description: attribution.ack.msa?.textMessage || '',
    location: attribution.ack.errors[0]?.errorLocation || '',
    severity: (attribution.ack.errors[0]?.severity || 'E') as 'E' | 'W' | 'I',
  };

  const item = generateRuleBasedWorkOrderItem(err);

  return {
    title: `${getErrorTypeDescription(item.errorType)} - ${item.responsibleParty} - ${formatDate().split('T')[0]}`,
    description: `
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
- 紧急程度：P${item.urgency}
- 当前状态：${item.status}

---
*此工单由纯规则引擎生成（无LLM增强）*
`.trim(),
    items: [item],
    summary: {
      totalCount: 1,
      pendingCount: 1,
      byErrorType: { [getErrorTypeDescription(item.errorType)]: 1 },
      byResponsibleParty: { [item.responsibleParty]: 1 },
      byUrgency: { [`P${item.urgency}`]: 1 },
      highPriorityItems: item.urgency <= UrgencyEnum.P2_HIGH ? [item.id] : [],
    },
    generatedAt: formatDate(),
    generatorVersion: '1.0.0-rule-based',
  };
}

/**
 * 批量生成规则工单
 */
export function generateRuleBasedWorkOrders(attributions: ErrorAttribution[]): WorkOrder[] {
  return attributions.map(attr => generateRuleBasedWorkOrder(attr));
}

/**
 * 检查是否为纯规则模式
 */
export function isRuleBasedMode(): boolean {
  // 检查是否配置了 LLM API key
  const apiKey = process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY;
  return !apiKey;
}