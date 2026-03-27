/**
 * 工单类型定义
 * 定义工单和工单条目的接口结构
 */

import type { ErrorType } from './attribution.js';

/** 紧急程度枚举 */
export enum Urgency {
  /** P1 - 紧急，系统不可用 */
  P1_CRITICAL = 1,
  /** P2 - 高紧急，部分功能受影响 */
  P2_HIGH = 2,
  /** P3 - 中等，业务流程受阻 */
  P3_MEDIUM = 3,
  /** P4 - 低紧急，可延迟处理 */
  P4_LOW = 4,
  /** P5 - 计划性，可延迟到下次维护 */
  P5_PLANNED = 5,
}

/** 工单条目状态 */
export enum WorkOrderStatus {
  /** 待处理 */
  PENDING = '待处理',
  /** 处理中 */
  IN_PROGRESS = '处理中',
  /** 已解决 */
  RESOLVED = '已解决',
  /** 已关闭 */
  CLOSED = '已关闭',
}

/** 单个工单条目 */
export interface WorkOrderItem {
  /** 工单ID */
  id: string;
  /** 原始ACK消息ID */
  messageControlId: string;
  /** 错误类型 */
  errorType: ErrorType;
  /** 问题概述 */
  problemSummary: string;
  /** 可能原因 */
  possibleCauses: string[];
  /** 建议排查步骤 */
  suggestedSteps: string[];
  /** 责任人 */
  responsibleParty: string;
  /** 紧急程度 */
  urgency: Urgency;
  /** 状态 */
  status: WorkOrderStatus;
  /** 原始错误详情 */
  errorDetails: {
    errorCode: string;
    errorLocation: string;
    severity: string;
    textMessage: string;
  };
  /** 语义归因解释 */
  semanticExplanation?: string;
  /** 根因分析 */
  rootCause?: string;
  /** 业务影响 */
  businessImpact?: string;
  /** 创建时间 */
  createdAt: string;
}

/** 工单汇总信息 */
export interface WorkOrderSummary {
  /** 总工单数 */
  totalCount: number;
  /** 待处理数 */
  pendingCount: number;
  /** 按错误类型统计 */
  byErrorType: Record<string, number>;
  /** 按责任方统计 */
  byResponsibleParty: Record<string, number>;
  /** 按紧急程度统计 */
  byUrgency: Record<string, number>;
  /** 高紧急(P1/P2)工单列表 */
  highPriorityItems: string[];
}

/** 完整工单 */
export interface WorkOrder {
  /** 工单标题 */
  title: string;
  /** 工单描述 */
  description: string;
  /** 工单条目列表 */
  items: WorkOrderItem[];
  /** 汇总统计 */
  summary: WorkOrderSummary;
  /** 生成时间 */
  generatedAt: string;
  /** 生成器版本 */
  generatorVersion: string;
}

/** 批量工单生成选项 */
export interface WorkOrderGenerationOptions {
  /** 是否包含语义归因详情（默认 true） */
  includeSemanticDetails?: boolean;
  /** 最小紧急程度（只包含 <= 此值的工单） */
  minUrgency?: Urgency;
  /** 责任人过滤 */
  responsiblePartyFilter?: string[];
  /** 错误类型过滤 */
  errorTypeFilter?: ErrorType[];
}
