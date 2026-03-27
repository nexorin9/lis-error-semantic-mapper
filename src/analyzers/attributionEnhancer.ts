/**
 * 责任方归因增强分析模块
 * 基于错误时序关系和共现模式，改进责任方归因准确率
 */

import type { HL7Ack } from '../types/hl7.js';
import type { ErrorAttribution, ErrorType } from '../types/attribution.js';
import { ErrorType as ClassifierErrorType } from '../classifiers/errorClassifier.js';

/** 错误链 - 描述错误之间的时序关系 */
export interface ErrorChain {
  /** 前置错误码 */
  precedingErrorCode: string;
  /** 后置错误码 */
  followingErrorCode: string;
  /** 共现次数 */
  cooccurrenceCount: number;
  /** 链强度 (0-1, 表示后置错误由前置错误引起的概率) */
  strength: number;
  /** 典型时间间隔 (ms) */
  typicalIntervalMs: number;
  /** 是否可能是因果关系 */
  isCausal: boolean;
}

/** 根因分析结果 */
export interface RootCause {
  /** 根因错误码 */
  errorCode: string;
  /** 错误描述 */
  description: string;
  /** 导致的其他错误码列表 */
  causedErrors: string[];
  /** 根因置信度 (0-1) */
  confidence: number;
  /** 受影响的消息数 */
  affectedMessageCount: number;
  /** 根因类型 */
  errorType: ErrorType;
  /** 建议的排查方向 */
  suggestedDirection: string;
}

/** 增强后的归因结果 */
export interface EnhancedAttribution extends ErrorAttribution {
  /** 是否为根因错误 */
  isRootCause: boolean;
  /** 链入次数 (被多少后续错误关联) */
  chainInCount: number;
  /** 链出次数 (关联了多少前置错误) */
  chainOutCount: number;
  /** 增强原因说明 */
  enhancementReason: string;
  /** 改进后的置信度 */
  improvedConfidence: number;
}

/** 时序关系强度 */
interface TransitionStrength {
  from: string;
  to: string;
  count: number;
  totalPreceding: number;
  totalFollowing: number;
  typicalIntervalMs: number;
}

/**
 * 从 ACK 中提取时间戳
 */
function extractTimestamp(ack: HL7Ack): Date {
  if (ack.raw) {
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
 * 提取错误码标识（用于链分析）
 */
function getErrorKey(err: { errorCode?: string }): string {
  return err.errorCode || 'UNKNOWN';
}

/**
 * 提取消息的所有错误码
 */
function extractErrorCodes(ack: HL7Ack): string[] {
  return ack.errors.map(e => getErrorKey(e));
}

/**
 * 构建错误转换矩阵（谁在谁之后出现）
 */
function buildTransitionMatrix(acks: HL7Ack[]): Map<string, Map<string, TransitionStrength>> {
  // 外层 Map: 前置错误码 -> 内层 Map: 后置错误码 -> 转换强度
  const transitions = new Map<string, Map<string, TransitionStrength>>();

  // 统计每个错误码出现的总次数
  const errorCodeCounts = new Map<string, number>();
  for (const ack of acks) {
    for (const code of extractErrorCodes(ack)) {
      errorCodeCounts.set(code, (errorCodeCounts.get(code) || 0) + 1);
    }
  }

  // 按时间排序 ACK
  const sortedAcks = [...acks].sort((a, b) =>
    extractTimestamp(a).getTime() - extractTimestamp(b).getTime()
  );

  // 构建转换关系
  for (let i = 0; i < sortedAcks.length - 1; i++) {
    const currentCodes = extractErrorCodes(sortedAcks[i]);
    const nextCodes = extractErrorCodes(sortedAcks[i + 1]);

    if (currentCodes.length === 0 || nextCodes.length === 0) continue;

    const currentTime = extractTimestamp(sortedAcks[i]);
    const nextTime = extractTimestamp(sortedAcks[i + 1]);
    const intervalMs = nextTime.getTime() - currentTime.getTime();

    // 考虑短时间内的错误为关联错误（5分钟内）
    if (intervalMs > 300000) continue;

    for (const fromCode of currentCodes) {
      for (const toCode of nextCodes) {
        if (fromCode === toCode) continue; // 忽略自我循环

        let toMap = transitions.get(fromCode);
        if (!toMap) {
          toMap = new Map();
          transitions.set(fromCode, toMap);
        }

        let strength = toMap.get(toCode);
        if (!strength) {
          strength = {
            from: fromCode,
            to: toCode,
            count: 0,
            totalPreceding: errorCodeCounts.get(fromCode) || 0,
            totalFollowing: errorCodeCounts.get(toCode) || 0,
            typicalIntervalMs: 0,
          };
          toMap.set(toCode, strength);
        }

        strength.count++;
        // 更新典型时间间隔（加权平均）
        if (strength.typicalIntervalMs === 0) {
          strength.typicalIntervalMs = intervalMs;
        } else {
          strength.typicalIntervalMs = (strength.typicalIntervalMs * 0.7) + (intervalMs * 0.3);
        }
      }
    }
  }

  return transitions;
}

/**
 * 查找错误链
 */
export function findErrorChains(acks: HL7Ack[]): ErrorChain[] {
  const transitions = buildTransitionMatrix(acks);
  const chains: ErrorChain[] = [];

  for (const [fromCode, toMap] of transitions) {
    for (const [toCode, strength] of toMap) {
      // 计算链强度：后置错误跟随此前置错误的概率
      const followingRate = strength.count / strength.totalFollowing;

      // 因果关系判断：
      // 1. 转换强度较高（超过30%的后置错误出现在此前置错误之后）
      // 2. 时间间隔较短（典型小于1分钟）
      const isCausal = followingRate > 0.3 && strength.typicalIntervalMs < 60000;

      chains.push({
        precedingErrorCode: fromCode,
        followingErrorCode: toCode,
        cooccurrenceCount: strength.count,
        strength: followingRate,
        typicalIntervalMs: Math.round(strength.typicalIntervalMs),
        isCausal,
      });
    }
  }

  // 按强度降序排序
  chains.sort((a, b) => b.strength - a.strength);

  return chains;
}

/**
 * 推断根因
 */
export function inferRootCause(acks: HL7Ack[]): RootCause[] {
  const chains = findErrorChains(acks);
  const rootCauses: RootCause[] = [];

  // 构建错误码到描述的映射
  const errorDescriptions = new Map<string, string>();
  for (const ack of acks) {
    for (const err of ack.errors) {
      const code = getErrorKey(err);
      if (!errorDescriptions.has(code) && err.description) {
        errorDescriptions.set(code, err.description);
      }
    }
  }

  // 分析每个可能是根因的错误
  for (const chain of chains) {
    if (!chain.isCausal) continue;

    // 检查这个错误是否已经是其他错误的"果"
    const isRootIndicator = chains.filter(c =>
      c.precedingErrorCode === chain.followingErrorCode && c.strength > 0.2
    ).length < 2; // 如果很少有错误跟在它后面，说明它可能是根因

    if (isRootIndicator || chain.strength > 0.5) {
      const existing = rootCauses.find(r => r.errorCode === chain.precedingErrorCode);
      const description = errorDescriptions.get(chain.precedingErrorCode) || `错误码 ${chain.precedingErrorCode}`;

      if (existing) {
        if (!existing.causedErrors.includes(chain.followingErrorCode)) {
          existing.causedErrors.push(chain.followingErrorCode);
        }
        existing.affectedMessageCount += chain.cooccurrenceCount;
        existing.confidence = Math.min(0.95, existing.confidence + chain.strength * 0.1);
      } else {
        // 判断错误类型
        const errorType = inferErrorType(chain.precedingErrorCode);
        rootCauses.push({
          errorCode: chain.precedingErrorCode,
          description,
          causedErrors: [chain.followingErrorCode],
          confidence: Math.min(0.9, 0.5 + chain.strength * 0.4),
          affectedMessageCount: chain.cooccurrenceCount,
          errorType,
          suggestedDirection: generateSuggestedDirection(errorType),
        });
      }
    }
  }

  // 按置信度降序排序
  rootCauses.sort((a, b) => b.confidence - a.confidence);

  return rootCauses;
}

/**
 * 根据错误码推断错误类型
 */
function inferErrorType(errorCode: string): ErrorType {
  const prefix = errorCode.charAt(0);
  switch (prefix) {
    case '1':
      return ClassifierErrorType.DATA_ISSUE as unknown as ErrorType;
    case '2':
      return ClassifierErrorType.CONFIG_ISSUE as unknown as ErrorType;
    case '3':
      return ClassifierErrorType.NETWORK_ISSUE as unknown as ErrorType;
    case '4':
      return ClassifierErrorType.CONTRACT_ISSUE as unknown as ErrorType;
    default:
      return ClassifierErrorType.CONTRACT_ISSUE as unknown as ErrorType;
  }
}

/**
 * 生成建议排查方向
 */
function generateSuggestedDirection(errorType: ErrorType): string {
  const directions: Record<ErrorType, string> = {
    [ClassifierErrorType.DATA_ISSUE]: '优先排查数据来源系统（HIS/EMR），检查数据质量和格式规范',
    [ClassifierErrorType.CONFIG_ISSUE]: '检查中间件和目标系统的配置参数、映射表和版本信息',
    [ClassifierErrorType.NETWORK_ISSUE]: '检查网络连通性、防火墙设置和传输协议配置',
    [ClassifierErrorType.CONTRACT_ISSUE]: '核对HL7协议版本、消息格式和字段定义的双方一致性',
  };
  return directions[errorType] || '建议综合排查所有可能的环节';
}

/**
 * 改进归因结果
 */
export function improveAttribution(
  acks: HL7Ack[],
  base: ErrorAttribution[]
): EnhancedAttribution[] {
  const chains = findErrorChains(acks);
  const rootCauses = inferRootCause(acks);

  // 构建错误码到链入/链出计数的映射
  const chainInCount = new Map<string, number>();
  const chainOutCount = new Map<string, number>();

  for (const chain of chains) {
    chainOutCount.set(
      chain.precedingErrorCode,
      (chainOutCount.get(chain.precedingErrorCode) || 0) + 1
    );
    chainInCount.set(
      chain.followingErrorCode,
      (chainInCount.get(chain.followingErrorCode) || 0) + chain.cooccurrenceCount
    );
  }

  // 构建根因集合
  const rootCauseSet = new Set(rootCauses.map(r => r.errorCode));

  // 改进每个归因结果
  const improved: EnhancedAttribution[] = base.map(attr => {
    const primaryErrorCode = attr.relatedErrors[0]?.code || 'UNKNOWN';
    const isRoot = rootCauseSet.has(primaryErrorCode);
    const inCount = chainInCount.get(primaryErrorCode) || 0;
    const outCount = chainOutCount.get(primaryErrorCode) || 0;

    // 计算增强原因
    let enhancementReason = '';
    let improvedConfidence = attr.responsibility.confidence;

    if (isRoot) {
      const root = rootCauses.find(r => r.errorCode === primaryErrorCode);
      enhancementReason = `此错误被识别为根因（置信度${(root!.confidence * 100).toFixed(0)}%），建议优先排查。它可能导致: ${root!.causedErrors.join(', ')}`;
      improvedConfidence = Math.min(0.98, improvedConfidence + 0.2);
    } else if (inCount > 3) {
      enhancementReason = `此错误与${inCount}个其他错误存在时序关联，可能由前置错误传导导致`;
      improvedConfidence = Math.min(0.95, improvedConfidence + 0.1);
    } else if (outCount > 2) {
      enhancementReason = `此错误经常出现在其他错误之前（链出${outCount}次），可能是级联错误的上游`;
      improvedConfidence = Math.min(0.9, improvedConfidence + 0.05);
    } else {
      enhancementReason = '基于时序分析，未发现明显的错误链关系，维持原归因结果';
    }

    return {
      ...attr,
      isRootCause: isRoot,
      chainInCount: inCount,
      chainOutCount: outCount,
      enhancementReason,
      improvedConfidence,
    };
  });

  // 优先显示根因错误（按改进置信度排序）
  improved.sort((a, b) => {
    if (a.isRootCause !== b.isRootCause) {
      return a.isRootCause ? -1 : 1;
    }
    return b.improvedConfidence - a.improvedConfidence;
  });

  return improved;
}

/**
 * 增强归因（主入口函数）
 */
export function enhanceAttributions(
  acks: HL7Ack[],
  attributions: ErrorAttribution[]
): EnhancedAttribution[] {
  if (acks.length === 0 || attributions.length === 0) {
    const result: EnhancedAttribution[] = attributions.map(attr => ({
      ...attr,
      isRootCause: false,
      chainInCount: 0,
      chainOutCount: 0,
      enhancementReason: '数据不足，无法进行增强分析',
      improvedConfidence: attr.responsibility.confidence,
    }));
    return result;
  }

  return improveAttribution(acks, attributions);
}

/**
 * 生成错误链可视化数据（用于 ECharts）
 */
export function buildChainVisualizationData(chains: ErrorChain[], rootCauses: RootCause[]) {
  const nodes: Array<{
    name: string;
    value: number;
    category: 'root' | 'chain' | 'normal';
    itemStyle: { color: string };
  }> = [];

  const links: Array<{
    source: string;
    target: string;
    value: number;
    lineStyle: { width: number; opacity: number; color: string };
  }> = [];

  const rootSet = new Set(rootCauses.map(r => r.errorCode));

  // 添加根因节点
  for (const root of rootCauses) {
    nodes.push({
      name: root.errorCode,
      value: root.affectedMessageCount,
      category: 'root',
      itemStyle: { color: '#c23531' }, // 红色
    });
  }

  // 添加链节点和边
  for (const chain of chains) {
    if (!nodes.find(n => n.name === chain.precedingErrorCode)) {
      nodes.push({
        name: chain.precedingErrorCode,
        value: chain.cooccurrenceCount,
        category: rootSet.has(chain.precedingErrorCode) ? 'root' : 'chain',
        itemStyle: {
          color: rootSet.has(chain.precedingErrorCode) ? '#c23531' : '#2f4554',
        },
      });
    }

    if (!nodes.find(n => n.name === chain.followingErrorCode)) {
      nodes.push({
        name: chain.followingErrorCode,
        value: chain.cooccurrenceCount,
        category: 'chain',
        itemStyle: { color: '#61a0a8' },
      });
    }

    links.push({
      source: chain.precedingErrorCode,
      target: chain.followingErrorCode,
      value: chain.cooccurrenceCount,
      lineStyle: {
        width: Math.ceil(chain.strength * 5),
        opacity: chain.strength * 0.8,
        color: chain.isCausal ? '#c23531' : '#999',
      },
    });
  }

  return { nodes, links };
}