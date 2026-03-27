/**
 * 错误聚合分析模块单元测试
 */

import {
  aggregateByErrorCode,
  aggregateByTimeWindow,
  detectBurstPatterns,
  detectSilentGaps,
  analyzePatterns,
} from '../src/analyzers/errorAggregator';
import type { HL7Ack } from '../src/types/hl7';

/** 创建测试用 HL7Ack */
function createTestAck(
  errorCode: string,
  description: string,
  severity: string = 'E',
  timestamp?: Date,
): HL7Ack {
  const ts = timestamp?.toISOString().replace(/[-:T]/g, '').slice(0, 14) || '20240101120000';
  return {
    msa: {
      ackCode: 'AE',
      messageControlId: 'MSG001',
      textMessage: 'Error',
    },
    errors: [
      {
        errorCode,
        description,
        errorLocation: 'MSH-3',
        severity: severity as 'E' | 'W' | 'I',
      },
    ],
    msh: {
      messageType: 'ACK',
      sendingApplication: 'LIS',
      sendingFacility: 'LAB',
    },
    raw: `MSH|^~\\&|LIS|LAB|HIS|HOSP|${ts}||ACK||P|2.5\rMSA|AE|MSG001|Error`,
  };
}

describe('aggregateByErrorCode', () => {
  it('应该按错误码聚合错误', () => {
    const acks: HL7Ack[] = [
      createTestAck('E001', '数据格式错误'),
      createTestAck('E001', '数据格式错误'),
      createTestAck('E002', '版本不支持'),
      createTestAck('E003', '超时错误'),
    ];

    const result = aggregateByErrorCode(acks);

    expect(result.length).toBe(3);
    expect(result[0].errorCode).toBe('E001');
    expect(result[0].count).toBe(2);
    expect(result[0].percentage).toBe(50);
    expect(result[1].errorCode).toBe('E002');
    expect(result[1].count).toBe(1);
    expect(result[2].errorCode).toBe('E003');
    expect(result[2].count).toBe(1);
  });

  it('应该处理空数组', () => {
    const result = aggregateByErrorCode([]);
    expect(result.length).toBe(0);
  });

  it('应该统计严重程度分布', () => {
    const acks: HL7Ack[] = [
      createTestAck('E001', '错误1', 'E'),
      createTestAck('E001', '错误2', 'W'),
      createTestAck('E001', '错误3', 'E'),
    ];

    const result = aggregateByErrorCode(acks);

    expect(result[0].severityDistribution['E']).toBe(2);
    expect(result[0].severityDistribution['W']).toBe(1);
  });

  it('应该按数量降序排序', () => {
    const acks: HL7Ack[] = [
      createTestAck('E003', '错误3'),
      createTestAck('E001', '错误1'),
      createTestAck('E001', '错误1'),
      createTestAck('E002', '错误2'),
      createTestAck('E002', '错误2'),
      createTestAck('E002', '错误2'),
    ];

    const result = aggregateByErrorCode(acks);

    expect(result[0].errorCode).toBe('E002');
    expect(result[0].count).toBe(3);
    expect(result[1].errorCode).toBe('E001');
    expect(result[1].count).toBe(2);
    expect(result[2].errorCode).toBe('E003');
    expect(result[2].count).toBe(1);
  });

  it('应该正确计算百分比', () => {
    const acks: HL7Ack[] = [
      createTestAck('E001', '错误1'),
      createTestAck('E002', '错误2'),
      createTestAck('E002', '错误3'),
      createTestAck('E003', '错误4'),
    ];

    const result = aggregateByErrorCode(acks);

    expect(result[0].percentage).toBe(50); // E002: 2/4
    expect(result[1].percentage).toBe(25); // E001: 1/4
    expect(result[2].percentage).toBe(25); // E003: 1/4
  });
});

describe('aggregateByTimeWindow', () => {
  it('应该按时间窗口聚合错误', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck('E001', '错误1', 'E', new Date(now.getTime())),
      createTestAck('E002', '错误2', 'E', new Date(now.getTime() + 30000)), // 30秒后
      createTestAck('E001', '错误3', 'E', new Date(now.getTime() + 90000)), // 90秒后 - 新窗口
    ];

    const result = aggregateByTimeWindow(acks, 60000); // 1分钟窗口

    expect(result.length).toBe(2); // 两个窗口
    expect(result[0].count).toBe(2);
    expect(result[1].count).toBe(1);
  });

  it('应该处理空数组', () => {
    const result = aggregateByTimeWindow([], 60000);
    expect(result.length).toBe(0);
  });

  it('应该包含错误码分布', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck('E001', '错误1', 'E', new Date(now.getTime())),
      createTestAck('E002', '错误2', 'E', new Date(now.getTime() + 30000)),
    ];

    const result = aggregateByTimeWindow(acks, 60000);

    expect(result[0].errorCodeDistribution['E001']).toBe(1);
    expect(result[0].errorCodeDistribution['E002']).toBe(1);
  });
});

describe('detectBurstPatterns', () => {
  it('应该检测爆发模式', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck('E001', '错误1', 'E', new Date(now.getTime())),
      createTestAck('E001', '错误2', 'E', new Date(now.getTime() + 500)), // 0.5秒后
      createTestAck('E002', '错误3', 'E', new Date(now.getTime() + 1000)), // 1秒后
      createTestAck('E001', '错误4', 'E', new Date(now.getTime() + 1500)), // 1.5秒后
      createTestAck('E003', '错误5', 'E', new Date(now.getTime() + 2000)), // 2秒后 - 爆发结束
      createTestAck('E004', '错误6', 'E', new Date(now.getTime() + 60000)), // 60秒后 - 不算爆发
    ];

    const result = detectBurstPatterns(acks, 5);

    expect(result.length).toBeGreaterThan(0);
    expect(result[0].errorCount).toBe(5);
  });

  it('应该处理错误数量少于阈值的情况', () => {
    const acks: HL7Ack[] = [
      createTestAck('E001', '错误1'),
      createTestAck('E001', '错误2'),
    ];

    const result = detectBurstPatterns(acks, 5);
    expect(result.length).toBe(0);
  });

  it('应该识别异常爆发', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck('E001', '错误1', 'E', new Date(now.getTime())),
      createTestAck('E001', '错误2', 'E', new Date(now.getTime() + 100)),
      createTestAck('E002', '错误3', 'E', new Date(now.getTime() + 200)),
      createTestAck('E001', '错误4', 'E', new Date(now.getTime() + 300)),
      createTestAck('E003', '错误5', 'E', new Date(now.getTime() + 400)),
    ];

    const result = detectBurstPatterns(acks, 5);

    expect(result.length).toBeGreaterThan(0);
    expect(result[0].isAnomalous).toBe(true); // 小于1秒平均间隔为异常
  });
});

describe('detectSilentGaps', () => {
  it('应该检测沉默期', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck('E001', '错误1', 'E', new Date(now.getTime())),
      createTestAck('E002', '错误2', 'E', new Date(now.getTime() + 1000)), // 1秒后
      // 90秒沉默期
      createTestAck('E003', '错误3', 'E', new Date(now.getTime() + 91000)), // 91秒后
      createTestAck('E004', '错误4', 'E', new Date(now.getTime() + 92000)), // 92秒后
    ];

    const result = detectSilentGaps(acks, 60000); // 60秒阈值

    expect(result.length).toBe(1);
    expect(result[0].durationMs).toBeGreaterThanOrEqual(60000);
    expect(result[0].lastErrorBefore).toBe(acks[1]);
    expect(result[0].firstErrorAfter).toBe(acks[2]);
  });

  it('应该处理空数组', () => {
    const result = detectSilentGaps([], 60000);
    expect(result.length).toBe(0);
  });

  it('应该处理少于2个错误的情况', () => {
    const acks: HL7Ack[] = [createTestAck('E001', '错误1')];
    const result = detectSilentGaps(acks, 60000);
    expect(result.length).toBe(0);
  });

  it('应该正确计算沉默持续时间', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck('E001', '错误1', 'E', new Date(now.getTime())),
      createTestAck('E002', '错误2', 'E', new Date(now.getTime() + 120000)), // 2分钟后
    ];

    const result = detectSilentGaps(acks, 60000);

    expect(result.length).toBe(1);
    expect(result[0].durationMs).toBe(120000);
  });
});

describe('analyzePatterns', () => {
  it('应该返回完整的分析结果', () => {
    const acks: HL7Ack[] = [
      createTestAck('E001', '数据格式错误'),
      createTestAck('E001', '数据格式错误'),
      createTestAck('E002', '版本不支持'),
    ];

    const result = analyzePatterns(acks);

    expect(result.aggregatedByCode.length).toBe(2);
    expect(result.summary.totalErrors).toBe(3);
    expect(result.summary.uniqueErrorCodes).toBe(2);
    expect(result.summary.averageErrorRate).toBeGreaterThanOrEqual(0);
  });

  it('应该处理空数组', () => {
    const result = analyzePatterns([]);

    expect(result.aggregatedByCode.length).toBe(0);
    expect(result.aggregatedByTimeWindow.length).toBe(0);
    expect(result.burstPatterns.length).toBe(0);
    expect(result.silentGaps.length).toBe(0);
    expect(result.summary.totalErrors).toBe(0);
  });

  it('应该计算正确的统计摘要', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck('E001', '错误1', 'E', new Date(now.getTime())),
      createTestAck('E002', '错误2', 'E', new Date(now.getTime() + 1000)),
      createTestAck('E001', '错误3', 'E', new Date(now.getTime() + 2000)),
    ];

    const result = analyzePatterns(acks);

    expect(result.summary.totalErrors).toBe(3);
    expect(result.summary.uniqueErrorCodes).toBe(2);
    expect(result.summary.timeRangeMs).toBeGreaterThan(0);
    expect(result.summary.averageErrorRate).toBeGreaterThan(0);
  });
});
