/**
 * 错误聚合分析模块
 * 对批量错误日志进行聚合分析，发现高频错误模式和异常聚集
 */

import type { HL7Ack } from '../types/hl7.js';

/** 按错误码聚合的结果 */
export interface AggregatedError {
  /** 错误码 */
  errorCode: string;
  /** 错误描述 */
  description: string;
  /** 出现次数 */
  count: number;
  /** 占总错误的百分比 */
  percentage: number;
  /** 涉及的 ACK 列表 */
  acks: HL7Ack[];
  /** 首次出现时间 */
  firstSeen: Date | null;
  /** 最后出现时间 */
  lastSeen: Date | null;
  /** 严重程度分布 */
  severityDistribution: Record<string, number>;
}

/** 时间窗口聚合结果 */
export interface TimeWindowAgg {
  /** 窗口开始时间 */
  windowStart: Date;
  /** 窗口结束时间 */
  windowEnd: Date;
  /** 窗口内错误数 */
  count: number;
  /** 窗口内的错误码分布 */
  errorCodeDistribution: Record<string, number>;
  /** 错误类型分布 */
  errorTypeDistribution: Record<string, number>;
}

/** 爆发模式检测结果 */
export interface BurstPattern {
  /** 爆发开始的索引 */
  startIndex: number;
  /** 爆发结束索引 */
  endIndex: number;
  /** 爆发持续时间(ms) */
  durationMs: number;
  /** 爆发内错误数 */
  errorCount: number;
  /** 主要错误码 */
  dominantErrorCodes: string[];
  /** 平均间隔(ms) */
  averageIntervalMs: number;
  /** 是否为异常爆发(超过阈值) */
  isAnomalous: boolean;
}

/** 沉默期检测结果 */
export interface GapEvent {
  /** 沉默期开始时间 */
  gapStart: Date;
  /** 沉默期结束时间 */
  gapEnd: Date;
  /** 沉默持续时间(ms) */
  durationMs: number;
  /** 沉默前最后一条错误 */
  lastErrorBefore: HL7Ack | null;
  /** 沉默后第一条错误 */
  firstErrorAfter: HL7Ack | null;
}

/** 聚合分析结果 */
export interface PatternAnalysisResult {
  /** 按错误码聚合结果 */
  aggregatedByCode: AggregatedError[];
  /** 按时间窗口聚合结果 */
  aggregatedByTimeWindow: TimeWindowAgg[];
  /** 检测到的爆发模式 */
  burstPatterns: BurstPattern[];
  /** 检测到的沉默期 */
  silentGaps: GapEvent[];
  /** 统计摘要 */
  summary: {
    totalErrors: number;
    uniqueErrorCodes: number;
    timeRangeMs: number;
    averageErrorRate: number; // errors per minute
    peakBurstCount: number;
    longestSilentGapMs: number;
  };
}

/**
 * 从 ACK 中提取时间戳
 */
function extractTimestamp(ack: HL7Ack): Date {
  // 尝试从 MSA 或其他段提取时间
  // 这里使用简单的策略：如果没有时间则使用当前时间
  if (ack.raw) {
    // 尝试从原始报文提取时间
    const timeMatch = ack.raw.match(/\|(\d{14})\|/);
    if (timeMatch) {
      const timeStr = timeMatch[1];
      const year = parseInt(timeStr.slice(0, 4));
      const month = parseInt(timeStr.slice(4, 6)) - 1;
      const day = parseInt(timeStr.slice(6, 8));
      const hour = parseInt(timeStr.slice(8, 10));
      const minute = parseInt(timeStr.slice(10, 12));
      const second = parseInt(timeStr.slice(12, 14));
      return new Date(year, month, day, hour, minute, second);
    }
  }
  return new Date();
}

/**
 * 按错误码聚合
 */
export function aggregateByErrorCode(acks: HL7Ack[]): AggregatedError[] {
  const errorMap = new Map<string, AggregatedError>();
  const totalErrors = acks.length;

  for (const ack of acks) {
    for (const err of ack.errors) {
      const key = err.errorCode || 'UNKNOWN';
      const existing = errorMap.get(key);

      if (existing) {
        existing.count++;
        existing.acks.push(ack);
        existing.percentage = (existing.count / totalErrors) * 100;

        // 更新严重程度分布
        const severity = err.severity || 'U';
        existing.severityDistribution[severity] = (existing.severityDistribution[severity] || 0) + 1;

        // 更新最后出现时间
        const timestamp = extractTimestamp(ack);
        if (!existing.lastSeen || timestamp > existing.lastSeen) {
          existing.lastSeen = timestamp;
        }
      } else {
        const timestamp = extractTimestamp(ack);
        errorMap.set(key, {
          errorCode: key,
          description: err.description || `错误码 ${key}`,
          count: 1,
          percentage: 1 / totalErrors * 100,
          acks: [ack],
          firstSeen: timestamp,
          lastSeen: timestamp,
          severityDistribution: {
            [err.severity || 'U']: 1,
          },
        });
      }
    }
  }

  // 转换为数组并按数量降序排序
  return Array.from(errorMap.values())
    .sort((a, b) => b.count - a.count);
}

/**
 * 按时间窗口聚合
 */
export function aggregateByTimeWindow(acks: HL7Ack[], windowMs: number = 60000): TimeWindowAgg[] {
  if (acks.length === 0) return [];

  // 提取并排序所有时间戳
  const timestamps = acks.map(ack => extractTimestamp(ack)).sort((a, b) => a.getTime() - b.getTime());

  if (timestamps.length === 0) return [];

  const windows: TimeWindowAgg[] = [];
  let currentWindowStart = timestamps[0].getTime();
  let currentWindowEnd = currentWindowStart + windowMs;
  let currentCount = 0;
  const errorCodeDist: Record<string, number> = {};
  const errorTypeDist: Record<string, number> = {};

  const flushWindow = () => {
    if (currentCount > 0) {
      windows.push({
        windowStart: new Date(currentWindowStart),
        windowEnd: new Date(currentWindowEnd),
        count: currentCount,
        errorCodeDistribution: { ...errorCodeDist },
        errorTypeDistribution: { ...errorTypeDist },
      });
    }
  };

  for (let i = 0; i < acks.length; i++) {
    const timestamp = timestamps[i].getTime();

    if (timestamp > currentWindowEnd) {
      // 需要开启新窗口
      flushWindow();
      currentWindowStart = timestamp;
      currentWindowEnd = currentWindowStart + windowMs;
      currentCount = 0;
      // 清空分布统计
      for (const key of Object.keys(errorCodeDist)) delete errorCodeDist[key];
      for (const key of Object.keys(errorTypeDist)) delete errorTypeDist[key];
    }

    currentCount++;
    const ack = acks[i];
    for (const err of ack.errors) {
      const code = err.errorCode || 'UNKNOWN';
      errorCodeDist[code] = (errorCodeDist[code] || 0) + 1;
    }
  }

  flushWindow();
  return windows;
}

/**
 * 检测爆发模式
 * 爆发定义：短时间内大量错误集中出现
 */
export function detectBurstPatterns(acks: HL7Ack[], burstThreshold: number = 5): BurstPattern[] {
  if (acks.length < burstThreshold) return [];

  const timestamps = acks.map(ack => extractTimestamp(ack)).sort((a, b) => a.getTime() - b.getTime());
  const patterns: BurstPattern[] = [];

  // 滑动窗口检测爆发
  const windowSize = 5; // 5个错误为一组
  const gapThreshold = 5000; // 5秒内的错误被认为是爆发

  let i = 0;
  while (i <= timestamps.length - windowSize) {
    const windowStart = timestamps[i];
    const windowEnd = timestamps[i + windowSize - 1];
    const durationMs = windowEnd.getTime() - windowStart.getTime();

    // 如果5个错误在5秒内发生，认为是爆发
    if (durationMs <= gapThreshold) {
      // 收集这批错误的错误码
      const errorCodes: string[] = [];
      for (let j = i; j < i + windowSize; j++) {
        const errs = acks[j].errors;
        if (errs.length > 0) {
          errorCodes.push(errs[0].errorCode || 'UNKNOWN');
        }
      }

      // 计算是否异常（相比平均间隔）
      const avgInterval = durationMs / (windowSize - 1);

      // 检查是否与前一个爆发重叠
      const lastPattern = patterns[patterns.length - 1];
      const isOverlap = lastPattern && i <= lastPattern.endIndex;

      if (!isOverlap) {
        patterns.push({
          startIndex: i,
          endIndex: i + windowSize - 1,
          durationMs,
          errorCount: windowSize,
          dominantErrorCodes: [...new Set(errorCodes)],
          averageIntervalMs: avgInterval,
          isAnomalous: avgInterval < 1000, // 小于1秒平均间隔认为是异常爆发
        });
      }
    }
    i++;
  }

  return patterns;
}

/**
 * 检测沉默期
 * 沉默期定义：在预期应有错误的时间段内，长时间没有错误
 */
export function detectSilentGaps(acks: HL7Ack[], thresholdMs: number = 60000): GapEvent[] {
  if (acks.length < 2) return [];

  const timestamps = acks.map(ack => extractTimestamp(ack)).sort((a, b) => a.getTime() - b.getTime());
  const gaps: GapEvent[] = [];

  for (let i = 0; i < timestamps.length - 1; i++) {
    const current = timestamps[i];
    const next = timestamps[i + 1];
    const gapMs = next.getTime() - current.getTime();

    if (gapMs >= thresholdMs) {
      gaps.push({
        gapStart: current,
        gapEnd: next,
        durationMs: gapMs,
        lastErrorBefore: acks[i],
        firstErrorAfter: acks[i + 1],
      });
    }
  }

  return gaps;
}

/**
 * 综合分析错误模式
 */
export function analyzePatterns(acks: HL7Ack[]): PatternAnalysisResult {
  const timestamps = acks.map(ack => extractTimestamp(ack)).sort((a, b) => a.getTime() - b.getTime());

  // 按错误码聚合
  const aggregatedByCode = aggregateByErrorCode(acks);

  // 按1分钟时间窗口聚合
  const aggregatedByTimeWindow = aggregateByTimeWindow(acks, 60000);

  // 检测爆发模式
  const burstPatterns = detectBurstPatterns(acks, 5);

  // 检测沉默期（1分钟无错误认为沉默）
  const silentGaps = detectSilentGaps(acks, 60000);

  // 计算统计摘要
  const totalErrors = acks.reduce((sum, ack) => sum + ack.errors.length, 0);
  const uniqueErrorCodes = new Set(acks.flatMap(ack => ack.errors.map(e => e.errorCode))).size;
  const timeRangeMs = timestamps.length > 1
    ? timestamps[timestamps.length - 1].getTime() - timestamps[0].getTime()
    : 0;
  const averageErrorRate = timeRangeMs > 0 ? (totalErrors / timeRangeMs) * 60000 : 0;
  const peakBurstCount = burstPatterns.reduce((max, p) => Math.max(max, p.errorCount), 0);
  const longestSilentGapMs = silentGaps.reduce((max, g) => Math.max(max, g.durationMs), 0);

  return {
    aggregatedByCode,
    aggregatedByTimeWindow,
    burstPatterns,
    silentGaps,
    summary: {
      totalErrors,
      uniqueErrorCodes,
      timeRangeMs,
      averageErrorRate,
      peakBurstCount,
      longestSilentGapMs,
    },
  };
}
