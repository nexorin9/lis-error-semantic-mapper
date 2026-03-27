/**
 * 错误分类与责任归因单元测试
 */

import { parseHL7Ack } from '../src/parsers/hl7Parser.js';
import {
  classifyErrorType,
  classifyAndAttribute,
  generateAttributionSummary,
  ErrorType,
} from '../src/classifiers/errorClassifier.js';

describe('Error Classifier', () => {
  describe('classifyErrorType', () => {
    it('should classify error code 100 series as DATA_ISSUE', () => {
      expect(classifyErrorType('100')).toBe(ErrorType.DATA_ISSUE);
      expect(classifyErrorType('101')).toBe(ErrorType.DATA_ISSUE);
      expect(classifyErrorType('102')).toBe(ErrorType.DATA_ISSUE);
    });

    it('should classify error code 200 series as CONFIG_ISSUE', () => {
      expect(classifyErrorType('200')).toBe(ErrorType.CONFIG_ISSUE);
      expect(classifyErrorType('201')).toBe(ErrorType.CONFIG_ISSUE);
      expect(classifyErrorType('202')).toBe(ErrorType.CONFIG_ISSUE);
    });

    it('should classify error code 300 series as NETWORK_ISSUE', () => {
      expect(classifyErrorType('300')).toBe(ErrorType.NETWORK_ISSUE);
      expect(classifyErrorType('301')).toBe(ErrorType.NETWORK_ISSUE);
      expect(classifyErrorType('302')).toBe(ErrorType.NETWORK_ISSUE);
    });

    it('should classify error code 400 series as CONTRACT_ISSUE', () => {
      expect(classifyErrorType('400')).toBe(ErrorType.CONTRACT_ISSUE);
      expect(classifyErrorType('401')).toBe(ErrorType.CONTRACT_ISSUE);
      expect(classifyErrorType('402')).toBe(ErrorType.CONTRACT_ISSUE);
    });

    it('should classify specific known codes correctly', () => {
      expect(classifyErrorType('207')).toBe(ErrorType.CONTRACT_ISSUE); // 版本不匹配
      expect(classifyErrorType('103')).toBe(ErrorType.DATA_ISSUE); // 数据值域错误
      expect(classifyErrorType('303')).toBe(ErrorType.NETWORK_ISSUE); // DNS解析失败
    });

    it('should default to CONTRACT_ISSUE for unknown codes', () => {
      expect(classifyErrorType('999')).toBe(ErrorType.CONTRACT_ISSUE);
      expect(classifyErrorType('500')).toBe(ErrorType.CONTRACT_ISSUE);
    });
  });

  describe('classifyAndAttribute', () => {
    it('should process ACK with data error', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Data error
ERR|||101^Required field missing^HL7|MSH^3|E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);

        expect(attributions).toHaveLength(1);
        expect(attributions[0].errorType).toBe(ErrorType.DATA_ISSUE);
        expect(attributions[0].responsibility).toBeDefined();
        expect(attributions[0].reason).toContain('数据问题');
        expect(attributions[0].suggestedSteps).toHaveLength(5);
        expect(attributions[0].urgency).toBeLessThanOrEqual(2);
      }
    });

    it('should process ACK with network error', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG002|P|2.5
MSA|AE|MSG002|Connection timeout
ERR|||301^Connection timeout^HL7|Network|E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);

        expect(attributions).toHaveLength(1);
        expect(attributions[0].errorType).toBe(ErrorType.NETWORK_ISSUE);
        expect(attributions[0].responsibility.type).toBe('网络');
        expect(attributions[0].urgency).toBe(1); // 网络问题最高优先级
      }
    });

    it('should process ACK with multiple errors', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG003|P|2.5
MSA|AE|MSG003|Multiple errors
ERR|||100^Data error^HL7||E
ERR|||200^Config error^HL7||W`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);

        expect(attributions).toHaveLength(2);
        // 应该按紧急程度排序（E 在前）
        expect(attributions[0].relatedErrors[0].severity).toBe('E');
      }
    });

    it('should process ACK without ERR segments but with AE code', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG004|P|2.5
MSA|AE|MSG004|Application error`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);

        expect(attributions).toHaveLength(1);
        expect(attributions[0].relatedErrors[0].code).toBe('999');
      }
    });

    it('should process multiple ACKs', () => {
      const raw1 = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Error1
ERR|||100^Error^HL7||E`;

      const raw2 = `MSH|^~\\&|LIS|HOSPITAL|||20260101120001||ACK^R01|MSG002|P|2.5
MSA|AE|MSG002|Error2
ERR|||300^Network^HL7||E`;

      const ack1 = parseHL7Ack(raw1);
      const ack2 = parseHL7Ack(raw2);

      expect(ack1).not.toBeNull();
      expect(ack2).not.toBeNull();

      if (ack1 && ack2) {
        const attributions = classifyAndAttribute([ack1, ack2]);

        expect(attributions).toHaveLength(2);
        // 网络问题应该排在前（优先级更高）
        expect(attributions[0].errorType).toBe(ErrorType.NETWORK_ISSUE);
      }
    });

    it('should handle LIS sending application in context', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Error
ERR|||100^Error^HL7||E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);

        expect(attributions).toHaveLength(1);
        // LIS 发送时，责任方应该偏向 LIS
        expect(attributions[0].responsibility.confidence).toBeGreaterThan(0.7);
      }
    });
  });

  describe('generateAttributionSummary', () => {
    it('should generate correct summary statistics', () => {
      const raw1 = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Error1
ERR|||100^Error^HL7||E`;

      const raw2 = `MSH|^~\\&|LIS|HOSPITAL|||20260101120001||ACK^R01|MSG002|P|2.5
MSA|AE|MSG002|Error2
ERR|||300^Network^HL7||E`;

      const raw3 = `MSH|^~\\&|LIS|HOSPITAL|||20260101120002||ACK^R01|MSG003|P|2.5
MSA|AE|MSG003|Error3
ERR|||200^Config^HL7||E`;

      const ack1 = parseHL7Ack(raw1);
      const ack2 = parseHL7Ack(raw2);
      const ack3 = parseHL7Ack(raw3);

      expect(ack1).not.toBeNull();
      expect(ack2).not.toBeNull();
      expect(ack3).not.toBeNull();

      if (ack1 && ack2 && ack3) {
        const attributions = classifyAndAttribute([ack1, ack2, ack3]);
        const summary = generateAttributionSummary(attributions);

        expect(summary.totalErrors).toBe(3);
        expect(summary.byErrorType[ErrorType.DATA_ISSUE]).toBe(1);
        expect(summary.byErrorType[ErrorType.NETWORK_ISSUE]).toBe(1);
        expect(summary.byErrorType[ErrorType.CONFIG_ISSUE]).toBe(1);
        expect(summary.highPriorityCount).toBe(3); // 所有都是 E 级
      }
    });

    it('should count responsibility distribution', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Error
ERR|||100^Error^HL7||E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);
        const summary = generateAttributionSummary(attributions);

        expect(Object.keys(summary.byResponsibility).length).toBeGreaterThan(0);
        expect(summary.byResponsibility[attributions[0].responsibility.name]).toBe(1);
      }
    });
  });

  describe('error type descriptions', () => {
    it('should include correct error type in reason', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Version mismatch
ERR|||207^Version mismatch^HL7|MSH^12|E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);

        expect(attributions[0].reason).toContain('契约问题');
        expect(attributions[0].suggestedSteps.length).toBeGreaterThan(0);
      }
    });
  });
});
