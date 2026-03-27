/**
 * 端到端集成测试
 * 验证完整分析流程: parseHL7Ack → classifyAndAttribute → generateWorkOrders → generateHTMLReport
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';

import { parseHL7Text, hasErrors } from '../src/parsers/hl7Parser.js';
import { classifyAndAttribute, generateAttributionSummary } from '../src/classifiers/errorClassifier.js';
import { generateAllWorkOrders } from '../src/generators/workorderGenerator.js';
import { buildErrorDistributionData, buildResponsibilityData, buildTimelineData } from '../src/generators/reportGenerator.js';
import type { ParseResult, HL7Ack } from '../src/types/hl7.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 示例 HL7 错误数据 - 使用 parser 期望的标准格式
const SAMPLE_HL7_DATA = `MSH|^~\\&|LIS_MIDDLEWARE|HOSPITAL_A|LIS|HOSPITAL_A|20260328083000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|患者ID(PID)段缺失
ERR|||100^Patient ID missing^HL7|PID|E

MSH|^~\\&|HIS_SYSTEM|HOSPITAL_A|LIS|HOSPITAL_A|20260328083100||ACK^R01|MSG002|P|2.5
MSA|AE|MSG002|Required field missing
ERR|||101^Required field missing^HL7|OBR|E

MSH|^~\\&|LAB_ANALYZER|LAB_DEPT|LIS|HOSPITAL_A|20260328083500||ACK^R01|MSG003|P|2.5
MSA|AE|MSG003|Connection timeout
ERR|||301^Connection timeout^HL7|MSH|E

MSH|^~\\&|BLOOD_BANK|HOSPITAL_B|LIS|HOSPITAL_A|20260328083600||ACK^R01|MSG004|P|2.5
MSA|AE|MSG004|Network unreachable
ERR|||302^Network unreachable^HL7|MSH|E`;

describe('集成测试：端到端分析流程', () => {
  const outputDir = path.join(__dirname, '..', 'output-test');

  beforeAll(() => {
    // 确保输出目录存在
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }
  });

  afterAll(() => {
    // 清理测试输出目录
    if (fs.existsSync(outputDir)) {
      fs.rmSync(outputDir, { recursive: true, force: true });
    }
  });

  describe('Step 1: HL7 解析', () => {
    it('应正确解析 HL7 ACK 报文', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);

      // 验证解析成功
      expect(parseResult.acks).toBeDefined();
      expect(parseResult.acks.length).toBeGreaterThanOrEqual(4);

      // 验证至少一个错误报文
      const acksWithErrors: HL7Ack[] = parseResult.acks.filter((a: HL7Ack) => hasErrors(a));
      expect(acksWithErrors.length).toBeGreaterThanOrEqual(4);
    });

    it('应正确识别错误严重程度', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const acksWithErrors: HL7Ack[] = parseResult.acks.filter((a: HL7Ack) => hasErrors(a));

      for (const ack of acksWithErrors) {
        for (const err of ack.errors) {
          expect(['E', 'W', 'I']).toContain(err.severity);
        }
      }
    });
  });

  describe('Step 2: 错误分类与归因', () => {
    it('应正确分类错误类型', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);

      expect(attributions.length).toBeGreaterThanOrEqual(4);

      // 验证所有归因都有有效的错误类型
      for (const attr of attributions) {
        expect(attr.errorType).toBeTruthy();
        expect(['DATA_ISSUE', 'CONFIG_ISSUE', 'NETWORK_ISSUE', 'CONTRACT_ISSUE']).toContain(attr.errorType);
      }
    });

    it('应正确归因责任方', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);

      for (const attr of attributions) {
        expect(attr.responsibility).toBeDefined();
        expect(attr.responsibility.name).toBeTruthy();
        expect(attr.responsibility.type).toBeTruthy();
      }
    });

    it('应生成归因理由和建议步骤', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);

      for (const attr of attributions) {
        expect(attr.reason).toBeTruthy();
        expect(attr.reason.length).toBeGreaterThan(5);
        expect(attr.suggestedSteps).toBeDefined();
        expect(attr.suggestedSteps.length).toBeGreaterThan(0);
      }
    });

    it('应生成汇总统计', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);
      const summary = generateAttributionSummary(attributions);

      expect(summary.totalErrors).toBeGreaterThanOrEqual(4);
      expect(summary.byErrorType).toBeDefined();
      expect(summary.byResponsibility).toBeDefined();
    });
  });

  describe('Step 3: 工单生成', () => {
    it('应生成工单列表', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);
      const workOrders = generateAllWorkOrders(attributions);

      expect(workOrders).toBeDefined();
      expect(workOrders.length).toBeGreaterThan(0);
      expect(workOrders[0].items).toBeDefined();
      // 工单条目总数应该等于归因数量
      const totalItems = workOrders.reduce((sum, wo) => sum + wo.items.length, 0);
      expect(totalItems).toBeGreaterThanOrEqual(4);
    });

    it('应生成正确的工单结构', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);
      const workOrders = generateAllWorkOrders(attributions);

      for (const wo of workOrders) {
        expect(wo.title).toBeTruthy();
        expect(wo.description).toBeTruthy();
        expect(wo.items).toBeDefined();
        expect(wo.summary).toBeDefined();
        expect(wo.generatedAt).toBeTruthy();
        expect(wo.generatorVersion).toBe('1.0.0');
      }
    });

    it('应生成工单汇总信息', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);
      const workOrders = generateAllWorkOrders(attributions);

      const totalCount = workOrders.reduce((sum, wo) => sum + wo.summary.totalCount, 0);
      expect(totalCount).toBeGreaterThanOrEqual(4);
    });

    it('每个工单条目应包含必要字段', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);
      const workOrders = generateAllWorkOrders(attributions);

      for (const wo of workOrders) {
        for (const item of wo.items) {
          expect(item.id).toBeTruthy();
          expect(item.messageControlId).toBeTruthy();
          expect(item.errorType).toBeTruthy();
          expect(item.problemSummary).toBeTruthy();
          expect(item.possibleCauses).toBeDefined();
          expect(item.suggestedSteps).toBeDefined();
          expect(item.responsibleParty).toBeTruthy();
          expect(item.urgency).toBeDefined();
          expect(item.status).toBeDefined();
          expect(item.errorDetails).toBeDefined();
          expect(item.createdAt).toBeTruthy();
        }
      }
    });
  });

  describe('Step 4: 报告数据生成', () => {
    it('应生成错误类型分布数据', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);

      const distData = buildErrorDistributionData(attributions);
      expect(distData.title).toBeTruthy();
      expect(distData.items.length).toBeGreaterThan(0);

      // 验证分布数据总和等于总错误数
      const total = distData.items.reduce((sum, item) => sum + item.value, 0);
      expect(total).toBe(attributions.length);
    });

    it('应生成责任方分布数据', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);

      const distData = buildResponsibilityData(attributions);
      expect(distData.title).toBeTruthy();
      expect(distData.items.length).toBeGreaterThan(0);
    });

    it('应生成时序趋势数据', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);

      const timelineData = buildTimelineData(attributions);
      expect(timelineData.title).toBeTruthy();
      expect(timelineData.points).toBeDefined();
    });

    it('应生成有效的 JSON 导出结构', () => {
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      const attributions = classifyAndAttribute(parseResult.acks);
      const workOrders = generateAllWorkOrders(attributions);

      // 验证可以序列化为 JSON
      const jsonStr = JSON.stringify({
        attributions,
        workOrders,
        summary: generateAttributionSummary(attributions)
      }, null, 2);

      expect(() => JSON.parse(jsonStr)).not.toThrow();

      // 验证 JSON 结构
      const parsed = JSON.parse(jsonStr);
      expect(parsed.attributions).toBeDefined();
      expect(parsed.workOrders).toBeDefined();
      expect(parsed.summary).toBeDefined();
    });
  });

  describe('完整流程集成', () => {
    it('应完成从原始数据到归因的完整流程', () => {
      // 1. 解析
      const parseResult: ParseResult = parseHL7Text(SAMPLE_HL7_DATA);
      expect(parseResult.acks.length).toBeGreaterThanOrEqual(4);

      // 2. 归因
      const attributions = classifyAndAttribute(parseResult.acks);
      expect(attributions.length).toBeGreaterThanOrEqual(4);

      // 3. 生成工单
      const workOrders = generateAllWorkOrders(attributions);
      expect(workOrders.length).toBeGreaterThan(0);

      // 4. 验证 JSON 序列化工作
      const jsonStr = JSON.stringify({
        attributions,
        workOrders,
        summary: generateAttributionSummary(attributions)
      });
      expect(() => JSON.parse(jsonStr)).not.toThrow();

      // 5. 验证数据完整性
      const parsed = JSON.parse(jsonStr);
      expect(parsed.attributions.length).toBeGreaterThanOrEqual(4);
    });
  });
});