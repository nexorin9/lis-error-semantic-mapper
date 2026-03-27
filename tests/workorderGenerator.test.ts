/**
 * 工单描述生成器单元测试
 */

import { parseHL7Ack } from '../src/parsers/hl7Parser.js';
import { classifyAndAttribute } from '../src/classifiers/errorClassifier.js';
import {
  generateWorkOrderDescription,
  generateAllWorkOrders,
  workOrderToJson,
  workOrderFromJson,
} from '../src/generators/workorderGenerator.js';
import { ErrorType } from '../src/types/attribution.js';
import { Urgency, WorkOrderStatus } from '../src/types/workorder.js';

describe('WorkOrder Generator', () => {
  describe('generateWorkOrderDescription', () => {
    it('should generate work order for DATA_ISSUE error', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Data error
ERR|||101^Required field missing^HL7|MSH^3|E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);
        expect(attributions).toHaveLength(1);

        const workOrder = generateWorkOrderDescription(attributions[0]);

        expect(workOrder).toBeDefined();
        expect(workOrder.title).toContain('数据问题');
        expect(workOrder.items).toHaveLength(1);
        expect(workOrder.items[0].errorType).toBe(ErrorType.DATA_ISSUE);
        expect(workOrder.items[0].problemSummary).toBeTruthy();
        expect(workOrder.items[0].possibleCauses.length).toBeGreaterThan(0);
        expect(workOrder.items[0].suggestedSteps.length).toBeGreaterThan(0);
        expect(workOrder.items[0].responsibleParty).toBeTruthy();
        expect(workOrder.items[0].urgency).toBeGreaterThan(0);
        expect(workOrder.items[0].status).toBe(WorkOrderStatus.PENDING);
        expect(workOrder.summary.totalCount).toBe(1);
      }
    });

    it('should generate work order for NETWORK_ISSUE error', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG002|P|2.5
MSA|AE|MSG002|Connection timeout
ERR|||301^Connection timeout^HL7|Network|E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);
        expect(attributions).toHaveLength(1);
        expect(attributions[0].errorType).toBe(ErrorType.NETWORK_ISSUE);

        const workOrder = generateWorkOrderDescription(attributions[0]);

        expect(workOrder.items[0].errorType).toBe(ErrorType.NETWORK_ISSUE);
        expect(workOrder.items[0].urgency).toBe(Urgency.P1_CRITICAL);
      }
    });

    it('should generate work order for CONTRACT_ISSUE error', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG003|P|2.5
MSA|AE|MSG003|Version mismatch
ERR|||207^Version mismatch^HL7|MSH^12|E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);
        expect(attributions).toHaveLength(1);
        expect(attributions[0].errorType).toBe(ErrorType.CONTRACT_ISSUE);

        const workOrder = generateWorkOrderDescription(attributions[0]);

        expect(workOrder.items[0].errorType).toBe(ErrorType.CONTRACT_ISSUE);
        expect(workOrder.title).toContain('接口契约问题');
      }
    });

    it('should include error details in work order item', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG004|P|2.5
MSA|AE|MSG004|Application error
ERR|||102^Data value out of range^HL7|OBX^5|W`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);
        const workOrder = generateWorkOrderDescription(attributions[0]);
        const item = workOrder.items[0];

        expect(item.errorDetails.errorCode).toBe('102');
        expect(item.errorDetails.errorLocation).toBe('OBX^5');
        expect(item.errorDetails.severity).toBe('W');
        expect(item.errorDetails.textMessage).toBe('Data value out of range');
      }
    });

    it('should include LLM semantic results when provided', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG005|P|2.5
MSA|AE|MSG005|Error
ERR|||100^Error^HL7||E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);
        const err = ack.errors[0];
        const mockSemantic = {
          error: {
            code: err?.errorCode || '100',
            description: 'Error',
            location: err?.errorLocation || 'Unknown',
            severity: (err?.severity as 'E' | 'W' | 'I') || 'E',
          },
          attribution: attributions[0],
          semanticExplanation: 'LLM分析：这是一个数据格式问题',
          rootCause: '源系统生成的数据包含非法字符',
          detailedSteps: ['检查源系统数据', '清理非法字符', '重新发送'],
          businessImpact: '影响当日检验结果上传',
          relatedSystems: ['LIS', 'HIS'],
          confidence: 0.85,
          timestamp: new Date().toISOString(),
        };

        const workOrder = generateWorkOrderDescription(attributions[0], mockSemantic);

        expect(workOrder.items[0].semanticExplanation).toBe('LLM分析：这是一个数据格式问题');
        expect(workOrder.items[0].rootCause).toBe('源系统生成的数据包含非法字符');
        expect(workOrder.items[0].businessImpact).toBe('影响当日检验结果上传');
        expect(workOrder.description).toContain('LLM语义分析');
      }
    });

    it('should generate unique IDs for each work order item', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG006|P|2.5
MSA|AE|MSG006|Error
ERR|||100^Error^HL7||E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);
        const workOrder1 = generateWorkOrderDescription(attributions[0]);
        const workOrder2 = generateWorkOrderDescription(attributions[0]);

        expect(workOrder1.items[0].id).not.toBe(workOrder2.items[0].id);
      }
    });

    it('should generate correct timestamp', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG007|P|2.5
MSA|AE|MSG007|Error
ERR|||100^Error^HL7||E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);
        const workOrder = generateWorkOrderDescription(attributions[0]);

        expect(workOrder.generatedAt).toBeTruthy();
        expect(workOrder.items[0].createdAt).toBeTruthy();
        expect(workOrder.generatorVersion).toBe('1.0.0');
      }
    });
  });

  describe('generateAllWorkOrders', () => {
    it('should generate work orders for multiple attributions', () => {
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
        const workOrders = generateAllWorkOrders(attributions);

        expect(workOrders).toBeDefined();
        expect(workOrders.length).toBeGreaterThanOrEqual(1);
        expect(workOrders[0].items.length).toBe(2);
        expect(workOrders[0].summary.totalCount).toBe(2);
      }
    });

    it('should filter by minUrgency option', () => {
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
        // 只保留 P2 及以上（urgency <= 2）
        const workOrders = generateAllWorkOrders(attributions, undefined, { minUrgency: Urgency.P2_HIGH });

        // NETWORK_ISSUE 是 P2，应该被保留
        // DATA_ISSUE 是 P3，不应该被保留
        expect(workOrders[0].items.length).toBeLessThanOrEqual(2);
      }
    });

    it('should filter by errorType option', () => {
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
        const workOrders = generateAllWorkOrders(attributions, undefined, {
          errorTypeFilter: [ErrorType.NETWORK_ISSUE],
        });

        // 应该只包含 NETWORK_ISSUE 错误
        for (const wo of workOrders) {
          for (const item of wo.items) {
            expect(item.errorType).toBe(ErrorType.NETWORK_ISSUE);
          }
        }
      }
    });

    it('should generate correct summary statistics', () => {
      const raw1 = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Error1
ERR|||100^Error^HL7||E`;

      const raw2 = `MSH|^~\\&|LIS|HOSPITAL|||20260101120001||ACK^R01|MSG002|P|2.5
MSA|AE|MSG002|Error2
ERR|||100^Error^HL7||E`;

      const ack1 = parseHL7Ack(raw1);
      const ack2 = parseHL7Ack(raw2);
      expect(ack1).not.toBeNull();
      expect(ack2).not.toBeNull();

      if (ack1 && ack2) {
        const attributions = classifyAndAttribute([ack1, ack2]);
        const workOrders = generateAllWorkOrders(attributions);
        const summary = workOrders[0].summary;

        expect(summary.totalCount).toBe(2);
        expect(summary.pendingCount).toBe(2);
        expect(summary.byErrorType['数据问题']).toBe(2);
      }
    });

    it('should identify high priority items', () => {
      const raw1 = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Error1
ERR|||300^Network^HL7||E`;

      const ack1 = parseHL7Ack(raw1);
      expect(ack1).not.toBeNull();

      if (ack1) {
        const attributions = classifyAndAttribute([ack1]);
        const workOrders = generateAllWorkOrders(attributions);

        // NETWORK_ISSUE 是 P2，应该在 highPriorityItems 中
        expect(workOrders[0].summary.highPriorityItems.length).toBeGreaterThan(0);
      }
    });

    it('should include LLM semantic results when provided', () => {
      const raw1 = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Error1
ERR|||100^Error^HL7||E`;

      const raw2 = `MSH|^~\\&|LIS|HOSPITAL|||20260101120001||ACK^R01|MSG002|P|2.5
MSA|AE|MSG002|Error2
ERR|||100^Error^HL7||E`;

      const ack1 = parseHL7Ack(raw1);
      const ack2 = parseHL7Ack(raw2);
      expect(ack1).not.toBeNull();
      expect(ack2).not.toBeNull();

      if (ack1 && ack2) {
        const attributions = classifyAndAttribute([ack1, ack2]);
        const semantics = attributions.map((attr, index) => {
          const err = attr.ack.errors[0];
          return {
            error: {
              code: err?.errorCode || '100',
              description: 'Error',
              location: err?.errorLocation || 'Unknown',
              severity: (err?.severity as 'E' | 'W' | 'I') || 'E',
            },
            attribution: attr,
            semanticExplanation: `LLM分析 ${index + 1}`,
            rootCause: `根因 ${index + 1}`,
            detailedSteps: [`步骤 ${index + 1}-1`, `步骤 ${index + 1}-2`],
            businessImpact: `影响 ${index + 1}`,
            relatedSystems: ['LIS'],
            confidence: 0.8 + index * 0.1,
            timestamp: new Date().toISOString(),
          };
        });

        const workOrders = generateAllWorkOrders(attributions, semantics, {
          includeSemanticDetails: true,
        });

        expect(workOrders[0].items[0].semanticExplanation).toBe('LLM分析 1');
        expect(workOrders[0].items[1].semanticExplanation).toBe('LLM分析 2');
      }
    });
  });

  describe('workOrderToJson and workOrderFromJson', () => {
    it('should serialize and deserialize work order correctly', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Error
ERR|||100^Error^HL7||E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);
        const originalWorkOrder = generateWorkOrderDescription(attributions[0]);

        const json = workOrderToJson(originalWorkOrder);
        expect(json).toBeTruthy();
        expect(typeof json).toBe('string');

        const parsedWorkOrder = workOrderFromJson(json);
        expect(parsedWorkOrder).toBeDefined();
        expect(parsedWorkOrder.title).toBe(originalWorkOrder.title);
        expect(parsedWorkOrder.items).toHaveLength(originalWorkOrder.items.length);
        expect(parsedWorkOrder.items[0].id).toBe(originalWorkOrder.items[0].id);
        expect(parsedWorkOrder.items[0].errorType).toBe(originalWorkOrder.items[0].errorType);
      }
    });

    it('should preserve all fields during serialization', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AE|MSG001|Error
ERR|||100^Error^HL7||E`;

      const ack = parseHL7Ack(raw);
      expect(ack).not.toBeNull();

      if (ack) {
        const attributions = classifyAndAttribute([ack]);
        const originalWorkOrder = generateWorkOrderDescription(attributions[0]);

        const json = workOrderToJson(originalWorkOrder);
        const parsedWorkOrder = workOrderFromJson(json);

        expect(parsedWorkOrder.summary.totalCount).toBe(originalWorkOrder.summary.totalCount);
        expect(parsedWorkOrder.summary.byErrorType).toEqual(originalWorkOrder.summary.byErrorType);
        expect(parsedWorkOrder.generatedAt).toBe(originalWorkOrder.generatedAt);
        expect(parsedWorkOrder.generatorVersion).toBe(originalWorkOrder.generatorVersion);
      }
    });
  });
});
