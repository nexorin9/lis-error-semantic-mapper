/**
 * i18n - Internationalization module
 * 支持中文（zh-CN）和英文（en-US）两种界面语言
 */

import zhCN from './zh-CN.json' with { type: 'json' };
import enUS from './en-US.json' with { type: 'json' };

export type Locale = 'zh-CN' | 'en-US';

export type MessageKey = string;

const messages: Record<Locale, Record<string, unknown>> = {
  'zh-CN': zhCN as Record<string, unknown>,
  'en-US': enUS as Record<string, unknown>,
};

// 当前语言设置，默认为中文
let currentLocale: Locale = 'zh-CN';

/**
 * 设置当前语言
 * @param locale 语言代码 ('zh-CN' | 'en-US')
 */
export function setLocale(locale: Locale): void {
  currentLocale = locale;
}

/**
 * 获取当前语言
 * @returns 当前语言代码
 */
export function getLocale(): Locale {
  return currentLocale;
}

/**
 * 获取指定语言的消息
 * @param key 消息键（支持点号分隔的嵌套键，如 'errorType.DATA_ISSUE'）
 * @param locale 语言代码（可选，默认使用当前语言）
 * @returns 对应的消息文本
 */
export function getMessage(key: string, locale?: Locale): string {
  const targetLocale = locale || currentLocale;
  const messageMap = messages[targetLocale];

  if (!messageMap) {
    console.warn(`Locale ${targetLocale} not found, falling back to zh-CN`);
    return getMessage(key, 'zh-CN');
  }

  // 支持点号分隔的嵌套键
  const keys = key.split('.');
  let result: unknown = messageMap;

  for (const k of keys) {
    if (result && typeof result === 'object' && k in result) {
      result = (result as Record<string, unknown>)[k];
    } else {
      console.warn(`Message key "${key}" not found in locale ${targetLocale}`);
      // 尝试回退到中文
      if (targetLocale !== 'zh-CN') {
        return getMessage(key, 'zh-CN');
      }
      return key; // 返回键名作为默认值
    }
  }

  return typeof result === 'string' ? result : String(result);
}

/**
 * 获取错误类型描述
 * @param errorType 错误类型键
 * @returns 错误类型描述
 */
export function getErrorTypeName(errorType: string): string {
  return getMessage(`errorType.${errorType}`, currentLocale);
}

/**
 * 获取紧急程度描述
 * @param urgency 紧急程度键
 * @returns 紧急程度描述
 */
export function getUrgencyName(urgency: string): string {
  return getMessage(`urgency.${urgency}`, currentLocale);
}

/**
 * 获取状态描述
 * @param status 状态键
 * @returns 状态描述
 */
export function getStatusName(status: string): string {
  return getMessage(`status.${status}`, currentLocale);
}

/**
 * 获取 CLI 消息
 * @param key 消息键
 * @returns CLI 消息
 */
export function getCLIMessage(key: string): string {
  return getMessage(`cliMessages.${key}`, currentLocale);
}

/**
 * 获取工单消息
 * @param key 消息键
 * @returns 工单消息
 */
export function getWorkOrderMessage(key: string): string {
  return getMessage(`workOrder.${key}`, currentLocale);
}

/**
 * 获取报告消息
 * @param key 消息键
 * @returns 报告消息
 */
export function getReportMessage(key: string): string {
  return getMessage(`report.${key}`, currentLocale);
}

/**
 * 解析语言参数
 * @param lang 语言参数（字符串）
 * @returns 解析后的 Locale，默认为 'zh-CN'
 */
export function parseLocale(lang?: string): Locale {
  if (!lang) {
    return 'zh-CN';
  }

  const normalizedLang = lang.toLowerCase().trim();

  if (normalizedLang === 'en' || normalizedLang === 'en-us' || normalizedLang === 'en_us') {
    return 'en-US';
  }

  if (normalizedLang === 'zh' || normalizedLang === 'zh-cn' || normalizedLang === 'zh_cn' || normalizedLang === 'cn') {
    return 'zh-CN';
  }

  // 未知语言，默认中文
  console.warn(`Unknown locale "${lang}", defaulting to zh-CN`);
  return 'zh-CN';
}
