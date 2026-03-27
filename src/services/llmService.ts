/**
 * LLM 语义归因服务
 * 调用 OpenAI 兼容 API 对 HL7 错误进行深度语义归因
 */

import { config } from 'dotenv';
import OpenAI from 'openai';
import type { HL7Error } from '../types/hl7.js';
import type { ErrorAttribution } from '../types/attribution.js';
import type {
  LLMSemanticResult,
  LLMConfig,
  StreamCallback
} from '../types/llm.js';

// 加载环境变量
config();

// 默认配置
const DEFAULT_CONFIG: LLMConfig = {
  model: 'gpt-3.5-turbo',
  maxConcurrency: 3,
  timeout: 60000,
};

// 尝试从环境变量获取 API Key
function getApiKey(): string | undefined {
  return process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY;
}

// 尝试从环境变量获取基础 URL
function getBaseUrl(): string | undefined {
  return process.env.OPENAI_BASE_URL || process.env.API_BASE_URL;
}

/**
 * 构建语义归因提示词
 */
export function buildSemanticPrompt(
  err: HL7Error,
  attribution: ErrorAttribution
): string {
  const errorInfo = `
## 错误信息
- 错误码: ${err.code}
- 错误描述: ${err.description}
- 错误位置: ${err.location}
- 严重程度: ${err.severity}

## 初步归因结果
- 错误类型: ${attribution.errorType}
- 责任方: ${attribution.responsibility.name} (${attribution.responsibility.type})
- 置信度: ${(attribution.responsibility.confidence * 100).toFixed(0)}%
- 归因理由: ${attribution.reason}
- 建议步骤: ${attribution.suggestedSteps.join('; ')}
- 紧急程度: ${attribution.urgency}/5
`.trim();

  return `你是一位资深的 LIS（实验室信息系统）工程师，负责分析 HL7 消息错误并提供语义级别的归因解释。

## 任务
请根据以下错误信息和初步归因结果，生成更深入的语义分析，帮助工程师快速定位和解决问题。

${errorInfo}

## 输出要求
请以 JSON 格式输出，包含以下字段：
{
  "semanticExplanation": "用自然语言解释这个错误的语义含义，用中文回答",
  "rootCause": "推断最可能的根本原因，用中文回答",
  "detailedSteps": ["具体的排查步骤1", "具体的排查步骤2", "具体的排查步骤3"],
  "businessImpact": "这个错误对业务的影响，用中文回答",
  "relatedSystems": ["相关的系统或模块1", "相关的系统或模块2"],
  "confidence": 0.0-1.0之间的置信度
}

注意：
1. detailedSteps 必须返回数组，每个步骤要具体可操作
2. relatedSystems 只返回系统/模块名称
3. confidence 基于你对分析的自信程度
4. 使用中文回答（除 JSON 键名外）
5. 只输出 JSON，不要有其他内容`;
}

/**
 * 解析 LLM 响应
 */
export function parseLLMResponse(
  raw: string,
  err: HL7Error,
  attribution: ErrorAttribution
): LLMSemanticResult {
  // 尝试提取 JSON
  let jsonStr = raw.trim();

  // 尝试从 markdown 代码块中提取
  const jsonMatch = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (jsonMatch) {
    jsonStr = jsonMatch[1].trim();
  }

  // 尝试找到 JSON 对象
  const objectMatch = jsonStr.match(/\{[\s\S]*\}/);
  if (objectMatch) {
    jsonStr = objectMatch[0];
  }

  try {
    const parsed = JSON.parse(jsonStr);

    return {
      error: err,
      attribution: attribution,
      semanticExplanation: parsed.semanticExplanation || '无法解析语义解释',
      rootCause: parsed.rootCause || '无法确定根因',
      detailedSteps: Array.isArray(parsed.detailedSteps) ? parsed.detailedSteps : [],
      businessImpact: parsed.businessImpact || '无法评估业务影响',
      relatedSystems: Array.isArray(parsed.relatedSystems) ? parsed.relatedSystems : [],
      confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.5,
      timestamp: new Date().toISOString(),
    };
  } catch {
    // JSON 解析失败，返回默认结果
    return {
      error: err,
      attribution: attribution,
      semanticExplanation: raw.substring(0, 500),
      rootCause: 'LLM 响应格式异常',
      detailedSteps: ['请手动检查原始响应'],
      businessImpact: '无法评估',
      relatedSystems: [],
      confidence: 0,
      timestamp: new Date().toISOString(),
    };
  }
}

/**
 * LLM 服务类
 */
export class LLMService {
  private client: OpenAI | null = null;
  private config: LLMConfig;

  constructor(config: Partial<LLMConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.initClient();
  }

  /**
   * 初始化 OpenAI 客户端
   */
  private initClient(): void {
    const apiKey = this.config.apiKey || getApiKey();

    if (!apiKey) {
      console.warn('警告: 未设置 OPENAI_API_KEY 或 ANTHROPIC_API_KEY 环境变量');
      return;
    }

    const baseUrl = this.config.baseUrl || getBaseUrl();

    this.client = new OpenAI({
      apiKey,
      baseURL: baseUrl,
      timeout: this.config.timeout,
    });
  }

  /**
   * 检查 LLM 服务是否可用
   */
  isAvailable(): boolean {
    return this.client !== null;
  }

  /**
   * 调用 LLM
   */
  async callLLM(
    prompt: string,
    onStream?: StreamCallback
  ): Promise<string> {
    if (!this.client) {
      throw new Error('LLM 服务未初始化，请检查 API Key 配置');
    }

    const model = this.config.model || 'gpt-3.5-turbo';

    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      {
        role: 'system',
        content: '你是一位资深的 LIS（实验室信息系统）工程师，负责分析 HL7 消息错误。',
      },
      {
        role: 'user',
        content: prompt,
      },
    ];

    if (onStream) {
      // 流式输出
      const stream = await this.client.chat.completions.create({
        model,
        messages,
        stream: true,
        temperature: 0.3,
      });

      let fullContent = '';

      for await (const chunk of stream) {
        const content = chunk.choices[0]?.delta?.content || '';
        if (content) {
          fullContent += content;
          onStream(content);
        }
      }

      return fullContent;
    } else {
      // 非流式输出
      const response = await this.client.chat.completions.create({
        model,
        messages,
        temperature: 0.3,
      });

      return response.choices[0]?.message?.content || '';
    }
  }

  /**
   * 执行语义归因
   */
  async performSemanticAttribution(
    err: HL7Error,
    attribution: ErrorAttribution,
    onStream?: StreamCallback
  ): Promise<LLMSemanticResult> {
    const prompt = buildSemanticPrompt(err, attribution);
    const raw = await this.callLLM(prompt, onStream);
    return parseLLMResponse(raw, err, attribution);
  }

  /**
   * 批量执行语义归因
   */
  async batchPerformSemanticAttribution(
    items: Array<{ err: HL7Error; attribution: ErrorAttribution }>,
    onProgress?: (current: number, total: number) => void
  ): Promise<LLMSemanticResult[]> {
    const results: LLMSemanticResult[] = [];
    const total = items.length;
    const concurrency = this.config.maxConcurrency || 3;

    // 分批处理
    for (let i = 0; i < total; i += concurrency) {
      const batch = items.slice(i, i + concurrency);
      const batchResults = await Promise.all(
        batch.map((item) =>
          this.performSemanticAttribution(item.err, item.attribution).catch(
            (error) => ({
              error: item.err,
              attribution: item.attribution,
              semanticExplanation: `错误: ${error.message}`,
              rootCause: 'LLM 调用失败',
              detailedSteps: [],
              businessImpact: '无法评估',
              relatedSystems: [],
              confidence: 0,
              timestamp: new Date().toISOString(),
            })
          )
        )
      );
      results.push(...batchResults);

      if (onProgress) {
        onProgress(Math.min(i + concurrency, total), total);
      }
    }

    return results;
  }
}

// 导出默认实例
let defaultService: LLMService | null = null;

export function getLLMService(config?: Partial<LLMConfig>): LLMService {
  if (!defaultService) {
    defaultService = new LLMService(config);
  }
  return defaultService;
}

/**
 * 便捷函数：对单个错误进行语义归因
 */
export async function semanticAttribution(
  err: HL7Error,
  attribution: ErrorAttribution,
  options?: { stream?: boolean; onStream?: StreamCallback }
): Promise<LLMSemanticResult> {
  const service = getLLMService();
  return service.performSemanticAttribution(err, attribution, options?.onStream);
}