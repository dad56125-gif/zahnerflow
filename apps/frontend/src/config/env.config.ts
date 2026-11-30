import { getDesktopRuntimeBaseUrl } from '../desktopBridge';

// 环境配置
export const config = {
  // WebSocket 默认使用当前 origin，便于开发代理和同源部署工作
  wsUrl: window.location.origin,
};

// 导出便捷函数
export const getWsUrl = () => getDesktopRuntimeBaseUrl() || config.wsUrl;
