/**
 * HL7 ACK/NAK 报文解析器
 * 解析 HL7 消息，提取 MSA、ERR、MSH 段信息
 */

import { readFileSync } from 'fs';
import { resolve } from 'path';
import type { HL7Ack, MSA, ERR, MSH, ParseResult } from '../types/hl7.js';

// HL7 段分隔符 - 支持 \r\n (Windows) 和 \n (Unix)
const SEGMENT_SEPARATOR = /\r?\n/;
const FIELD_SEPARATOR = '|';
const COMPONENT_SEPARATOR = '^';

/**
 * 解析 MSA 段
 * 格式: MSA|AE|MSGID|错误文本
 */
function parseMSA(line: string): MSA | null {
  if (!line.startsWith('MSA|')) {
    return null;
  }
  const fields = line.split(FIELD_SEPARATOR);
  return {
    ackCode: fields[1] || '',
    messageControlId: fields[2] || '',
    textMessage: fields[3] || '',
  };
}

/**
 * 解析 ERR 段
 * 格式: ERR|||code^description^HL7|location|severity
 */
function parseERR(line: string): ERR | null {
  if (!line.startsWith('ERR|')) {
    return null;
  }
  const fields = line.split(FIELD_SEPARATOR);
  // ERR 段结构: ERR|...|code^description^HL7|location|severity
  // 常见格式: ERR|||100^Required field missing^HL7|MSH^3|E
  const errorInfo = fields[3] || '';
  const errorParts = errorInfo.split(COMPONENT_SEPARATOR);
  const errorCode = errorParts[0] || '';
  const description = errorParts[1] || '';
  const errorLocation = fields[4] || '';
  const severity = fields[5] || 'E';

  return {
    errorCode,
    description,
    errorLocation,
    severity,
  };
}

/**
 * 解析 MSH 段
 * 格式: MSH|^~\&|应用|设施|||消息类型|||
 * 注意: HL7 MSH 段中，字段 1 是编码字符，字段 2- 分别对应 MSH-3 到 MSH-12
 */
function parseMSH(line: string): MSH | null {
  if (!line.startsWith('MSH|')) {
    return null;
  }
  const fields = line.split(FIELD_SEPARATOR);
  // MSH 段索引（HL7 标准）:
  // fields[0] = "MSH"
  // fields[1] = 编码字符 (如 "^~\&")
  // fields[2] = MSH-3 发送应用 (Sending Application)
  // fields[3] = MSH-4 发送设施 (Sending Facility)
  // fields[4] = MSH-5 接收应用
  // fields[5] = MSH-6 接收设施
  // fields[6] = MSH-7 日期时间
  // fields[7] = 安全
  // fields[8] = MSH-9 消息类型 (Message Type)
  // fields[9] = MSH-10 消息控制 ID
  // fields[10] = MSH-11 处理 ID
  // fields[11] = MSH-12 版本 ID
  const sendingApplication = fields[2] || '';
  const sendingFacility = fields[3] || '';
  const messageType = fields[8] || '';

  return {
    messageType,
    sendingApplication,
    sendingFacility,
  };
}

/**
 * 解析单个 HL7 ACK/NAK 报文
 * @param raw 原始报文字符串
 * @returns 解析后的 HL7Ack 对象
 */
export function parseHL7Ack(raw: string): HL7Ack | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }

  // 分割成行
  const lines = trimmed.split(SEGMENT_SEPARATOR).filter(l => l.trim());

  let msa: MSA | null = null;
  const errors: ERR[] = [];
  let msh: MSH | null = null;

  for (const line of lines) {
    // 解析 MSA 段
    const msaResult = parseMSA(line);
    if (msaResult) {
      msa = msaResult;
      continue;
    }

    // 解析 ERR 段
    const errResult = parseERR(line);
    if (errResult) {
      errors.push(errResult);
      continue;
    }

    // 解析 MSH 段
    const mshResult = parseMSH(line);
    if (mshResult) {
      msh = mshResult;
      continue;
    }
  }

  // 必须有 MSA 和 MSH 段
  if (!msa || !msh) {
    return null;
  }

  return {
    msa,
    errors,
    msh,
    raw: trimmed,
  };
}

/**
 * 解析 HL7 消息文本（可能包含多个报文）
 * @param text 包含多个 HL7 报文的文本
 * @returns 解析结果
 */
export function parseHL7Text(text: string): ParseResult {
  const acks: HL7Ack[] = [];
  let failedCount = 0;

  // 按消息头分割（MSH| 开头）
  const messagePattern = /MSH\|/g;
  const matches = [...text.matchAll(messagePattern)];

  if (matches.length === 0) {
    // 尝试整体解析
    const ack = parseHL7Ack(text);
    if (ack) {
      acks.push(ack);
    } else {
      failedCount = 1;
    }
  } else {
    for (let i = 0; i < matches.length; i++) {
      const startIndex = matches[i].index;
      const endIndex = i < matches.length - 1 ? matches[i + 1].index : text.length;
      const messageText = text.substring(startIndex, endIndex).trim();

      if (messageText) {
        const ack = parseHL7Ack(messageText);
        if (ack) {
          acks.push(ack);
        } else {
          failedCount++;
        }
      }
    }
  }

  return {
    acks,
    failedCount,
    totalCount: acks.length + failedCount,
  };
}

/**
 * 批量解析文件中的 HL7 报文
 * @param filepath 文件路径
 * @returns 解析结果
 */
export function parseFile(filepath: string): ParseResult {
  const resolvedPath = resolve(filepath);
  const content = readFileSync(resolvedPath, 'utf-8');
  return parseHL7Text(content);
}

/**
 * 验证 HL7Ack 是否包含错误
 * @param ack HL7Ack 对象
 * @returns 是否包含错误
 */
export function hasErrors(ack: HL7Ack): boolean {
  return ack.msa.ackCode !== 'AA' || ack.errors.length > 0;
}

/**
 * 获取错误的严重程度
 * @param ack HL7Ack 对象
 * @returns 最高严重程度
 */
export function getMaxSeverity(ack: HL7Ack): string {
  if (ack.errors.length === 0) {
    return ack.msa.ackCode === 'AA' ? 'I' : 'E';
  }
  if (ack.errors.some(e => e.severity === 'E')) return 'E';
  if (ack.errors.some(e => e.severity === 'W')) return 'W';
  return 'I';
}
