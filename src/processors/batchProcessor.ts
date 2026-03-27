/**
 * 批量处理器
 * 支持大规模日志文件批量处理，带进度条显示和中断恢复
 */

import * as fs from 'fs';
import * as path from 'path';
import { readFileSync } from 'fs';
import { parseHL7Text } from '../parsers/hl7Parser.js';
import { classifyAndAttribute, generateAttributionSummary } from '../classifiers/errorClassifier.js';
import { generateAllWorkOrders } from '../generators/workorderGenerator.js';
import { ErrorAttribution } from '../types/attribution.js';
import { HL7Ack } from '../types/hl7.js';
import { WorkOrder } from '../types/workorder.js';
import type { Ora } from 'ora';

// Progress state for Ctrl+C recovery
interface ProgressState {
  processedFiles: string[];
  failedFiles: string[];
  currentFile: string;
  totalFiles: number;
  timestamp: string;
}

/**
 * Batch processing result
 */
export interface BatchProcessResult {
  successCount: number;
  failedCount: number;
  totalFiles: number;
  results: BatchItemResult[];
  summary: {
    totalErrors: number;
    byErrorType: Record<string, number>;
    byResponsibility: Record<string, number>;
    highPriorityCount: number;
  };
}

/**
 * Single file processing result
 */
export interface BatchItemResult {
  file: string;
  success: boolean;
  error?: string;
  parseResult?: {
    acks: HL7Ack[];
    failedCount: number;
  };
  attributions?: ErrorAttribution[];
  workOrders?: WorkOrder[];
}

/**
 * Process a single HL7 file
 */
export function processSingleFile(
  filepath: string
): BatchItemResult {
  try {
    const content = readFileSync(filepath, 'utf-8');
    const parseResult = parseHL7Text(content);

    if (parseResult.acks.length === 0) {
      return {
        file: filepath,
        success: false,
        error: 'No valid HL7 ACK messages found',
      };
    }

    const attributions = classifyAndAttribute(parseResult.acks);
    const workOrders = generateAllWorkOrders(attributions);

    return {
      file: filepath,
      success: true,
      parseResult: {
        acks: parseResult.acks,
        failedCount: parseResult.failedCount,
      },
      attributions,
      workOrders,
    };
  } catch (err) {
    return {
      file: filepath,
      success: false,
      error: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}

/**
 * Save progress state to file
 */
function saveProgress(state: ProgressState, outputDir: string): void {
  const progressFile = path.join(outputDir, '.batch_progress.json');
  fs.writeFileSync(progressFile, JSON.stringify(state, null, 2), 'utf-8');
}

/**
 * Load progress state from file
 */
function loadProgress(outputDir: string): ProgressState | null {
  const progressFile = path.join(outputDir, '.batch_progress.json');
  if (fs.existsSync(progressFile)) {
    try {
      return JSON.parse(readFileSync(progressFile, 'utf-8'));
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Clear progress state
 */
function clearProgress(outputDir: string): void {
  const progressFile = path.join(outputDir, '.batch_progress.json');
  if (fs.existsSync(progressFile)) {
    fs.unlinkSync(progressFile);
  }
}

/**
 * Get list of HL7 files in directory
 */
function getHL7Files(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (ext === '.txt' || ext === '.hl7' || ext === '.log' || ext === '.ack') {
        files.push(fullPath);
      }
    }
  }

  return files.sort();
}

/**
 * Async generator for processing large files in batches
 */
export async function* processLargeFile(
  filepath: string,
  batchSize: number = 100
): AsyncGenerator<{
  batch: BatchItemResult[];
  progress: { current: number; total: number };
}> {
  const content = readFileSync(filepath, 'utf-8');
  const parseResult = parseHL7Text(content);
  const total = parseResult.acks.length;

  for (let i = 0; i < parseResult.acks.length; i += batchSize) {
    const batchAcks = parseResult.acks.slice(i, i + batchSize);
    const attributions = classifyAndAttribute(batchAcks);
    const workOrders = generateAllWorkOrders(attributions);

    yield {
      batch: [{
        file: filepath,
        success: true,
        parseResult: {
          acks: batchAcks,
          failedCount: 0,
        },
        attributions,
        workOrders,
      }],
      progress: {
        current: Math.min(i + batchSize, total),
        total,
      },
    };
  }
}

/**
 * Process directory of HL7 files with progress bar
 */
export async function processDirectory(
  dir: string,
  options: {
    outputDir?: string;
    showProgress?: boolean;
    onProgress?: (current: number, total: number, filename: string) => void;
  } = {}
): Promise<BatchProcessResult> {
  const { outputDir = './output', showProgress = true } = options;

  // Ensure output directory exists
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Load previous progress if exists
  const previousProgress = loadProgress(outputDir);
  let processedFiles: string[] = previousProgress?.processedFiles || [];
  let failedFiles: string[] = previousProgress?.failedFiles || [];

  // Get all HL7 files
  const files = getHL7Files(dir);
  const totalFiles = files.length;

  // Filter out already processed files
  const remainingFiles = files.filter(f => !processedFiles.includes(f));

  if (remainingFiles.length === 0) {
    console.log(`✅ All ${totalFiles} files already processed. Use --force to reprocess.`);
    return {
      successCount: processedFiles.length,
      failedCount: failedFiles.length,
      totalFiles,
      results: [],
      summary: { totalErrors: 0, byErrorType: {}, byResponsibility: {}, highPriorityCount: 0 },
    };
  }

  // Initialize progress bar
  let spinner: Ora | null = null;
  if (showProgress && remainingFiles.length > 1) {
    const ora = (await import('ora')).default;
    spinner = ora(`Processing ${remainingFiles.length} files...`).start();
  }

  const results: BatchItemResult[] = [];
  let currentFile = '';

  // Register signal handler for Ctrl+C
  let interrupted = false;
  const handleInterrupt = () => {
    interrupted = true;
    if (spinner) {
      spinner.stop();
      console.log('\n⚠️ Interrupted. Progress saved. Run again to continue.');
    }
    // Save current progress
    const state: ProgressState = {
      processedFiles,
      failedFiles,
      currentFile,
      totalFiles,
      timestamp: new Date().toISOString(),
    };
    saveProgress(state, outputDir);
    process.exit(1);
  };

  process.on('SIGINT', handleInterrupt);

  try {
    for (const file of remainingFiles) {
      if (interrupted) break;

      currentFile = file;
      const filename = path.basename(file);

      if (spinner) {
        spinner.text = `Processing ${filename} (${processedFiles.length + 1}/${totalFiles})`;
      }

      if (options.onProgress) {
        options.onProgress(processedFiles.length + 1, totalFiles, filename);
      }

      const result = processSingleFile(file);
      results.push(result);

      if (result.success) {
        processedFiles.push(file);
      } else {
        failedFiles.push(file);
      }

      // Save progress periodically (every 10 files)
      if ((processedFiles.length + failedFiles.length) % 10 === 0) {
        const state: ProgressState = {
          processedFiles,
          failedFiles,
          currentFile,
          totalFiles,
          timestamp: new Date().toISOString(),
        };
        saveProgress(state, outputDir);
      }
    }

    if (spinner) {
      spinner.succeed(`Processed ${processedFiles.length} files (${failedFiles.length} failed)`);
    }

    // Clear progress file on success
    clearProgress(outputDir);

    // Aggregate results
    const allAttributions: ErrorAttribution[] = [];
    for (const r of results) {
      if (r.success && r.attributions) {
        allAttributions.push(...r.attributions);
      }
    }

    const summary = generateAttributionSummary(allAttributions);

    return {
      successCount: processedFiles.length,
      failedCount: failedFiles.length,
      totalFiles,
      results,
      summary: {
        totalErrors: summary.totalErrors,
        byErrorType: summary.byErrorType as Record<string, number>,
        byResponsibility: summary.byResponsibility,
        highPriorityCount: summary.highPriorityCount,
      },
    };
  } finally {
    process.off('SIGINT', handleInterrupt);
  }
}

/**
 * Process multiple files with a simple progress indicator
 */
export async function processFiles(
  files: string[],
  options: {
    outputDir?: string;
    showProgress?: boolean;
  } = {}
): Promise<BatchProcessResult> {
  const { outputDir = './output', showProgress = true } = options;

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  let spinner: Ora | null = null;
  if (showProgress && files.length > 1) {
    const ora = (await import('ora')).default;
    spinner = ora(`Processing ${files.length} files...`).start();
  }

  const results: BatchItemResult[] = [];
  let processedCount = 0;

  for (const file of files) {
    const result = processSingleFile(file);
    results.push(result);
    processedCount++;

    if (spinner) {
      spinner.text = `Processed ${processedCount}/${files.length}: ${path.basename(file)}`;
    }
  }

  if (spinner) {
    const successCount = results.filter(r => r.success).length;
    spinner.succeed(`Completed: ${successCount}/${files.length} files successful`);
  }

  const allAttributions: ErrorAttribution[] = [];
  for (const r of results) {
    if (r.success && r.attributions) {
      allAttributions.push(...r.attributions);
    }
  }

  const summary = generateAttributionSummary(allAttributions);

  return {
    successCount: results.filter(r => r.success).length,
    failedCount: results.filter(r => !r.success).length,
    totalFiles: files.length,
    results,
    summary: {
      totalErrors: summary.totalErrors,
      byErrorType: summary.byErrorType as Record<string, number>,
      byResponsibility: summary.byResponsibility,
      highPriorityCount: summary.highPriorityCount,
    },
  };
}
