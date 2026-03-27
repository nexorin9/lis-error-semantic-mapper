/**
 * 错误分类与责任归因类型定义
 * 定义错误类型、责任方、业务上下文等核心类型
 */

import type { HL7Ack, HL7Error } from './hl7.js';

/** 错误类型枚举 */
export enum ErrorType {
  /** 数据问题 - 数据格式、值域、缺失等 */
  DATA_ISSUE = 'DATA_ISSUE',
  /** 配置问题 - 系统配置、映射表、参数设置等 */
  CONFIG_ISSUE = 'CONFIG_ISSUE',
  /** 网络问题 - 连接超时、传输中断、DNS解析等 */
  NETWORK_ISSUE = 'NETWORK_ISSUE',
  /** 接口契约问题 - 协议版本、消息格式、字段不匹配等 */
  CONTRACT_ISSUE = 'CONTRACT_ISSUE',
}

/** 责任方 */
export interface ResponsibilityParty {
  /** 责任方名称 */
  name: string;
  /** 责任方类型 */
  type: 'LIS' | 'HIS' | 'EMR' | '中间件' | '网络' | '未知';
  /** 置信度 0-1 */
  confidence: number;
  /** 建议优先级: 1-5 (1最高) */
  priority: number;
}

/** 业务上下文 */
export interface BusinessContext {
  /** 发送应用 */
  sendingApplication?: string;
  /** 发送设施 */
  sendingFacility?: string;
  /** 消息类型 */
  messageType?: string;
  /** 接收应用 */
  receivingApplication?: string;
  /** 接收设施 */
  receivingFacility?: string;
  /** 时间戳 */
  timestamp?: string;
  /** 额外的上下文信息 */
  extra?: Record<string, string>;
}

/** 单个错误的归因结果 */
export interface ErrorAttribution {
  /** 原始 ACK */
  ack: HL7Ack;
  /** 错误类型 */
  errorType: ErrorType;
  /** 责任方 */
  responsibility: ResponsibilityParty;
  /** 归因理由 */
  reason: string;
  /** 关联的错误信息 */
  relatedErrors: HL7Error[];
  /** 建议的排查步骤 */
  suggestedSteps: string[];
  /** 紧急程度: 1-5 (1最高) */
  urgency: number;
}

/** 归因结果统计 */
export interface AttributionSummary {
  /** 总错误数 */
  totalErrors: number;
  /** 按错误类型统计 */
  byErrorType: Record<ErrorType, number>;
  /** 按责任方统计 */
  byResponsibility: Record<string, number>;
  /** 高优先级错误数 */
  highPriorityCount: number;
}
