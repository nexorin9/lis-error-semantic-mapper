/**
 * 归因结果缓存模块
 * 使用 hash（错误码+时间戳）作为缓存 key，存储到 .cache/ 目录
 */

import { createHash } from 'crypto';
import { readFile, writeFile, mkdir, access, readdir, rm } from 'fs/promises';
import { join } from 'path';
import type { LLMSemanticResult } from '../types/llm.js';
import type { ErrorAttribution } from '../types/attribution.js';
import type { HL7Error } from '../types/hl7.js';

// 缓存目录
const CACHE_DIR = '.cache';

// 缓存文件扩展名
const CACHE_EXT = '.json';

/**
 * 生成缓存 key
 * 使用错误码 + 错误描述 + 错误位置 + 归因类型 + 责任方的 hash
 */
export function generateCacheKey(
  err: HL7Error,
  attribution: ErrorAttribution
): string {
  const data = [
    err.code || '',
    err.description || '',
    err.location || '',
    attribution.errorType || '',
    attribution.responsibility.name || '',
    attribution.responsibility.type || '',
  ].join('|');

  return createHash('sha256').update(data).digest('hex').substring(0, 32);
}

/**
 * 获取缓存文件路径
 */
function getCacheFilePath(cacheKey: string): string {
  return join(CACHE_DIR, `${cacheKey}${CACHE_EXT}`);
}

/**
 * 检查缓存是否启用
 */
export function isCacheEnabled(): boolean {
  // 可以通过环境变量禁用缓存
  return process.env.DISABLE_CACHE !== 'true';
}

/**
 * 确保缓存目录存在
 */
async function ensureCacheDir(): Promise<void> {
  try {
    await mkdir(CACHE_DIR, { recursive: true });
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
      throw error;
    }
  }
}

/**
 * 获取缓存值
 */
export async function getCache(
  err: HL7Error,
  attribution: ErrorAttribution
): Promise<LLMSemanticResult | null> {
  if (!isCacheEnabled()) {
    return null;
  }

  const cacheKey = generateCacheKey(err, attribution);
  const cachePath = getCacheFilePath(cacheKey);

  try {
    await access(cachePath);
    const content = await readFile(cachePath, 'utf-8');
    const cached = JSON.parse(content) as LLMSemanticResult;
    return cached;
  } catch {
    // 缓存不存在或读取失败
    return null;
  }
}

/**
 * 设置缓存值
 */
export async function setCache(
  err: HL7Error,
  attribution: ErrorAttribution,
  result: LLMSemanticResult
): Promise<void> {
  if (!isCacheEnabled()) {
    return;
  }

  const cacheKey = generateCacheKey(err, attribution);
  const cachePath = getCacheFilePath(cacheKey);

  await ensureCacheDir();

  try {
    await writeFile(cachePath, JSON.stringify(result, null, 2), 'utf-8');
  } catch (error) {
    console.warn(`警告: 无法写入缓存文件 ${cachePath}:`, error);
  }
}

/**
 * 批量获取缓存
 */
export async function getCacheBatch(
  items: Array<{ err: HL7Error; attribution: ErrorAttribution }>
): Promise<Map<number, LLMSemanticResult>> {
  const results = new Map<number, LLMSemanticResult>();

  if (!isCacheEnabled()) {
    return results;
  }

  for (let i = 0; i < items.length; i++) {
    const cached = await getCache(items[i].err, items[i].attribution);
    if (cached) {
      results.set(i, cached);
    }
  }

  return results;
}

/**
 * 批量设置缓存
 */
export async function setCacheBatch(
  items: Array<{ err: HL7Error; attribution: ErrorAttribution }>,
  results: LLMSemanticResult[]
): Promise<void> {
  if (!isCacheEnabled()) {
    return;
  }

  await ensureCacheDir();

  const writePromises: Promise<void>[] = [];

  for (let i = 0; i < items.length; i++) {
    const promise = setCache(items[i].err, items[i].attribution, results[i]);
    writePromises.push(promise);
  }

  await Promise.all(writePromises);
}

/**
 * 清除所有缓存
 */
export async function clearCache(): Promise<void> {
  try {
    const files = await readdir(CACHE_DIR);
    const deletePromises = files
      .filter((file) => file.endsWith(CACHE_EXT))
      .map((file) => rm(join(CACHE_DIR, file)));

    await Promise.all(deletePromises);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
  }
}

/**
 * 获取缓存统计信息
 */
export async function getCacheStats(): Promise<{
  count: number;
  size: number;
}> {
  try {
    const files = await readdir(CACHE_DIR);
    const cacheFiles = files.filter((file) => file.endsWith(CACHE_EXT));

    let totalSize = 0;
    for (const file of cacheFiles) {
      const content = await readFile(join(CACHE_DIR, file), 'utf-8');
      totalSize += content.length;
    }

    return {
      count: cacheFiles.length,
      size: totalSize,
    };
  } catch {
    return { count: 0, size: 0 };
  }
}

/**
 * 缓存上下文管理器
 */
export class CacheContext {
  private cache = new Map<string, LLMSemanticResult>();

  async get(err: HL7Error, attribution: ErrorAttribution): Promise<LLMSemanticResult | null> {
    if (!isCacheEnabled()) {
      return null;
    }

    const key = generateCacheKey(err, attribution);

    if (this.cache.has(key)) {
      return this.cache.get(key)!;
    }

    // 尝试从磁盘读取
    const cached = await getCache(err, attribution);
    if (cached) {
      this.cache.set(key, cached);
    }
    return cached;
  }

  async set(err: HL7Error, attribution: ErrorAttribution, result: LLMSemanticResult): Promise<void> {
    if (!isCacheEnabled()) {
      return;
    }

    const key = generateCacheKey(err, attribution);
    this.cache.set(key, result);

    // 异步写入磁盘
    setCache(err, attribution, result).catch(() => {
      // 忽略写入错误
    });
  }

  async flush(): Promise<void> {
    // 所有写入都是异步的，等待一小段时间确保写入完成
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  size(): number {
    return this.cache.size;
  }
}
