/**
 * MFC 数据契约
 * 自动生成 — 勿手动修改
 * 来源: apps/shared/contracts/mfc.py
 */

export interface MfcConnectRequest {
  /** 串口号 */
  port: string;
  /** 预选端口的 USB 标识，打开前复核 */
  adapterId?: string | null;
  /** 通信波特率 */
  baudrate?: number;
  /** 超时时间 (秒) */
  timeout?: number;
}

export interface MfcDeviceInfo {
  /** Modbus 设备地址 */
  address: number;
  /** 气体类型 (如 N2, Ar, H2) */
  gasType: string;
  /** 满量程 (sccm)，未确认时为 null */
  maxFlowSccm: number | null;
  /** 设备名称 */
  name?: string;
  /** 串口号 */
  port?: string | null;
  /** 超时 (毫秒) */
  timeout?: number;
  /** 轮询间隔 (毫秒) */
  pollingInterval?: number;
}

export interface MfcStatus {
  /** 时间戳 (ISO 格式) */
  ts: string;
  /** 设备地址 */
  address: number;
  /** 实际流量 (sccm)，量程未知时为 null */
  flowSccm: number | null;
  /** 实际流量百分比 (0-100) */
  flowPercent: number;
  /** 数字通道设定百分比 (0-100) */
  digitalSetpointPercent: number;
  /** 实际生效设定百分比 (0-100) */
  activeSetpointPercent: number;
}

export interface MfcSetpointRequest {
  /** 设备地址 */
  address: number;
  /** 目标流量 (标准毫升/分钟) */
  sccm: number;
}

export interface MfcScanRequest {
  /** 起始地址 */
  startAddress?: number;
  /** 结束地址 */
  endAddress?: number;
  /** 单次扫描的目标地址 */
  address?: number | null;
  /** 整轮扫描的起始地址 */
  scanStartAddress?: number | null;
  /** 整轮扫描的结束地址 */
  scanEndAddress?: number | null;
  /** 单地址扫描前清除先前发现的设备 */
  reset?: boolean;
  /** 串口号 (可选) */
  port?: string | null;
  /** 每地址超时 (毫秒) */
  timeoutMs?: number | null;
}

export type MfcSample = MfcStatus;
