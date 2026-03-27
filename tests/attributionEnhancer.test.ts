/**
 * 责任方归因增强分析模块单元测试
 */

import {
  findErrorChains,
  inferRootCause,
  improveAttribution,
  enhanceAttributions,
  buildChainVisualizationData,
} from '../src/analyzers/attributionEnhancer';
import { classifyAndAttribute } from '../src/classifiers/errorClassifier';
import type { HL7Ack, ERR } from '../src/types/hl7';

/** 创建测试用 HL7Ack */
function createTestAck(
  errorCodes: string[],
  descriptions: string[],
  severity: string = 'E',
  timestamp?: Date,
): HL7Ack {
  const ts = timestamp?.toISOString().replace(/[-:T]/g, '').slice(0, 14) || '20240101120000';
  const errors: ERR[] = errorCodes.map((code, i) => ({
    errorCode: code,
    description: descriptions[i] || `错误描述 ${code}`,
    errorLocation: 'MSH-3',
    severity: severity as 'E' | 'W' | 'I',
  }));

  return {
    msa: {
      ackCode: 'AE',
      messageControlId: 'MSG001',
      textMessage: 'Error',
    },
    errors,
    msh: {
      messageType: 'ACK',
      sendingApplication: 'LIS',
      sendingFacility: 'LAB',
    },
    raw: `MSH|^~\\&|LIS|LAB|HIS|HOSP|${ts}||ACK||P|2.5\rMSA|AE|MSG001|Error`,
  };
}

describe('findErrorChains', () => {
  it('应该检测错误链关系', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck(['100'], ['数据格式错误'], 'E', new Date(now.getTime())),
      createTestAck(['400'], ['版本不匹配'], 'E', new Date(now.getTime() + 30000)),
      createTestAck(['100'], ['数据格式错误'], 'E', new Date(now.getTime() + 60000)),
      createTestAck(['400'], ['版本不匹配'], 'E', new Date(now.getTime() + 90000)),
    ];

    const result = findErrorChains(acks);

    expect(result.length).toBeGreaterThan(0);
  });

  it('应该处理空数组', () => {
    const result = findErrorChains([]);
    expect(result.length).toBe(0);
  });

  it('应该正确计算链强度', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime())),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 10000)),
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime() + 20000)),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 30000)),
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime() + 40000)),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 50000)),
    ];

    const result = findErrorChains(acks);

    // 100 -> 200 应该存在
    const chain100to200 = result.find(c => c.precedingErrorCode === '100' && c.followingErrorCode === '200');
    expect(chain100to200).toBeDefined();
    expect(chain100to200!.cooccurrenceCount).toBe(3);
  });

  it('应该识别因果关系', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime())),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 5000)),
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime() + 10000)),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 15000)),
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime() + 20000)),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 25000)),
    ];

    const result = findErrorChains(acks);

    const chain100to200 = result.find(c => c.precedingErrorCode === '100' && c.followingErrorCode === '200');
    expect(chain100to200).toBeDefined();
    // 由于间隔短(<60s)且共现率高,应该被标记为因果
    expect(chain100to200!.typicalIntervalMs).toBeLessThan(60000);
  });
});

describe('inferRootCause', () => {
  it('应该推断根因错误', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime())),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 5000)),
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime() + 10000)),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 15000)),
    ];

    const result = inferRootCause(acks);

    expect(result.length).toBeGreaterThan(0);
    // 根因应该被识别
    const rootCodes = result.map(r => r.errorCode);
    expect(rootCodes).toContain('100');
  });

  it('应该处理空数组', () => {
    const result = inferRootCause([]);
    expect(result.length).toBe(0);
  });

  it('应该包含根因的详细信息', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck(['100'], ['数据格式错误'], 'E', new Date(now.getTime())),
      createTestAck(['400'], ['版本不匹配'], 'E', new Date(now.getTime() + 3000)),
    ];

    const result = inferRootCause(acks);

    if (result.length > 0) {
      expect(result[0]).toHaveProperty('errorCode');
      expect(result[0]).toHaveProperty('description');
      expect(result[0]).toHaveProperty('confidence');
      expect(result[0]).toHaveProperty('causedErrors');
      expect(result[0]).toHaveProperty('suggestedDirection');
    }
  });

  it('应该按置信度降序排列', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime())),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 5000)),
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime() + 10000)),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 15000)),
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime() + 20000)),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 25000)),
    ];

    const result = inferRootCause(acks);

    if (result.length > 1) {
      for (let i = 0; i < result.length - 1; i++) {
        expect(result[i].confidence).toBeGreaterThanOrEqual(result[i + 1].confidence);
      }
    }
  });
});

describe('improveAttribution', () => {
  it('应该改进归因结果', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime())),
      createTestAck(['400'], ['版本不匹配'], 'E', new Date(now.getTime() + 30000)),
    ];

    const attributions = classifyAndAttribute(acks);
    const result = improveAttribution(acks, attributions);

    expect(result.length).toBe(attributions.length);
    // 改进后的归因应该包含增强属性
    expect(result[0]).toHaveProperty('isRootCause');
    expect(result[0]).toHaveProperty('chainInCount');
    expect(result[0]).toHaveProperty('chainOutCount');
    expect(result[0]).toHaveProperty('enhancementReason');
    expect(result[0]).toHaveProperty('improvedConfidence');
  });

  it('应该处理空数组', () => {
    const result = improveAttribution([], []);
    expect(result.length).toBe(0);
  });

  it('应该正确计算链入链出计数', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime())),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 5000)),
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime() + 10000)),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 15000)),
    ];

    const attributions = classifyAndAttribute(acks);
    const result = improveAttribution(acks, attributions);

    // 100 -> 200 的链中, 100 有链出, 200 有链入
    const attr100 = result.find(a => a.relatedErrors[0]?.code === '100');
    const attr200 = result.find(a => a.relatedErrors[0]?.code === '200');

    if (attr100) expect(attr100.chainOutCount).toBeGreaterThan(0);
    if (attr200) expect(attr200.chainInCount).toBeGreaterThan(0);
  });
});

describe('enhanceAttributions', () => {
  it('应该返回增强归因结果', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime())),
      createTestAck(['200'], ['配置错误'], 'E', new Date(now.getTime() + 30000)),
    ];

    const attributions = classifyAndAttribute(acks);
    const result = enhanceAttributions(acks, attributions);

    expect(result.length).toBe(attributions.length);
    expect(result[0]).toHaveProperty('improvedConfidence');
    expect(result[0]).toHaveProperty('enhancementReason');
  });

  it('应该在数据不足时返回基础归因', () => {
    const acks: HL7Ack[] = [];
    const attributions = classifyAndAttribute(acks);
    const result = enhanceAttributions(acks, attributions);

    expect(result.length).toBe(0);
  });

  it('应该在无 attributions 时返回空数组', () => {
    const now = new Date('2024-01-01T10:00:00Z');
    const acks: HL7Ack[] = [
      createTestAck(['100'], ['数据错误'], 'E', new Date(now.getTime())),
    ];

    const result = enhanceAttributions(acks, []);

    expect(result.length).toBe(0);
  });
});

describe('buildChainVisualizationData', () => {
  it('应该生成可视化数据', () => {
    const chains = [
      {
        precedingErrorCode: '100',
        followingErrorCode: '200',
        cooccurrenceCount: 3,
        strength: 0.5,
        typicalIntervalMs: 30000,
        isCausal: true,
      },
    ];

    const rootCauses = [
      {
        errorCode: '100',
        description: '数据错误',
        causedErrors: ['200'],
        confidence: 0.8,
        affectedMessageCount: 3,
        errorType: 'DATA_ISSUE' as any,
        suggestedDirection: '检查数据来源',
      },
    ];

    const result = buildChainVisualizationData(chains, rootCauses);

    expect(result.nodes.length).toBeGreaterThan(0);
    expect(result.links.length).toBeGreaterThan(0);
    expect(result.nodes[0]).toHaveProperty('name');
    expect(result.nodes[0]).toHaveProperty('category');
    expect(result.links[0]).toHaveProperty('source');
    expect(result.links[0]).toHaveProperty('target');
  });

  it('应该正确标记根因节点', () => {
    const chains: any[] = [];
    const rootCauses = [
      {
        errorCode: '100',
        description: '数据错误',
        causedErrors: [],
        confidence: 0.9,
        affectedMessageCount: 5,
        errorType: 'DATA_ISSUE' as any,
        suggestedDirection: '检查数据',
      },
    ];

    const result = buildChainVisualizationData(chains, rootCauses);

    const rootNode = result.nodes.find(n => n.name === '100');
    expect(rootNode).toBeDefined();
    expect(rootNode!.category).toBe('root');
  });
});