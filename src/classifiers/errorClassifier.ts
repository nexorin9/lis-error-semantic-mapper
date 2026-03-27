/**
 * 错误分类与责任归因引擎
 * 将 HL7 错误归因到具体责任方（数据问题/配置问题/网络问题/接口契约问题）
 */

import type { HL7Ack, ERR } from '../types/hl7.js';
import {
  ErrorType,
  ResponsibilityParty,
  BusinessContext,
  ErrorAttribution,
} from '../types/attribution.js';

// Re-export ErrorType for convenience
export { ErrorType } from '../types/attribution.js';

/**
 * HL7 错误码到错误类型的映射表
 * 基于常见 HL7 错误码进行规则匹配
 */
const ERROR_CODE_MAP: Record<string, ErrorType> = {
  // 数据问题错误码
  '100': ErrorType.DATA_ISSUE, // 数据错误
  '101': ErrorType.DATA_ISSUE, // 必需字段缺失
  '102': ErrorType.DATA_ISSUE, // 数据类型错误
  '103': ErrorType.DATA_ISSUE, // 数据值域错误
  '104': ErrorType.DATA_ISSUE, // 重复数据
  '105': ErrorType.DATA_ISSUE, // 数据格式错误
  // 配置问题错误码
  '200': ErrorType.CONFIG_ISSUE, // 配置错误
  '201': ErrorType.CONFIG_ISSUE, // 映射表缺失
  '202': ErrorType.CONFIG_ISSUE, // 参数错误
  '203': ErrorType.CONFIG_ISSUE, // 初始化失败
  // 网络问题错误码
  '300': ErrorType.NETWORK_ISSUE, // 网络错误
  '301': ErrorType.NETWORK_ISSUE, // 连接超时
  '302': ErrorType.NETWORK_ISSUE, // 连接拒绝
  '303': ErrorType.NETWORK_ISSUE, // DNS解析失败
  '304': ErrorType.NETWORK_ISSUE, // 传输失败
  // 接口契约问题错误码
  '207': ErrorType.CONTRACT_ISSUE, // 版本不匹配
  '400': ErrorType.CONTRACT_ISSUE, // 消息格式错误
  '401': ErrorType.CONTRACT_ISSUE, // 段错误
  '402': ErrorType.CONTRACT_ISSUE, // 字段错误
  '403': ErrorType.CONTRACT_ISSUE, // 组件错误
};

/**
 * 错误描述关键词映射（用于增强分类）
 */
const ERROR_KEYWORDS: Record<ErrorType, string[]> = {
  [ErrorType.DATA_ISSUE]: [
    '数据', '缺失', '为空', '格式', '无效', '超出范围', '类型不匹配',
    '必填', '重复', '矛盾', '长度', '精度', '日期', '时间'
  ],
  [ErrorType.CONFIG_ISSUE]: [
    '配置', '映射', '参数', '初始化', '加载', '未找到', '不存在',
    '未定义', '未配置', '设置', '对照', '字典'
  ],
  [ErrorType.NETWORK_ISSUE]: [
    '网络', '超时', '连接', '传输', 'DNS', '路由', '防火墙',
    '中断', '拒绝', '不可达', 'socket', 'TCP', 'HTTP'
  ],
  [ErrorType.CONTRACT_ISSUE]: [
    '版本', '协议', '段', '字段', '组件', '分隔符', '编码',
    '消息类型', 'MSH', 'MSA', 'ERR', '不匹配', '无效'
  ],
};

/**
 * 错误位置关键词映射（用于判断责任方）
 */
const LOCATION_KEYWORDS: Record<string, string[]> = {
  'LIS': ['LIS', '检验', '实验室', '检验科'],
  'HIS': ['HIS', '医院', '门诊', '住院', '医生', '护士'],
  'EMR': ['EMR', '病历', '电子病历'],
  '中间件': ['中间件', 'Middleware', '接口', '转换', '适配'],
  '网络': ['网络', 'Network', 'Socket', 'TCP', 'HTTP'],
};

/**
 * 根据错误码分类错误类型
 * @param errorCode 错误码
 * @returns 错误类型
 */
export function classifyErrorType(errorCode: string): ErrorType {
  // 精确匹配
  if (ERROR_CODE_MAP[errorCode]) {
    return ERROR_CODE_MAP[errorCode];
  }

  // 前缀匹配（如 100-199 系列）
  const prefix = errorCode.charAt(0);
  if (prefix === '1') return ErrorType.DATA_ISSUE;
  if (prefix === '2') return ErrorType.CONFIG_ISSUE;
  if (prefix === '3') return ErrorType.NETWORK_ISSUE;
  if (prefix === '4') return ErrorType.CONTRACT_ISSUE;

  // 未知错误默认归为契约问题
  return ErrorType.CONTRACT_ISSUE;
}

/**
 * 根据错误描述关键词增强分类
 * @param description 错误描述
 * @param baseType 基于错误码的初步分类
 * @returns 更准确的错误类型
 */
function enhanceTypeByKeywords(description: string, baseType: ErrorType): ErrorType {
  const desc = description.toLowerCase();

  for (const [type, keywords] of Object.entries(ERROR_KEYWORDS)) {
    const matchedCount = keywords.filter(k => desc.includes(k.toLowerCase())).length;
    if (matchedCount >= 2) {
      return type as ErrorType;
    }
  }

  return baseType;
}

/**
 * 根据错误信息判断责任方
 * @param error ERR 错误段
 * @param context 业务上下文
 * @param errorType 错误类型
 * @returns 责任方
 */
function determineResponsibility(
  error: ERR,
  context: BusinessContext,
  errorType: ErrorType
): ResponsibilityParty {
  const { errorLocation, severity } = error;

  // 基于错误类型的默认责任方
  const defaultParties: Record<ErrorType, ResponsibilityParty> = {
    [ErrorType.DATA_ISSUE]: {
      name: '数据提供方',
      type: 'HIS',
      confidence: 0.7,
      priority: 2,
    },
    [ErrorType.CONFIG_ISSUE]: {
      name: '系统配置方',
      type: '中间件',
      confidence: 0.75,
      priority: 2,
    },
    [ErrorType.NETWORK_ISSUE]: {
      name: '网络服务方',
      type: '网络',
      confidence: 0.8,
      priority: 1,
    },
    [ErrorType.CONTRACT_ISSUE]: {
      name: '接口契约方',
      type: '中间件',
      confidence: 0.7,
      priority: 2,
    },
  };

  // 根据错误位置和上下文调整责任方
  let party = { ...defaultParties[errorType] };
  let locationMatched = false;

  // 检查错误位置关键词
  if (errorLocation) {
    const location = errorLocation.toUpperCase();
    for (const [type, keywords] of Object.entries(LOCATION_KEYWORDS)) {
      if (keywords.some(k => location.includes(k.toUpperCase()))) {
        party = {
          ...party,
          name: type,
          type: type as ResponsibilityParty['type'],
          confidence: Math.min(party.confidence + 0.15, 0.95),
        };
        locationMatched = true;
        break;
      }
    }
  }

  // 根据严重程度调整优先级
  if (severity === 'E') {
    party.priority = Math.max(1, party.priority - 1);
  }

  // 根据上下文信息调整（仅当错误位置未明确匹配时）
  if (!locationMatched && context.sendingApplication) {
    const app = context.sendingApplication.toUpperCase();
    if (app.includes('LIS')) {
      party = { ...party, name: 'LIS', type: 'LIS', confidence: 0.85 };
    } else if (app.includes('HIS') || app.includes('CIS')) {
      party = { ...party, name: 'HIS', type: 'HIS', confidence: 0.85 };
    }
  }

  return party;
}

/**
 * 生成归因理由
 * @param party 责任方
 * @param error 错误信息
 * @param errorType 错误类型
 * @returns 归因理由描述
 */
function generateAttributionReason(
  party: ResponsibilityParty,
  error: ERR,
  errorType: ErrorType
): string {
  const { errorCode, errorLocation } = error;

  const typeDescriptions: Record<ErrorType, string> = {
    [ErrorType.DATA_ISSUE]: '数据问题通常由数据提供方（HIS/EMR）导致，表现为数据格式不符合规范、必填字段缺失或数据值超出允许范围',
    [ErrorType.CONFIG_ISSUE]: '配置问题通常由系统配置方（中间件/目标系统）导致，表现为映射表缺失、参数配置错误或初始化失败',
    [ErrorType.NETWORK_ISSUE]: '网络问题可能由网络服务方或中间件导致，表现为连接超时、传输中断或协议协商失败',
    [ErrorType.CONTRACT_ISSUE]: '接口契约问题通常由接口双方（中间件/发送方/接收方）导致，表现为协议版本不匹配、消息格式错误或字段定义不一致',
  };

  const baseReason = typeDescriptions[errorType];
  const locationInfo = errorLocation ? `错误位置: ${errorLocation}` : '';
  const codeInfo = `错误码: ${errorCode}`;

  return `${baseReason}。${codeInfo}${locationInfo ? '，' + locationInfo : ''}。建议联系${party.name}排查。`;
}

/**
 * 生成建议的排查步骤
 * @param errorType 错误类型
 * @param party 责任方
 * @returns 排查步骤列表
 */
function generateSuggestedSteps(
  errorType: ErrorType,
  party: ResponsibilityParty
): string[] {
  const steps: Record<ErrorType, string[]> = {
    [ErrorType.DATA_ISSUE]: [
      '1. 检查数据来源系统的数据质量',
      '2. 核对数据格式是否符合 HL7 规范',
      '3. 确认必填字段是否完整',
      '4. 检查数据值是否在允许范围内',
      `5. 联系 ${party.name} 确认数据来源`,
    ],
    [ErrorType.CONFIG_ISSUE]: [
      '1. 检查目标系统的配置参数',
      '2. 核对映射表是否正确配置',
      '3. 确认接口版本是否匹配',
      '4. 检查初始化配置是否完整',
      `5. 联系 ${party.name} 确认配置`,
    ],
    [ErrorType.NETWORK_ISSUE]: [
      '1. 检查网络连接状态',
      '2. 确认防火墙规则是否正确',
      '3. 测试目标地址是否可达',
      '4. 检查连接超时设置',
      '5. 查看网络监控日志',
    ],
    [ErrorType.CONTRACT_ISSUE]: [
      '1. 核对 HL7 协议版本是否一致',
      '2. 检查消息格式是否符合规范',
      '3. 确认字段定义是否匹配',
      '4. 验证段分隔符和编码字符',
      `5. 联系 ${party.name} 确认接口契约`,
    ],
  };

  return steps[errorType];
}

/**
 * 判断紧急程度
 * @param severity 错误严重程度
 * @param errorType 错误类型
 * @returns 紧急程度 1-5
 */
function determineUrgency(severity: string, errorType: ErrorType): number {
  // 基于严重程度
  if (severity === 'E') {
    return errorType === ErrorType.NETWORK_ISSUE ? 1 : 2;
  }
  if (severity === 'W') {
    return 3;
  }
  return 4;
}

/**
 * 对单个 HL7Ack 进行错误分类和归因
 * @param ack HL7 ACK 消息
 * @returns 归因结果列表（每个错误对应一个归因）
 */
function attributeSingleAck(ack: HL7Ack): ErrorAttribution[] {
  const { msa, errors } = ack;

  // 如果没有错误段但确认码不是 AA，也视为错误
  if (errors.length === 0 && msa.ackCode !== 'AA') {
    const pseudoError: ERR = {
      errorCode: '999',
      description: msa.textMessage || 'Unknown error',
      errorLocation: 'MSA',
      severity: msa.ackCode === 'AE' ? 'E' : 'W',
    };
    return [buildAttribution(ack, pseudoError, msa.textMessage)];
  }

  // 对每个错误段进行归因
  return errors.map(err => buildAttribution(ack, err, msa.textMessage));
}

/**
 * 构建单个错误的归因结果
 */
function buildAttribution(ack: HL7Ack, err: ERR, textMessage: string): ErrorAttribution {
  const context: BusinessContext = {
    sendingApplication: ack.msh.sendingApplication,
    sendingFacility: ack.msh.sendingFacility,
    messageType: ack.msh.messageType,
    timestamp: ack.raw.split('\n')[0]?.substring(0, 50),
  };

  // 分类错误类型
  let errorType = classifyErrorType(err.errorCode);

  // 根据错误描述增强分类
  if (textMessage) {
    errorType = enhanceTypeByKeywords(textMessage, errorType);
  }

  // 判断责任方
  const party = determineResponsibility(err, context, errorType);

  // 生成归因理由
  const reason = generateAttributionReason(party, err, errorType);

  // 生成排查步骤
  const suggestedSteps = generateSuggestedSteps(errorType, party);

  // 判断紧急程度
  const urgency = determineUrgency(err.severity, errorType);

  return {
    ack,
    errorType,
    responsibility: party,
    reason,
    relatedErrors: [{
      code: err.errorCode,
      description: textMessage,
      location: err.errorLocation,
      severity: err.severity as 'E' | 'W' | 'I',
    }],
    suggestedSteps,
    urgency,
  };
}

/**
 * 对批量 HL7Ack 进行分类和归因
 * @param acks HL7 ACK 消息数组
 * @returns 归因结果数组
 */
export function classifyAndAttribute(acks: HL7Ack[]): ErrorAttribution[] {
  const results: ErrorAttribution[] = [];

  for (const ack of acks) {
    const attributed = attributeSingleAck(ack);
    results.push(...attributed);
  }

  // 按紧急程度排序
  results.sort((a, b) => a.urgency - b.urgency);

  return results;
}

/**
 * 生成归因结果统计
 * @param attributions 归因结果数组
 * @returns 统计摘要
 */
export function generateAttributionSummary(attributions: ErrorAttribution[]): {
  totalErrors: number;
  byErrorType: Record<ErrorType, number>;
  byResponsibility: Record<string, number>;
  highPriorityCount: number;
} {
  const summary: {
    totalErrors: number;
    byErrorType: Record<ErrorType, number>;
    byResponsibility: Record<string, number>;
    highPriorityCount: number;
  } = {
    totalErrors: attributions.length,
    byErrorType: {
      [ErrorType.DATA_ISSUE]: 0,
      [ErrorType.CONFIG_ISSUE]: 0,
      [ErrorType.NETWORK_ISSUE]: 0,
      [ErrorType.CONTRACT_ISSUE]: 0,
    },
    byResponsibility: {},
    highPriorityCount: 0,
  };

  for (const attr of attributions) {
    // 按错误类型统计
    summary.byErrorType[attr.errorType]++;

    // 按责任方统计
    const partyName = attr.responsibility.name;
    summary.byResponsibility[partyName] = (summary.byResponsibility[partyName] || 0) + 1;

    // 高优先级统计
    if (attr.urgency <= 2) {
      summary.highPriorityCount++;
    }
  }

  return summary;
}
