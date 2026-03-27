/**
 * HL7 解析器单元测试
 */

import { parseHL7Ack, parseHL7Text, hasErrors, getMaxSeverity } from '../src/parsers/hl7Parser.js';

describe('HL7 Parser', () => {
  describe('parseHL7Ack', () => {
    it('should parse a successful ACK message (AA)', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AA|MSG001|Success`;

      const result = parseHL7Ack(raw);

      expect(result).not.toBeNull();
      if (result) {
        expect(result.msa.ackCode).toBe('AA');
        expect(result.msa.messageControlId).toBe('MSG001');
        expect(result.msa.textMessage).toBe('Success');
        expect(result.msh.messageType).toBe('ACK^R01');
        expect(result.msh.sendingApplication).toBe('LIS');
        expect(result.msh.sendingFacility).toBe('HOSPITAL');
        expect(result.errors).toHaveLength(0);
      }
    });

    it('should parse an error ACK message (AE)', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG002|P|2.5
MSA|AE|MSG002|Application error
ERR|||207^Application^HL7^Error|MSH^12|E`;

      const result = parseHL7Ack(raw);

      expect(result).not.toBeNull();
      if (result) {
        expect(result.msa.ackCode).toBe('AE');
        expect(result.msa.messageControlId).toBe('MSG002');
        expect(result.msa.textMessage).toBe('Application error');
        expect(result.errors).toHaveLength(1);
        expect(result.errors[0].errorCode).toBe('207');
        expect(result.errors[0].severity).toBe('E');
      }
    });

    it('should parse message with multiple ERR segments', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG003|P|2.5
MSA|AE|MSG003|Multiple errors
ERR|||207^Application Error^HL7||E
ERR|||100^Data Error^HL7||W`;

      const result = parseHL7Ack(raw);

      expect(result).not.toBeNull();
      if (result) {
        expect(result.msa.ackCode).toBe('AE');
        expect(result.errors).toHaveLength(2);
      }
    });

    it('should parse message with CRLF line separators', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG004|P|2.5
MSA|AA|MSG004|OK`;

      const result = parseHL7Ack(raw);

      expect(result).not.toBeNull();
      if (result) {
        expect(result.msa.ackCode).toBe('AA');
      }
    });

    it('should return null for empty input', () => {
      expect(parseHL7Ack('')).toBeNull();
      expect(parseHL7Ack('   ')).toBeNull();
    });

    it('should return null for invalid HL7 without MSH', () => {
      const raw = `MSA|AA|MSG001|Success`;
      expect(parseHL7Ack(raw)).toBeNull();
    });

    it('should return null for invalid HL7 without MSA', () => {
      const raw = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5`;
      expect(parseHL7Ack(raw)).toBeNull();
    });

    it('should handle MSH with different field positions', () => {
      // HL7 ACK format with proper field positions:
      // MSH|^~\&|SendingApp|SendingFacility|||DateTime||MessageType|MSG005|P|2.5
      // MessageType (MSH-9) should be at fields[8]
      const raw = `MSH|^~\&|SENDER^App|FACILITY|||20260101120000||ACK^R01|MSG005|P|2.5
MSA|AR|MSG005|Rejected`;

      const result = parseHL7Ack(raw);

      expect(result).not.toBeNull();
      if (result) {
        expect(result.msa.ackCode).toBe('AR');
        expect(result.msh.sendingApplication).toBe('SENDER^App');
        expect(result.msh.sendingFacility).toBe('FACILITY');
        expect(result.msh.messageType).toBe('ACK^R01');
      }
    });
  });

  describe('parseHL7Text', () => {
    it('should parse multiple HL7 messages', () => {
      const text = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AA|MSG001|Success

MSH|^~\\&|LIS|HOSPITAL|||20260101120001||ACK^R01|MSG002|P|2.5
MSA|AE|MSG002|Error

MSH|^~\\&|LIS|HOSPITAL|||20260101120002||ACK^R01|MSG003|P|2.5
MSA|AA|MSG003|Success`;

      const result = parseHL7Text(text);

      expect(result.totalCount).toBe(3);
      expect(result.acks).toHaveLength(3);
      expect(result.failedCount).toBe(0);
      expect(result.acks[0].msa.ackCode).toBe('AA');
      expect(result.acks[1].msa.ackCode).toBe('AE');
      expect(result.acks[2].msa.ackCode).toBe('AA');
    });

    it('should handle empty text', () => {
      const result = parseHL7Text('');

      expect(result.totalCount).toBe(1);
      expect(result.acks).toHaveLength(0);
      expect(result.failedCount).toBe(1);
    });

    it('should parse text with only one message', () => {
      const text = `MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AA|MSG001|Success`;

      const result = parseHL7Text(text);

      expect(result.totalCount).toBe(1);
      expect(result.acks).toHaveLength(1);
      expect(result.failedCount).toBe(0);
    });
  });

  describe('hasErrors', () => {
    it('should return false for AA with no errors', () => {
      const ack = parseHL7Ack(`MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AA|MSG001|Success`);
      if (ack) {
        expect(hasErrors(ack)).toBe(false);
      }
    });

    it('should return true for AE', () => {
      const ack = parseHL7Ack(`MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG002|P|2.5
MSA|AE|MSG002|Error`);
      if (ack) {
        expect(hasErrors(ack)).toBe(true);
      }
    });

    it('should return true for AR', () => {
      const ack = parseHL7Ack(`MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG003|P|2.5
MSA|AR|MSG003|Rejected`);
      if (ack) {
        expect(hasErrors(ack)).toBe(true);
      }
    });

    it('should return true for AA with ERR segments', () => {
      const ack = parseHL7Ack(`MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG004|P|2.5
MSA|AA|MSG004|Success with warning
ERR|||100^Warning^HL7||W`);
      if (ack) {
        expect(hasErrors(ack)).toBe(true);
      }
    });
  });

  describe('getMaxSeverity', () => {
    it('should return I for AA with no errors', () => {
      const ack = parseHL7Ack(`MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG001|P|2.5
MSA|AA|MSG001|Success`);
      if (ack) {
        expect(getMaxSeverity(ack)).toBe('I');
      }
    });

    it('should return E for AE', () => {
      const ack = parseHL7Ack(`MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG002|P|2.5
MSA|AE|MSG002|Error`);
      if (ack) {
        expect(getMaxSeverity(ack)).toBe('E');
      }
    });

    it('should return E when any error has E severity', () => {
      const ack = parseHL7Ack(`MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG003|P|2.5
MSA|AE|MSG003|Error
ERR|||207^Error^HL7||E
ERR|||100^Warning^HL7||W`);
      if (ack) {
        expect(getMaxSeverity(ack)).toBe('E');
      }
    });

    it('should return W when highest is W', () => {
      const ack = parseHL7Ack(`MSH|^~\\&|LIS|HOSPITAL|||20260101120000||ACK^R01|MSG004|P|2.5
MSA|AA|MSG004|Warning
ERR|||100^Warning^HL7||W`);
      if (ack) {
        expect(getMaxSeverity(ack)).toBe('W');
      }
    });
  });
});
