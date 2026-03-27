/**
 * LLM 请求批量并发控制模块
 * 使用 p-limit 控制并发数，支持缓存
 */

import pLimit from 'p-limit';
import type { HL7Error } from '../types/hl7.js';
import type { ErrorAttribution } from '../types/attribution.js';
import type { LLMSemanticResult } from '../types/llm.js';
import { CacheContext } from '../cache/resultCache.js';

/**
 * LLM 批次配置
 */
export interface LLMBatchConfig {
  /** 最大并发数 */
  maxConcurrency: number;
  /** 启用缓存 */
  enableCache: boolean;
  /** 缓存上下文（共享） */
  cacheContext?: CacheContext;
}

/**
 * 批次处理结果
 */
export interface BatchProcessResult {
  results: LLMSemanticResult[];
  cachedCount: number;
  apiCallCount: number;
  totalTime: number;
}

/**
 * 默认配置
 */
const DEFAULT_CONFIG: LLMBatchConfig = {
  maxConcurrency: 3,
  enableCache: true,
};

/**
 * LLM 批处理器
 * 控制 LLM API 并发调用，支持缓存
 */
export class LLMBatcher {
  private config: LLMBatchConfig;
  private limit: ReturnType<typeof pLimit>;
  private cacheContext: CacheContext;

  constructor(config: Partial<LLMBatchConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.limit = pLimit(this.config.maxConcurrency);
    this.cacheContext = this.config.cacheContext || new CacheContext();
  }

  /**
   * 处理单个项目（带缓存和并发控制）
   */
  async processItem(
    item: { err: HL7Error; attribution: ErrorAttribution },
    performSemanticAttribution: (
      err: HL7Error,
      attribution: ErrorAttribution
    ) => Promise<LLMSemanticResult>
  ): Promise<LLMSemanticResult> {
    const { err, attribution } = item;

    // 尝试从缓存获取
    if (this.config.enableCache) {
      const cached = await this.cacheContext.get(err, attribution);
      if (cached) {
        return cached;
      }
    }

    // 调用 LLM
    const result = await this.limit(() =>
      performSemanticAttribution(err, attribution)
    );

    // 写入缓存
    if (this.config.enableCache) {
      await this.cacheContext.set(err, attribution, result);
    }

    return result;
  }

  /**
   * 批量处理项目
   */
  async processBatch(
    items: Array<{ err: HL7Error; attribution: ErrorAttribution }>,
    performSemanticAttribution: (
      err: HL7Error,
      attribution: ErrorAttribution
    ) => Promise<LLMSemanticResult>,
    onProgress?: (current: number, total: number) => void
  ): Promise<BatchProcessResult> {
    const startTime = Date.now();
    const results: LLMSemanticResult[] = [];
    let cachedCount = 0;
    let apiCallCount = 0;

    // 先检查缓存，标记哪些需要调用 API
    const itemsNeedingApi: Array<{
      index: number;
      err: HL7Error;
      attribution: ErrorAttribution;
    }> = [];

    if (this.config.enableCache) {
      for (let i = 0; i < items.length; i++) {
        const { err, attribution } = items[i];
        const cached = await this.cacheContext.get(err, attribution);
        if (cached) {
          results[i] = cached;
          cachedCount++;
        } else {
          itemsNeedingApi.push({ index: i, err, attribution });
        }
      }
    } else {
      for (let i = 0; i < items.length; i++) {
        itemsNeedingApi.push({
          index: i,
          err: items[i].err,
          attribution: items[i].attribution,
        });
      }
    }

    // 并发处理需要 API 调用的事项
    const apiPromises = itemsNeedingApi.map(({ index, err, attribution }) =>
      this.limit(async () => {
        const result = await performSemanticAttribution(err, attribution);
        apiCallCount++;

        if (this.config.enableCache) {
          await this.cacheContext.set(err, attribution, result);
        }

        if (onProgress) {
          onProgress(results.filter((r) => r !== undefined).length + 1, items.length);
        }

        return { index, result };
      })
    );

    const apiResults = await Promise.all(apiPromises);

    // 合并结果
    for (const { index, result } of apiResults) {
      results[index] = result;
    }

    // 填充未处理的项（理论上不应该发生）
    for (let i = 0; i < items.length; i++) {
      if (results[i] === undefined) {
        results[i] = {
          error: items[i].err,
          attribution: items[i].attribution,
          semanticExplanation: '处理失败',
          rootCause: '未知错误',
          detailedSteps: [],
          businessImpact: '无法评估',
          relatedSystems: [],
          confidence: 0,
          timestamp: new Date().toISOString(),
        };
      }
    }

    const totalTime = Date.now() - startTime;

    return {
      results,
      cachedCount,
      apiCallCount,
      totalTime,
    };
  }

  /**
   * 获取缓存上下文
   */
  getCacheContext(): CacheContext {
    return this.cacheContext;
  }

  /**
   * 获取配置
   */
  getConfig(): LLMBatchConfig {
    return { ...this.config };
  }

  /**
   * 更新配置
   */
  updateConfig(config: Partial<LLMBatchConfig>): void {
    this.config = { ...this.config, ...config };
    if (config.maxConcurrency !== undefined) {
      this.limit = pLimit(config.maxConcurrency);
    }
  }
}

/**
 * 创建默认批处理器
 */
export function createBatcher(config?: Partial<LLMBatchConfig>): LLMBatcher {
  return new LLMBatcher(config);
}

/**
 * 简单的并发控制包装器
 * 不使用缓存，直接控制并发
 */
export async function withConcurrency<T>(
  fn: () => Promise<T>,
  maxConcurrency: number
): Promise<T> {
  const limit = pLimit(maxConcurrency);
  return limit(fn);
}

/**
 * 批量并发执行函数
 */
export async function batchProcess<T, R>(
  items: T[],
  processor: (item: T) => Promise<R>,
  maxConcurrency: number,
  onProgress?: (current: number, total: number) => void
): Promise<R[]> {
  const limit = pLimit(maxConcurrency);
  const promises = items.map((item, index) =>
    limit(async () => {
      const result = await processor(item);
      if (onProgress) {
        onProgress(index + 1, items.length);
      }
      return result;
    })
  );

  return Promise.all(promises);
}
