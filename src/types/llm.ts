/**
 * LLM 语义归因类型定义
 * 定义 LLM 请求/响应接口和语义归因结果
 */

import type { HL7Error } from './hl7.js';
import type { ErrorAttribution } from './attribution.js';

/** LLM 请求配置 */
export interface LLMRequest {
  /** 模型名称 */
  model: string;
  /** 提示词内容 */
  prompt: string;
  /** 最大令牌数 */
  maxTokens?: number;
  /** 温度参数 */
  temperature?: number;
  /** 是否流式输出 */
  stream?: boolean;
}

/** LLM 响应结果 */
export interface LLMResponse {
  /** 原始响应文本 */
  raw: string;
  /** 是否成功 */
  success: boolean;
  /** 错误信息（如果失败） */
  error?: string;
  /** 使用的模型 */
  model?: string;
  /** 消耗的令牌数 */
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

/** 语义归因结果 */
export interface LLMSemanticResult {
  /** 原始错误 */
  error: HL7Error;
  /** 原始归因 */
  attribution: ErrorAttribution;
  /** 语义解释（自然语言） */
  semanticExplanation: string;
  /** 根因分析 */
  rootCause: string;
  /** 建议的具体排查步骤 */
  detailedSteps: string[];
  /** 关联的业务影响 */
  businessImpact: string;
  /** 相关的系统/模块 */
  relatedSystems: string[];
  /** 置信度 0-1 */
  confidence: number;
  /** 生成时间戳 */
  timestamp: string;
}

/** 流式输出回调 */
export type StreamCallback = (chunk: string) => void;

/** LLM 服务配置 */
export interface LLMConfig {
  /** API 密钥 */
  apiKey?: string;
  /** API 基础 URL */
  baseUrl?: string;
  /** 默认模型 */
  model?: string;
  /** 最大并发数 */
  maxConcurrency?: number;
  /** 请求超时（毫秒） */
  timeout?: number;
}

/** 批量 LLM 请求结果 */
export interface BatchLLMResult {
  /** 成功的数量 */
  successCount: number;
  /** 失败的数量 */
  failureCount: number;
  /** 结果列表 */
  results: LLMSemanticResult[];
  /** 总消耗时间（毫秒） */
  totalTimeMs: number;
}