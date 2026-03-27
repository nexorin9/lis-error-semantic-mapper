/**
 * 批量处理器测试
 */

import { describe, it, expect } from '@jest/globals';
import * as path from 'path';
import { processSingleFile, processFiles, processLargeFile } from '../src/processors/batchProcessor.js';

const DATA_DIR = path.join(process.cwd(), 'data');
const SAMPLE_FILE = path.join(DATA_DIR, 'sample-hl7-errors.txt');

describe('BatchProcessor', () => {
  describe('processSingleFile', () => {
    it('should process a valid HL7 file', () => {
      const result = processSingleFile(SAMPLE_FILE);

      expect(result.success).toBe(true);
      expect(result.file).toBe(SAMPLE_FILE);
      expect(result.parseResult).toBeDefined();
      expect(result.parseResult?.acks.length).toBeGreaterThan(0);
      expect(result.attributions).toBeDefined();
      expect(result.attributions?.length).toBeGreaterThan(0);
      expect(result.workOrders).toBeDefined();
      expect(result.workOrders?.length).toBeGreaterThan(0);
    });

    it('should return error for non-existent file', () => {
      const result = processSingleFile('/non/existent/file.txt');

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });
  });

  describe('processFiles', () => {
    it('should process multiple files', async () => {
      const files = [SAMPLE_FILE];
      const result = await processFiles(files, { showProgress: false });

      expect(result.totalFiles).toBe(1);
      expect(result.successCount).toBe(1);
      expect(result.failedCount).toBe(0);
      expect(result.summary.totalErrors).toBeGreaterThan(0);
    });

    it('should handle empty file list', async () => {
      const result = await processFiles([], { showProgress: false });

      expect(result.totalFiles).toBe(0);
      expect(result.successCount).toBe(0);
      expect(result.results).toHaveLength(0);
    });
  });

  describe('processLargeFile', () => {
    it('should process file in batches', async () => {
      let batchCount = 0;
      let totalItems = 0;

      for await (const batch of processLargeFile(SAMPLE_FILE, 3)) {
        batchCount++;
        totalItems += batch.batch.length;
        // Just process first 3 batches for testing
        if (batchCount >= 3) break;
      }

      expect(batchCount).toBeGreaterThan(0);
      expect(totalItems).toBeGreaterThan(0);
    });
  });
});
