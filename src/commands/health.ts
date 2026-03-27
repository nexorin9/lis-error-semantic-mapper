/**
 * 健康检查和自我诊断功能
 */

import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

export type HealthStatus = 'OK' | 'WARNING' | 'ERROR';

export interface HealthCheckItem {
  name: string;
  status: HealthStatus;
  message: string;
  details?: string;
}

export interface HealthReport {
  overall: HealthStatus;
  version: string;
  nodeVersion: string;
  timestamp: string;
  checks: HealthCheckItem[];
}

const icon: Record<HealthStatus, string> = { OK: '✅', WARNING: '⚠️', ERROR: '❌' };

function checkNodeVersion(): HealthCheckItem {
  const major = parseInt(process.version.slice(1).split('.')[0], 10);
  return major >= 18
    ? { name: 'Node.js 版本', status: 'OK', message: `${process.version} (>= 18.0.0)` }
    : { name: 'Node.js 版本', status: 'ERROR', message: `${process.version} 过低，要求 >= 18.0.0` };
}

function checkEnvConfig(): HealthCheckItem {
  const envPath = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) {
    return { name: '环境配置 (.env)', status: 'WARNING', message: '.env 文件不存在，请复制 .env.example 为 .env' };
  }
  dotenv.config({ path: envPath });
  const openaiKey = process.env.OPENAI_API_KEY;
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!openaiKey || openaiKey === 'your_openai_api_key_here') {
    if (!anthropicKey || anthropicKey === 'your_anthropic_api_key_here') {
      return { name: 'API Key 配置', status: 'WARNING', message: '未配置有效 API Key，将使用纯规则模式' };
    }
    return { name: 'API Key 配置', status: 'OK', message: '已配置 Anthropic API Key' };
  }
  return { name: 'API Key 配置', status: 'OK', message: '已配置 OpenAI API Key' };
}

function checkSampleData(): HealthCheckItem {
  const dataDir = path.join(process.cwd(), 'data');
  const files = ['sample-hl7-errors.txt', 'error-code-map.json'];
  const missing = files.filter(f => !fs.existsSync(path.join(dataDir, f)));
  if (missing.length > 0) {
    return { name: '示例数据文件', status: 'WARNING', message: `缺少: ${missing.join(', ')}` };
  }
  return { name: '示例数据文件', status: 'OK', message: '所有必需文件存在' };
}

function checkOutputDir(): HealthCheckItem {
  const testFile = './output/.health-check-test';
  try {
    if (!fs.existsSync('./output')) fs.mkdirSync('./output', { recursive: true });
    fs.writeFileSync(testFile, 'test');
    fs.unlinkSync(testFile);
    return { name: '输出目录', status: 'OK', message: './output/ 目录可写' };
  } catch (err) {
    return { name: '输出目录', status: 'ERROR', message: './output/ 目录不可写', details: err instanceof Error ? err.message : '' };
  }
}

function checkDependencies(): HealthCheckItem {
  const nodeModules = path.join(process.cwd(), 'node_modules');
  if (!fs.existsSync(nodeModules)) {
    return { name: '项目依赖', status: 'ERROR', message: 'node_modules/ 不存在，请运行 npm install' };
  }
  const required = ['commander', 'dotenv', 'echarts', 'express'];
  const missing = required.filter(d => !fs.existsSync(path.join(nodeModules, d)));
  if (missing.length > 0) {
    return { name: '项目依赖', status: 'WARNING', message: `缺少: ${missing.join(', ')}` };
  }
  return { name: '项目依赖', status: 'OK', message: '所有关键依赖已安装' };
}

export function runHealthCheck(): HealthReport {
  const checks = [checkNodeVersion(), checkEnvConfig(), checkSampleData(), checkOutputDir(), checkDependencies()];
  const hasError = checks.some(c => c.status === 'ERROR');
  const hasWarning = checks.some(c => c.status === 'WARNING');
  const overall: HealthStatus = hasError ? 'ERROR' : hasWarning ? 'WARNING' : 'OK';
  let version = '1.0.0';
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf-8'));
    version = pkg.version;
  } catch { /* ignore */ }
  return { overall, version, nodeVersion: process.version, timestamp: new Date().toISOString(), checks };
}

export function formatHealthReport(report: HealthReport): string {
  const lines: string[] = [];
  lines.push('\n═══════════════════════════════════════════════════════');
  lines.push('               LIS 错误语义归因器 - 健康检查              ');
  lines.push('═══════════════════════════════════════════════════════\n');
  lines.push(` 版本:   ${report.version}`);
  lines.push(` Node:   ${report.nodeVersion}`);
  lines.push(` 时间:   ${report.timestamp}\n`);
  lines.push('───────────────────────────────────────────────────────');
  for (const c of report.checks) {
    lines.push(` ${icon[c.status]} ${c.name}: ${c.message}`);
    if (c.details) lines.push(`        详情: ${c.details}`);
  }
  lines.push('───────────────────────────────────────────────────────\n');
  const msg: Record<HealthStatus, string> = { OK: '所有检查通过，工具可正常运行', WARNING: '存在警告，但工具仍可运行', ERROR: '存在错误，请修复后使用' };
  lines.push(` ${icon[report.overall]} 总体状态: ${msg[report.overall]}\n`);
  lines.push('═══════════════════════════════════════════════════════\n');
  if (report.overall === 'OK') lines.push('💡 提示: 运行 lis-error-mapper analyze -i data/sample-hl7-errors.txt 开始分析\n');
  else if (report.overall === 'WARNING') lines.push('💡 提示: 请查看上述警告信息，部分功能可能受限\n');
  else lines.push('💡 提示: 请修复上述错误后重新运行健康检查\n');
  return lines.join('\n');
}