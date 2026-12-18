/**
 * SSECP 中文背诵评测的协议类型。
 *
 * 这里只保留本项目需要的字段，并在边界处做尽量宽松的解析：
 * SDK 可能新增字段，不能因为返回结构增加就抛异常。
 */

export interface SsecpWarrant {
  applicationId: string;
  userId: string;
  warrantId: string;
  expireAt: number | null;
}

export interface SsecpRealtimeDetail {
  /** 实时反馈中这里是汉字（不是拼音）。 */
  char: string;
  /** 0 正常、1 漏读/未读、2 重复读。 */
  dp_type: number;
  dur: number;
  score: number;
  start: number;
  end: number;
}

export interface SsecpRealtimeResult {
  result_desc?: string;
  eof?: number;
  realtime_details?: SsecpRealtimeDetail[];
  result_type?: number;
}

export interface SsecpFinalDetail {
  /** 最终结果里这里是汉字，char 字段是拼音。 */
  chn_char?: string;
  char?: string;
  dp_type?: number;
  dur?: number;
  score?: number;
  start?: number;
  end?: number;
  tone?: number;
}

export interface SsecpFinalResult {
  overall?: number;
  pron?: number;
  integrity?: number;
  fluency?: number;
  wavetime?: number;
  details?: SsecpFinalDetail[];
  [key: string]: unknown;
}

export interface SsecpRawMessage {
  eof: number;
  errId?: number;
  error?: string;
  result?: SsecpRealtimeResult | SsecpFinalResult;
  [key: string]: unknown;
}

export interface SsecpPartialMessage {
  eof: 0;
  result: SsecpRealtimeResult;
}

export interface SsecpFinalMessage {
  eof: 1;
  result: SsecpFinalResult;
  errId?: number;
  error?: string;
}
