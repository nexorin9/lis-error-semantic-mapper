/**
 * HL7 错误日志类型定义
 * 用于解析 LIS 中间件的 HL7 ACK/NAK 报文
 */

/** MSA 段 - 消息确认段 */
export interface MSA {
  /** 确认码: AA(成功), AE(错误), AR(拒绝) */
  ackCode: string;
  /** 消息控制ID */
  messageControlId: string;
  /** 文本消息 */
  textMessage: string;
}

/** ERR 段 - 错误段 */
export interface ERR {
  /** 错误码 */
  errorCode: string;
  /** 错误描述 */
  description: string;
  /** 错误位置 */
  errorLocation: string;
  /** 严重程度: E(错误), W(警告), I(信息) */
  severity: string;
}

/** MSH 段 - 消息头段 */
export interface MSH {
  /** 消息类型 */
  messageType: string;
  /** 发送应用 */
  sendingApplication: string;
  /** 发送设施 */
  sendingFacility: string;
}

/** 单个错误信息 */
export interface HL7Error {
  /** 错误码 */
  code: string;
  /** 错误描述 */
  description: string;
  /** 错误位置 */
  location: string;
  /** 严重程度 */
  severity: 'E' | 'W' | 'I';
}

/** HL7 ACK/NAK 报文结构 */
export interface HL7Ack {
  /** MSA 段 */
  msa: MSA;
  /** ERR 段列表（可选） */
  errors: ERR[];
  /** MSH 段 */
  msh: MSH;
  /** 原始报文 */
  raw: string;
}

/** HL7 解析结果 */
export interface ParseResult {
  /** 成功解析的 ACK 列表 */
  acks: HL7Ack[];
  /** 解析失败的数量 */
  failedCount: number;
  /** 总处理数量 */
  totalCount: number;
}
