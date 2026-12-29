/**
 * 通用设备连接面板组件
 *
 * 内部结构统一：端口选择（Dropdown）+ 连接按钮 + 已连接状态
 * 外部样式由 className 控制，不同设备通过 CSS 覆盖实现差异化
 */

import React, { useEffect, useId, useRef, useState } from 'react';
import { Dropdown } from '../shared/Dropdown';
import { resolveDropdownPosition, type DropdownPosition } from '../shared/dropdownPosition';
import type { DeviceConnectionStatus, SerialPortOption } from '@zahnerflow/types';
import { useSerialPorts, type SerialDevice } from '../../modules/common/useSerialPorts';
import { SpacedCjkText } from './SpacedCjkText';

export interface DeviceConnectionPanelProps {
    /** 设备名称（用于显示） */
    deviceName: string;

    /** 当前连接状态 */
    connectionStatus: DeviceConnectionStatus;

    device: SerialDevice;
    /** 连接及通信中断时由运行时确认的端口。 */
    selectedPort?: string | null;
    simulator: boolean;

    /** 连接回调 */
    onConnect: (option: SerialPortOption) => void;

    /** 断开连接回调 */
    onDisconnect: () => void;

    /** 是否正在加载 */
    isLoading?: boolean;

    /** 已连接时的额外信息插槽 */
    connectionInfo?: React.ReactNode;

    /** 通信错误原因；仅 error 状态展示 */
    errorMessage?: string | null;

    /** 通信错误恢复提示；仅 error 状态展示 */
    recoveryHint?: string | null;

    /** 是否使用通信错误恢复面板；初次连接失败仍保留端口选择与重试 */
    showCommunicationRecovery?: boolean;

    /** 自定义 CSS 类名（控制外层样式） */
    className?: string;
}

export const DeviceConnectionPanel: React.FC<DeviceConnectionPanelProps> = ({
    deviceName,
    connectionStatus,
    device,
    selectedPort,
    simulator,
    onConnect,
    onDisconnect,
    isLoading = false,
    connectionInfo,
    errorMessage,
    recoveryHint,
    showCommunicationRecovery = false,
    className = '',
}) => {
    const isConnecting = connectionStatus === 'connecting';
    const isConnected = connectionStatus === 'connected';
    const isError = connectionStatus === 'error';
    const { ports, selected, automatic, select, refresh, loading, failed } = useSerialPorts(
        device, !isConnected && !showCommunicationRecovery, simulator,
    );

    // Dropdown 状态
    const [dropdownOpen, setDropdownOpen] = useState(false);
    const [dropdownHiding, setDropdownHiding] = useState(false);
    const [dropdownPosition, setDropdownPosition] = useState<DropdownPosition | null>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const closeTimerRef = useRef<number | null>(null);
    const dropdownId = useId();

    useEffect(() => {
        return () => {
            if (closeTimerRef.current !== null) {
                window.clearTimeout(closeTimerRef.current);
            }
        };
    }, []);

    const openDropdown = (e: React.MouseEvent<HTMLButtonElement>) => {
        if (dropdownOpen && !dropdownHiding) {
            closeDropdown();
            return;
        }
        if (closeTimerRef.current !== null) {
            window.clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        setDropdownPosition(resolveDropdownPosition(rect, { id: dropdownId }));
        setDropdownOpen(true);
        setDropdownHiding(false);
    };

    const closeDropdown = () => {
        if (!dropdownOpen || dropdownHiding) return;
        setDropdownHiding(true);
        if (closeTimerRef.current !== null) {
            window.clearTimeout(closeTimerRef.current);
        }
        closeTimerRef.current = window.setTimeout(() => {
            setDropdownOpen(false);
            setDropdownHiding(false);
            closeTimerRef.current = null;
        }, 200);
    };

    const selectPort = (option: SerialPortOption) => {
        select(option);
        closeDropdown();
    };

    // === 通信错误状态 ===
    if (isError && showCommunicationRecovery) {
        return (
            <div className={`device-connection is-connected has-error ${className}`} style={{ flexWrap: 'wrap' }}>
                <span className="device-connection__status"><SpacedCjkText text={`${deviceName}通信中断`} /></span>
                <span className="device-connection__port"><SpacedCjkText text="端口" />: <strong>{selectedPort || '--'}</strong></span>
                {connectionInfo}
                {errorMessage && (
                    <span className="error__message" role="alert" style={{ flexBasis: '100%', marginTop: 0, marginLeft: 0 }}>
                        <SpacedCjkText text="原因" />: {errorMessage}
                    </span>
                )}
                {recoveryHint && (
                    <span className="device-connection__port" style={{ flexBasis: '100%' }}>
                        <SpacedCjkText text={recoveryHint} />
                    </span>
                )}
                <div className="device-connection__actions" style={{ marginLeft: 'auto' }}>
                    <button
                        onClick={onDisconnect}
                        className="btn btn--sm btn--danger"
                        disabled={isLoading}
                    >
                        <SpacedCjkText text="断开连接" />
                    </button>
                </div>
            </div>
        );
    }

    // === 未连接状态 ===
    if (!isConnected) {
        const emptyLabel = loading ? '读取串口中…' : failed ? '读取失败，请刷新' : ports.length ? '请选择串口' : '未发现串口';
        return (
            <div className={`device-connection ${isError ? 'has-error' : ''} ${className}`}>
                <div className="device-connection__control-group">
                    {/* 端口选择器（Dropdown） */}
                    <div className="device-connection__port-selector">
                        <button
                            ref={triggerRef}
                            type="button"
                            className="btn btn--md btn--secondary device-connection__port-trigger"
                            onClick={openDropdown}
                            disabled={isConnecting || isLoading || loading || ports.length === 0}
                            title={selected?.adapterId ?? undefined}
                        >
                            <span className="device-connection__selection">
                                {selected?.port ?? <SpacedCjkText text={emptyLabel} />}
                                {automatic && <span className="device-connection__match">自动匹配</span>}
                            </span>
                            <svg className={`dropdown__arrow ${dropdownOpen ? 'is-rotated' : ''}`} viewBox="-10 -6 20 12" width="12" height="12">
                                <path d="M -8 -3 L 0 5 L 8 -3" fill="none" stroke="var(--text-secondary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                        </button>
                        {dropdownPosition && (
                            <Dropdown
                                isOpen={dropdownOpen}
                                isHiding={dropdownHiding}
                                onClose={closeDropdown}
                                position={dropdownPosition}
                                triggerRef={triggerRef}
                            >
                                {ports.map(option => {
                                    const role = option.inUseBy ?? option.rememberedDevice;
                                    const label = role === 'furnace' ? '管式炉' : '流量计';
                                    const disabled = !!option.inUseBy || loading || isLoading || isConnecting;
                                    return (
                                        <div
                                            key={option.port}
                                            data-tutorial-port={option.port}
                                            title={option.adapterId ?? undefined}
                                            aria-disabled={disabled}
                                            className={`dropdown__option device-connection__option ${selected?.port === option.port ? 'is-selected' : ''} ${disabled ? 'is-disabled' : ''}`}
                                            onClick={() => { if (!disabled) selectPort(option); }}
                                        >
                                            <strong>{option.port}</strong>
                                            <span>{option.adapterId?.split(':').at(-1)}</span>
                                            {role && <span>{option.inUseBy ? `${label}占用中` : `上次连接${label}`}</span>}
                                        </div>
                                    );
                                })}
                            </Dropdown>
                        )}
                    </div>

                    {/* 按钮组：刷新 + 连接 */}
                    <div className="device-connection__actions">
                        <button
                            onClick={() => { closeDropdown(); void refresh(); }}
                            className="btn btn--md btn--secondary"
                            disabled={isConnecting || isLoading || loading}
                        >
                            <SpacedCjkText text="刷新" />
                        </button>

                        <button
                            onClick={() => { if (selected) onConnect(selected); }}
                            disabled={!selected || isConnecting || isLoading || loading}
                            className="btn btn--md btn--primary"
                        >
                            {isConnecting ? <SpacedCjkText text="连接中..." /> : <SpacedCjkText text="连接" />}
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    // === 已连接状态 ===
    return (
        <div className={`device-connection is-connected ${className}`}>
            <span className="device-connection__status"><SpacedCjkText text={`${deviceName}设备已连接`} /></span>
            <span className="device-connection__port"><SpacedCjkText text="端口" />: <strong>{selectedPort}</strong></span>
            {connectionInfo}
            <button
                onClick={onDisconnect}
                className="btn btn--sm btn--danger"
                disabled={isLoading}
            >
                <SpacedCjkText text="断开连接" />
            </button>
        </div>
    );
};

export default DeviceConnectionPanel;
