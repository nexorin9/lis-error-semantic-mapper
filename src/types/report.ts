/**
 * 报告类型定义
 * 定义可视化报告的数据结构
 */

import type { ErrorType } from './attribution.js';
import type { WorkOrderItem } from './workorder.js';

/** 饼图数据项 */
export interface PieChartItem {
  name: string;
  value: number;
}

/** 饼图数据 */
export interface PieChartData {
  title: string;
  items: PieChartItem[];
}

/** 时序数据点 */
export interface TimelinePoint {
  time: string;
  count: number;
  errorTypes: Record<string, number>;
}

/** 时序数据 */
export interface TimelineData {
  title: string;
  points: TimelinePoint[];
}

/** 柱状图数据 */
export interface BarChartItem {
  name: string;
  value: number;
}

/** 柱状图数据 */
export interface BarChartData {
  title: string;
  items: BarChartItem[];
}

/** 错误详情行 */
export interface ErrorDetailRow {
  id: string;
  messageControlId: string;
  errorCode: string;
  errorType: ErrorType;
  responsibility: string;
  urgency: number;
  severity: string;
  timestamp: string;
}

/** 报告数据 */
export interface ReportData {
  /** 报告标题 */
  title: string;
  /** 报告生成时间 */
  generatedAt: string;
  /** 错误类型分布 */
  errorTypeDistribution: PieChartData;
  /** 责任方分布 */
  responsibilityDistribution: PieChartData;
  /** 时序趋势 */
  timeline: TimelineData;
  /** 按责任方的错误类型对比 */
  responsibilityByErrorType: BarChartData;
  /** 错误详情列表 */
  errorDetails: ErrorDetailRow[];
  /** 高优先级错误列表 */
  highPriorityItems: WorkOrderItem[];
  /** 汇总统计 */
  summary: {
    totalErrors: number;
    totalWorkOrders: number;
    highPriorityCount: number;
    byErrorType: Record<string, number>;
    byResponsibility: Record<string, number>;
  };
}

/** HTML 报告生成选项 */
export interface HTMLReportOptions {
  /** 输出文件路径 */
  outputPath?: string;
  /** 是否包含 ECharts 离线脚本（内嵌 CDN） */
  inlineScripts?: boolean;
  /** 主题色 */
  themeColor?: string;
}
