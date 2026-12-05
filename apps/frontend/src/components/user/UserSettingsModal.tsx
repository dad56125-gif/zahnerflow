import { useAppStore, type BackgroundPalette } from '../../state/appStore';

import { workspaceGeneration, trackWorkspaceEdit, registerWorkspaceParticipant } from '../../tutorialEnvironment';
import { AvatarCropDialog } from './AvatarCropDialog';
import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { ModalLayer } from '../shared/OverlayLayer';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { useUser } from '../../state/userContextState';
import { runtimeClient } from '../../runtimeClient';
import { Dropdown } from '../shared/Dropdown';
import { useDropdownPosition } from '../shared/useDropdownPosition';
import { selectDesktopDirectory } from '../../desktopBridge';
import { SpacedCjkText } from '../common/SpacedCjkText';
import { UiIconSvg } from '../shared/UiIconSvg';
import { presetAvatarUrl, resolveAvatarSrc } from '../../utils/avatarAssets';

import type { UserSettings, UserSettingsResponse } from '@zahnerflow/types';

interface UserSettingsModalProps {
    isOpen: boolean;
    onClose: () => void;
}

interface ApiResponse {
    success: boolean;
    message?: string;
}

interface ProjectListResponse extends ApiResponse {
    projects?: string[];
    data?: string[];
}

const errorMessage = (error: unknown, fallback: string): string => (
    error instanceof Error && error.message ? error.message : fallback
);

type SettingsSection = 'filePath' | 'notification' | 'cloud';

const SECTION_LABELS: Record<SettingsSection, { label: string }> = {
    filePath: { label: '文件路径' },
    notification: { label: '通知设置' },
    cloud: { label: '个人偏好' }
};

const SettingsSectionIcon: React.FC<{ section: SettingsSection }> = ({ section }) => {
    const commonProps = {
        className: 'settings__nav-svg btn-svg-icon',
        viewBox: '0 0 24 24',
        'aria-hidden': true,
        focusable: false,
    } as const;

    switch (section) {
        case 'filePath':
            return (
                <svg {...commonProps}>
                    <path className="btn-svg-icon__primary" d="M3,20V5A1,1,0,0,1,4,4H8a1,1,0,0,1,.71.29l2.41,2.42a1,1,0,0,0,.71.29H17a1,1,0,0,1,1,1v3" />
                    <polygon className="btn-svg-icon__secondary" points="18 20 21 11 7 11 3 20 18 20" />
                </svg>
            );
        case 'notification':
            return (
                <svg {...commonProps}>
                    <path className="btn-svg-icon__secondary" d="M15,18H9a3,3,0,0,0,3,3h0A3,3,0,0,0,15,18Z" />
                    <path className="btn-svg-icon__primary" d="M18,9v4l1.38,1.38A2.12,2.12,0,0,1,17.88,18H6.12a2.12,2.12,0,0,1-1.5-3.62L6,13V9a6,6,0,0,1,6-6,6,6,0,0,1,2.88.73" />
                    <path className="btn-svg-icon__secondary" d="M14,6a3,3,0,0,0,3,3h0a3,3,0,0,0,3-3h0a3,3,0,0,0-3-3h0a3,3,0,0,0-3,3Z" />
                </svg>
            );
        case 'cloud':
            return (
                <svg {...commonProps}>
                    <circle className="btn-svg-icon__primary" cx="12" cy="7.5" r="4.5" />
                    <path className="btn-svg-icon__secondary" d="M12,13.5a8.5,8.5,0,0,0-8.5,8.5H20.5A8.5,8.5,0,0,0,12,13.5Z" />
                </svg>
            );
    }
};

const SettingsTitleIcon: React.FC = () => (
    <svg className="settings__title-svg btn-svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path className="btn-svg-icon__primary" d="M14,6.5A3.44,3.44,0,0,0,15.06,9H5.5a2.5,2.5,0,1,1,0-5h9.56A3.44,3.44,0,0,0,14,6.5Z" />
        <path className="btn-svg-icon__secondary" d="M21,6.2A3.49,3.49,0,0,0,15.06,4a3.5,3.5,0,0,0,2.44,6A3.49,3.49,0,0,0,21,6.8a1.51,1.51,0,0,0,0-.3A1.51,1.51,0,0,0,21,6.2Z" />
        <path className="btn-svg-icon__primary" d="M10,17.5A3.44,3.44,0,0,0,8.94,15H18.5a2.5,2.5,0,1,1,0,5H8.94A3.44,3.44,0,0,0,10,17.5Z" />
        <path className="btn-svg-icon__secondary" d="M3,17.8A3.49,3.49,0,0,0,8.94,20,3.5,3.5,0,0,0,6.5,14,3.49,3.49,0,0,0,3,17.2a2.26,2.26,0,0,0,0,.6Z" />
    </svg>
);

const BrowseFolderIcon: React.FC = () => (
    <svg className="btn-svg-icon path-input__browse-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path className="btn-svg-icon__primary" d="M3,20V5A1,1,0,0,1,4,4H8a1,1,0,0,1,.71.29l2.41,2.42a1,1,0,0,0,.71.29H17a1,1,0,0,1,1,1v3" />
        <polygon className="btn-svg-icon__secondary" points="18 20 21 11 7 11 3 20 18 20" />
        <circle className="path-input__dot" cx="20.25" cy="4.65" r="1.85" />
    </svg>
);

// 精确分类与排序：先摆放 30 个经典人头，再摆放 15 个经典动物头像
const CLASSIC_AVATARS = [
    // 30 个人头 (经典人类角色索引)
    5, 6, 7, 9, 10, 12, 14, 15, 16, 18, 21, 27, 29, 30, 34, 36, 37, 38, 40, 42, 44, 60, 61, 62, 63, 64, 65, 66, 67, 68,
    // 15 个动物头 (经典动物角色索引)
    1, 2, 3, 4, 8, 11, 13, 17, 19, 20, 22, 24, 25, 26, 31
];

export const UserSettingsModal: React.FC<UserSettingsModalProps> = ({
    isOpen,
    onClose
}) => {
    const { currentUser, currentProfileId, filePathConfig, setFilePathConfig, setCurrentUserAvatar } = useUser();
    const sessionPathRef = useRef(filePathConfig);
    sessionPathRef.current = filePathConfig;

    const backgroundPalette = useAppStore(state => state.backgroundPalette);
    const setBackgroundPalette = useAppStore(state => state.setBackgroundPalette);
    const [activeSection, setActiveSection] = useState<SettingsSection>('filePath');
    const [settings, setSettings] = useState<UserSettings | null>(null);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    // 项目列表状态
    const [projects, setProjects] = useState<string[]>([]);
    const projectDropdownButtonRef = useRef<HTMLButtonElement>(null);
    const projectDropdownPanelRef = useRef<HTMLDivElement>(null);

    // 字段错误状态
    const [fieldErrors, setFieldErrors] = useState<{
        basePath?: string;
        projectName?: string;
        individualName?: string;
    }>({});

    // 头像裁剪与预设相关状态
    const avatarInputRef = useRef<HTMLInputElement>(null);
    const skipNextAutoSaveRef = useRef<Record<string, boolean>>({});
    const settingsGenerationRef = useRef(workspaceGeneration);
    // 身份守卫：设置状态所属用户、当前用户与加载请求号，避免旧用户异步回包写到新用户。
    const profileRef = useRef(currentProfileId);
    profileRef.current = currentProfileId;
    const userLoadRequestRef = useRef(0);
    const [settingsUserId, setSettingsUserId] = useState<string | null>(null);
    const settingsUserIdRef = useRef<string | null>(null);
    // 裁剪会话身份：裁剪开始时的用户与工作区，确认时用于丢弃跨用户/跨工作区的过期头像。
    const cropIdentityRef = useRef<{ user: string; requestId: number } | null>(null);
    const [cropImage, setCropImage] = useState<string | null>(null);
    
    useLayoutEffect(() => registerWorkspaceParticipant(() => {
        const previous = { activeSection, settings, projects, error, fieldErrors, cropImage };
        const previousSettingsUserId = settingsUserId;
        const previousCropIdentity = cropIdentityRef.current;
        ++userLoadRequestRef.current;
        setActiveSection('filePath');
        setSettings(null);
        setSettingsUserId(null);
        settingsUserIdRef.current = null;
        cropIdentityRef.current = null;
        setProjects([]);
        setError('');
        setFieldErrors({});
        setCropImage(null);
        return () => {
            const requestId = ++userLoadRequestRef.current;
            setActiveSection(previous.activeSection);
            // The normal load effect reloads the real user's settings after leaving.
            skipNextAutoSaveRef.current = previousSettingsUserId ? { [previousSettingsUserId]: true } : {};
            setSettingsUserId(previousSettingsUserId);
            settingsUserIdRef.current = previousSettingsUserId;
            setSettings(previous.settings);
            setProjects(previous.projects);
            setError(previous.error);
            setFieldErrors(previous.fieldErrors);
            setCropImage(previous.cropImage);
            cropIdentityRef.current = previousCropIdentity ? { user: previousCropIdentity.user, requestId } : null;
        };
    }), [activeSection, settings, projects, error, fieldErrors, cropImage, settingsUserId]);

    // 裁剪框常数

    // 上传头像文件处理
    const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const requestProfileId = currentProfileId;
        const generation = workspaceGeneration;
        const requestId = userLoadRequestRef.current;
        const reader = new FileReader();
        reader.onload = () => {
            if (requestProfileId !== profileRef.current || generation !== workspaceGeneration || requestId !== userLoadRequestRef.current) return;
            if (typeof reader.result === 'string') {
                cropIdentityRef.current = { user: requestProfileId, requestId };
                setCropImage(reader.result);
            }
        };
        reader.readAsDataURL(file);
        
        // 重置 input 的 value，允许连续选择同一张图
        e.target.value = '';
    };

    const projectDropdown = useDropdownPosition({
        triggerRef: projectDropdownButtonRef,
        dropdownRef: projectDropdownPanelRef,
        offset: 8,
        minWidth: 220,
    });

    // 面板只消费后端统一校验结果，不维护另一套规则。
    const validationPathConfig = settings?.filePath;
    useEffect(() => {
        if (!isOpen || !validationPathConfig || settingsUserId !== currentProfileId) { setFieldErrors({}); return; }
        let active = true;
        const generation = workspaceGeneration;
        const requestProfileId = currentProfileId;
        setFieldErrors({});
        const timeoutId = window.setTimeout(() => {
            void runtimeClient.files.validateRunMetadata({ ownerName: currentUser, pathConfig: validationPathConfig })
                .then(result => {
                    if (active && generation === workspaceGeneration && requestProfileId === profileRef.current) setFieldErrors(result.fieldErrors);
                })
                .catch(() => {
                    if (active && generation === workspaceGeneration && requestProfileId === profileRef.current) setFieldErrors({ basePath: '校验失败，请确认后端连接正常后重试' });
                });
        }, 200);
        return () => { active = false; window.clearTimeout(timeoutId); };
    }, [isOpen, validationPathConfig, settingsUserId, currentUser, currentProfileId]);

    // 加载用户配置
    useEffect(() => {
        if (!isOpen || !currentProfileId) {
            // 关闭或无当前用户时立即失效旧身份并清空，防止旧用户配置继续渲染或回写。
            ++userLoadRequestRef.current;
            settingsUserIdRef.current = null;
            setSettingsUserId(null);
            setSettings(null);
            setProjects([]);
            cropIdentityRef.current = null;
            setCropImage(null);
            setSaving(false);
            setLoading(false);
            return;
        }

        let active = true;
        const generation = workspaceGeneration;
        const requestId = ++userLoadRequestRef.current;
        const requestProfileId = currentProfileId;
        const loadSettings = async () => {
            // 切换用户时立即清空旧用户残留，避免新用户短暂渲染旧配置，并阻断旧用户的防抖保存。
            setSettings(null);
            setSettingsUserId(null);
            settingsUserIdRef.current = null;
            cropIdentityRef.current = null;
            setCropImage(null);
            setProjects([]);
            setSaving(false);
            setLoading(true);
            setError('');
            try {
                const response = await runtimeClient.users.getSettings<UserSettingsResponse>(currentUser, requestProfileId);
                if (!active || requestId !== userLoadRequestRef.current || requestProfileId !== profileRef.current || generation !== workspaceGeneration) return;
                if (response.success && response.settings) {
                    settingsGenerationRef.current = generation;
                    skipNextAutoSaveRef.current[requestProfileId] = true;
                    settingsUserIdRef.current = requestProfileId;
                    setSettingsUserId(requestProfileId);
                    setSettings({ ...response.settings, filePath: { ...response.settings.filePath,
                        individualName: sessionPathRef.current.individualName,
                        electrodeAreaCm2: sessionPathRef.current.electrodeAreaCm2 } });
                }
            } catch (err) {
                console.error('Failed to load user settings:', err);
                if (active && requestId === userLoadRequestRef.current && requestProfileId === profileRef.current && generation === workspaceGeneration) {
                    setError('加载配置失败');
                }
            } finally {
                if (active && requestId === userLoadRequestRef.current && requestProfileId === profileRef.current && generation === workspaceGeneration) {
                    setLoading(false);
                }
            }
        };
        void loadSettings();
        return () => {
            active = false;
        };
    }, [currentUser, currentProfileId, isOpen]);

    // 加载项目列表
    const loadProjects = async () => {
        if (!currentUser) return;
        const requestProfileId = currentProfileId;
        const generation = workspaceGeneration;
        try {
            const response = await runtimeClient.files.projects<ProjectListResponse>(currentUser);
            if (requestProfileId !== profileRef.current || generation !== workspaceGeneration) return;
            if (response?.success) {
                const list = Array.isArray(response.projects)
                    ? response.projects
                    : (Array.isArray(response.data) ? response.data : []);
                setProjects(list);
            }
        } catch (err) {
            console.error('Failed to load projects:', err);
        }
    };

    // 删除项目
    const [pendingDeleteProject, setPendingDeleteProject] = useState<string | null>(null);

    const confirmDeleteProject = async (projectName: string) => {
        if (!currentUser) return;
        const requestProfileId = currentProfileId;
        const generation = workspaceGeneration;

        try {
            const response = await runtimeClient.files.deleteProject<ApiResponse>(projectName, currentUser);
            if (requestProfileId !== profileRef.current || generation !== workspaceGeneration) return;
            if (response?.success) {
                // 从列表中移除
                setProjects(prev => prev.filter(p => p !== projectName));
                // 如果删除的是当前选中的项目，清空选择
                if (settings?.filePath.projectName === projectName) {
                    updateFilePath('projectName', '');
                }
            }
        } catch (err) {
            console.error('Failed to delete project:', err);
        }
    };

    const handleDeleteProject = (projectName: string) => {
        if (!currentUser) return;
        setPendingDeleteProject(projectName);
    };

    // 打开系统文件夹选择器
    const handleBrowsePath = async () => {
        if (!currentUser) return;
        const requestProfileId = currentProfileId;
        const generation = workspaceGeneration;
        const currentUserStill = () => requestProfileId === profileRef.current && generation === workspaceGeneration;
        try {
            const desktopSelection = await selectDesktopDirectory();
            if (!currentUserStill()) return;
            if (desktopSelection?.path) {
                updateFilePath('basePath', desktopSelection.path);
                return;
            }
            if (desktopSelection?.canceled) {
                return;
            }

            const response = await runtimeClient.files.browseSystemPath();
            if (!currentUserStill()) return;
            if (response?.success && response?.path) {
                updateFilePath('basePath', response.path);
            } else if (response?.message === 'USER_CANCELLED') {
                // 用户取消，不做任何操作
            } else {
                console.warn('浏览路径失败:', response?.message);
            }
        } catch (err) {
            console.error('Failed to browse path:', err);
        }
    };

    // 自动保存（防抖）
    useEffect(() => {
        if (!settings || !currentProfileId || settingsGenerationRef.current !== workspaceGeneration) return;
        // 身份守卫：只允许保存当前已加载用户的配置，避免旧用户设置写入新用户。
        if (settingsUserIdRef.current !== currentProfileId || settingsUserId !== currentProfileId) return;
        if (skipNextAutoSaveRef.current[currentProfileId]) {
            skipNextAutoSaveRef.current[currentProfileId] = false;
            return;
        }

        const area = settings.filePath.electrodeAreaCm2;
        if (area != null && (!Number.isFinite(area) || area <= 0)) return;
        const settingsSnapshot = settings;
        const generation = settingsGenerationRef.current;
        const requestProfileId = currentProfileId;
        const requestId = userLoadRequestRef.current;
        const isCurrentSave = () => requestProfileId === profileRef.current && generation === workspaceGeneration && requestId === userLoadRequestRef.current;
        let settled!: () => void;
        trackWorkspaceEdit(new Promise<void>(resolve => { settled = resolve; }));
        const timeoutId = setTimeout(async () => {
            if (generation !== workspaceGeneration) { settled(); return; }
            if (!isCurrentSave()) { settled(); return; }
            setSaving(true);
            setError('');
            try {
                const response = await runtimeClient.users.saveSettings<ApiResponse>(currentUser, settingsSnapshot, requestProfileId);
                if (!isCurrentSave()) return;
                if (response.success) {
                    // 后端整包保存已经完成；这里只同步应用内缓存，避免再次写 filePath section。
                    // Current path state is updated on edit; a delayed save must not restore a reset sample.
                    setCurrentUserAvatar(settingsSnapshot.cloud.avatar || '');
                } else {
                    setError(response.message || '保存失败');
                }
            } catch (err) {
                console.error('Failed to save user settings:', err);
                if (isCurrentSave()) setError('保存配置失败');
            } finally {
                if (isCurrentSave()) setSaving(false);
                settled();
            }
        }, 800);

        return () => { clearTimeout(timeoutId); settled(); };
    }, [currentUser, currentProfileId, setCurrentUserAvatar, setFilePathConfig, settings, settingsUserId]);

    const updateFilePath = (field: keyof UserSettings['filePath'], value: string | number | null) => {
        if (!settings) return;
        const filePath = { ...settings.filePath,
            ...((field === 'individualName' || field === 'projectName') && settings.filePath[field] !== value ? { electrodeAreaCm2: null } : {}),
            [field]: value };
        setSettings({ ...settings, filePath });
        // Run requests must use the current sample even before the debounced save completes.
        setFilePathConfig(filePath, { persist: false });
    };

    const updateNotification = <K extends keyof UserSettings['notification']>(
        field: K,
        value: UserSettings['notification'][K],
    ) => {
        if (!settings) return;
        setSettings({
            ...settings,
            notification: { ...settings.notification, [field]: value }
        });
    };

    const updateCloud = <K extends keyof UserSettings['cloud']>(
        field: K,
        value: UserSettings['cloud'][K],
    ) => {
        if (!settings) return;
        setSettings({
            ...settings,
            cloud: { ...settings.cloud, [field]: value }
        });
    };

    const sectionOrder = Object.keys(SECTION_LABELS) as SettingsSection[];
    const activeSectionIndex = sectionOrder.indexOf(activeSection);
    const tabListStyle = {
        '--device-tab-index': Math.max(0, activeSectionIndex),
        '--device-tab-count': sectionOrder.length,
    } as React.CSSProperties;

    return (
        <ModalLayer
            open={isOpen}
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
            centered
            id="user-settings-overlay"
        >
            {({ close }) => (
                <>
                    <div className="settings">
                        {/* 头部 */}
                        <div className="settings__header modal__header">
                            <h3 className="device-title" aria-label="用户配置">
                                <span className="settings__title-icon"><SettingsTitleIcon /></span>
                                <SpacedCjkText text="用户配置" className="device-title__name cjk-spaced" />
                            </h3>
                            <div className="tabs">
                                <div className="tabs__list" style={tabListStyle}>
                                    {sectionOrder.map(section => (
                                        <button
                                            key={section}
                                            data-tutorial-anchor={`settings-tab-${section}`}
                                            className={`btn btn--secondary btn--sm tabs__trigger ${activeSection === section ? 'is-active' : ''}`}
                                            onClick={() => setActiveSection(section)}
                                        >
                                            <span className="settings__nav-icon"><SettingsSectionIcon section={section} /></span>
                                            <SpacedCjkText text={SECTION_LABELS[section].label} />
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="settings__header-actions">
                                <span className="current-user__badge">{currentUser}</span>
                                <button className="btn btn--sm btn--ghost btn--icon btn--rounded modal__close" onClick={close} title="关闭">✕</button>
                            </div>
                        </div>

                        <div className="settings__body">
                            {/* 右侧内容 */}
                            <div className="settings__content">
                                {loading ? (
                                    <div className="settings__loading">加载中...</div>
                                ) : error ? (
                                    <div className="settings__error">{error}</div>
                                ) : settings ? (
                                    <>
                                        {/* 文件路径配置 */}
                                        {activeSection === 'filePath' && (
                                            <div className="settings__section-content">

                                                <div className="settings__form-group">
                                                    <div className="settings__form-label-row">
                                                        <label>基础路径</label>
                                                        {fieldErrors.basePath && (
                                                            <span className="settings__field-error">{fieldErrors.basePath}</span>
                                                        )}
                                                    </div>
                                                    <div className="path-input__group">
                                                        <input
                                                            type="text"
                                                            data-tutorial-anchor="base-path" value={settings.filePath.basePath}
                                                            onChange={(e) => updateFilePath('basePath', e.target.value)}
                                                            placeholder="C:\data\archive"
                                                            className={`input ${fieldErrors.basePath ? 'input--error' : ''}`}
                                                        />
                                                        <button
                                                            type="button"
                                                            className="btn btn--md btn--secondary btn--icon btn--round path-input__browse-btn"
                                                            onClick={handleBrowsePath}
                                                            title="浏览文件夹"
                                                        >
                                                            <span className="btn-icon"><BrowseFolderIcon /></span>
                                                        </button>
                                                    </div>
                                                </div>

                                                <div className="settings__form-group">
                                                    <div className="settings__form-label-row">
                                                        <label>项目名称</label>
                                                        {fieldErrors.projectName && (
                                                            <span className="settings__field-error">{fieldErrors.projectName}</span>
                                                        )}
                                                    </div>
                                                    <div className="project-input__group">
                                                        <div className="project__dropdown-wrapper">
                                                            <button
                                                                ref={projectDropdownButtonRef}
                                                                type="button"
                                                                className="btn btn--sm btn--secondary btn--rounded project__select-btn"
                                                                onClick={() => {
                                                                    const willOpen = !projectDropdown.isOpen;
                                                                    projectDropdown.toggle();
                                                                    if (willOpen && projects.length === 0) {
                                                                        loadProjects();
                                                                    }
                                                                }}
                                                            >
                                                                <span>{settings.filePath.projectName || '选择项目...'}</span>
                                                                <svg className={`dropdown__arrow ${projectDropdown.isOpen ? 'is-rotated' : ''}`} viewBox="-10 -6 20 12" width="12" height="12">
                                                                    <path d="M -8 -3 L 0 5 L 8 -3" fill="none" stroke="var(--text-secondary)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                                                                </svg>
                                                            </button>
                                                            <Dropdown
                                                                isOpen={projectDropdown.isOpen}
                                                                isHiding={projectDropdown.isHiding}
                                                                onClose={projectDropdown.startClose}
                                                                position={{ ...projectDropdown.position, id: 'settings-project-dropdown' }}
                                                                pointerEvents="none"
                                                                triggerRef={projectDropdownButtonRef}
                                                            >
                                                                <div ref={projectDropdownPanelRef}>
                                                                    {settings.filePath.projectName && (
                                                                        <div
                                                                            className="project__dropdown-item"
                                                                            onClick={() => {
                                                                                updateFilePath('projectName', '');
                                                                                projectDropdown.startClose();
                                                                            }}
                                                                            style={{
                                                                                fontStyle: 'italic',
                                                                                color: 'var(--text-secondary)',
                                                                                borderBottom: '1px solid var(--glass-border)',
                                                                                minHeight: '26px',
                                                                                height: '26px',
                                                                                paddingTop: 0,
                                                                                paddingBottom: 0,
                                                                                fontSize: '12px',
                                                                                cursor: 'pointer',
                                                                                display: 'flex',
                                                                                alignItems: 'center',
                                                                                paddingLeft: 'var(--size-lg)',
                                                                                boxSizing: 'border-box'
                                                                            }}
                                                                        >
                                                                            <span><SpacedCjkText text="清除选择" /></span>
                                                                        </div>
                                                                    )}
                                                                    {projects.length > 0 ? (
                                                                        projects.map(p => (
                                                                            <div
                                                                                key={p}
                                                                                className={`project__dropdown-item ${p === settings.filePath.projectName ? 'is-active' : ''}`}
                                                                            >
                                                                                <span
                                                                                    className="project__name"
                                                                                    onClick={() => {
                                                                                        updateFilePath('projectName', p);
                                                                                        projectDropdown.startClose();
                                                                                    }}
                                                                                >
                                                                                    {p}
                                                                                </span>
                                                                                <button
                                                                                    className="btn btn--xs btn--ghost btn--icon btn--rounded project__delete-btn"
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        handleDeleteProject(p);
                                                                                    }}
                                                                                    title="删除项目"
                                                                                >
                                                                                    <span className="btn-icon">✕</span>
                                                                                </button>
                                                                            </div>
                                                                        ))
                                                                    ) : (
                                                                        <div className="project__dropdown-empty">暂无已有项目</div>
                                                                    )}
                                                                </div>
                                                            </Dropdown>
                                                        </div>
                                                        <input
                                                            type="text"
                                                            value={settings.filePath.projectName}
                                                            onChange={(e) => updateFilePath('projectName', e.target.value)}
                                                            placeholder="或输入新项目名"
                                                            className={`input ${fieldErrors.projectName ? 'input--error' : ''}`}
                                                        />
                                                    </div>
                                                </div>

                                                <div className="settings__form-group">
                                                    <div className="settings__form-label-row">
                                                        <label>样品编号</label>
                                                        {fieldErrors.individualName && (
                                                            <span className="settings__field-error">{fieldErrors.individualName}</span>
                                                        )}
                                                    </div>
                                                    <input
                                                        type="text"
                                                        value={settings.filePath.individualName}
                                                        onChange={(e) => updateFilePath('individualName', e.target.value)}
                                                        placeholder="输入样品编号"
                                                        className={`input ${fieldErrors.individualName ? 'input--error' : ''}`}
                                                    />
                                                </div>

                                                <div className="settings__form-group">
                                                    <label htmlFor="electrode-area">有效电极面积（cm²）</label>
                                                    <input id="electrode-area" data-tutorial-anchor="electrode-area" type="number" step="any"
                                                        value={settings.filePath.electrodeAreaCm2 ?? ''}
                                                        onChange={(e) => updateFilePath('electrodeAreaCm2', e.target.value === '' ? null : Number(e.target.value))}
                                                        placeholder="可留空，输入正数" className="input" />
                                                    {settings.filePath.electrodeAreaCm2 != null && (!Number.isFinite(settings.filePath.electrodeAreaCm2) || settings.filePath.electrodeAreaCm2 <= 0) &&
                                                        <span className="settings__field-error">有效电极面积必须为正数</span>}
                                                </div>

                                                <div className="path-preview">
                                                    <label>预览路径：</label>
                                                    <code>
                                                        {settings.filePath.basePath || 'C:\\data\\archive'}
                                                        \{settings.filePath.projectName || '{project}'}
                                                        \{settings.filePath.individualName || '{individual}'}
                                                        \{'{test_type}'}
                                                    </code>
                                                </div>
                                            </div>
                                        )}

                                        {/* 通知配置 */}
                                        {activeSection === 'notification' && (
                                            <div className="settings__section-content">
                                                <div className="settings__notification-row">
                                                    <div className="settings__toggle-row">
                                                        <span className="settings__smtp-title">
                                                            启用
                                                        </span>
                                                        <label className="setting-toggle">
                                                            <input
                                                                type="checkbox"
                                                                checked={settings.notification.enabled}
                                                                onChange={(e) => updateNotification('enabled', e.target.checked)}
                                                                aria-label="启用通知"
                                                            />
                                                            <div className="toggle-track">
                                                                <div className="toggle-thumb"></div>
                                                            </div>
                                                        </label>
                                                    </div>

                                                    <div className="settings__timing-row">
                                                        <span className="settings__smtp-title">
                                                            发送时机
                                                        </span>

                                                        <div className="settings__toggle-group">
                                                            <label className="setting-toggle">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={settings.notification.onComplete}
                                                                    onChange={(e) => updateNotification('onComplete', e.target.checked)}
                                                                />
                                                                <div className="toggle-track">
                                                                    <div className="toggle-thumb"></div>
                                                                </div>
                                                                <span className="toggle-label sub-toggle">完成时</span>
                                                            </label>

                                                            <label className="setting-toggle">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={settings.notification.onError}
                                                                    onChange={(e) => updateNotification('onError', e.target.checked)}
                                                                />
                                                                <div className="toggle-track">
                                                                    <div className="toggle-thumb"></div>
                                                                </div>
                                                                <span className="toggle-label sub-toggle">失败时</span>
                                                            </label>

                                                            <label className="setting-toggle">
                                                                <input
                                                                    type="checkbox"
                                                                    checked={settings.notification.onWarning}
                                                                    onChange={(e) => updateNotification('onWarning', e.target.checked)}
                                                                />
                                                                <div className="toggle-track">
                                                                    <div className="toggle-thumb"></div>
                                                                </div>
                                                                <span className="toggle-label sub-toggle">警告时</span>
                                                            </label>
                                                        </div>
                                                    </div>
                                                </div>

                                                {settings.notification.enabled && (
                                                    <div className="settings__smtp-section">
                                                        <div className="settings__form-row">
                                                            <div className="settings__form-group settings__form-group--flex-1">
                                                                <label>SMTP 服务器</label>
                                                                <input
                                                                    type="text"
                                                                    value={settings.notification.smtpServer || ''}
                                                                    onChange={(e) => updateNotification('smtpServer', e.target.value)}
                                                                    placeholder="smtp.qq.com"
                                                                    className="input"
                                                                />
                                                            </div>
                                                            <div className="settings__form-group settings__form-group--flex-1">
                                                                <label>SMTP 用户名（发件邮箱）</label>
                                                                <input
                                                                    type="text"
                                                                    value={settings.notification.smtpUser || ''}
                                                                    onChange={(e) => updateNotification('smtpUser', e.target.value)}
                                                                    placeholder="your@qq.com"
                                                                    className="input"
                                                                />
                                                            </div>
                                                        </div>

                                                        <div className="settings__form-row settings__form-row--no-margin">
                                                            <div className="settings__form-group settings__form-group--flex-2">
                                                                <label>SMTP 密码/授权码</label>
                                                                <input
                                                                    type="password"
                                                                    value={settings.notification.smtpPassword || ''}
                                                                    onChange={(e) => updateNotification('smtpPassword', e.target.value)}
                                                                    placeholder="授权码（非邮箱密码）"
                                                                    className="input"
                                                                />
                                                            </div>
                                                            <div className="settings__form-group settings__form-group--flex-1">
                                                                <label>端口</label>
                                                                <input
                                                                    type="number"
                                                                    value={settings.notification.smtpPort || 465}
                                                                    onChange={(e) => updateNotification('smtpPort', parseInt(e.target.value) || 465)}
                                                                    placeholder="465"
                                                                    className="input"
                                                                />
                                                            </div>
                                                        </div>
                                                        <p className="settings__hint-text">
                                                            QQ邮箱请使用授权码，可在 设置 → 账户 → POP3/SMTP服务 获取
                                                        </p>


                                                        <div className="settings__form-group">
                                                            <label>收件邮箱地址</label>
                                                            <input
                                                                type="email"
                                                                value={settings.notification.email}
                                                                onChange={(e) => updateNotification('email', e.target.value)}
                                                                placeholder="your@email.com"
                                                                className="input"
                                                            />
                                                        </div>

                                                        {/* 测试邮件按钮 */}
                                                        <div className="settings__smtp-action-row">
                                                            <button
                                                                type="button"
                                                                className="btn btn--sm btn--secondary test-email-btn"
                                                                onClick={async () => {
                                                                    const notify = useAppStore.getState().addNotification;
                                                                    if (!settings.notification.email) {
                                                                        notify({ type: 'warning', title: '配置不完整', message: '请先填写收件邮箱地址' });
                                                                        return;
                                                                    }
                                                                    if (!settings.notification.smtpServer || !settings.notification.smtpUser || !settings.notification.smtpPassword) {
                                                                        notify({ type: 'warning', title: '配置不完整', message: '请先填写完整的 SMTP 配置' });
                                                                        return;
                                                                    }
                                                                    try {
                                                                        if (!settingsUserId || settingsUserId !== currentProfileId) return;
                                                                        await runtimeClient.users.saveSettings(currentUser, settings, settingsUserId);
                                                                        const response = await runtimeClient.users.testEmail<ApiResponse>(currentUser, settingsUserId);
                                                                        if (response?.success) {
                                                                            notify({ type: 'success', title: '发送成功', message: '测试邮件已发送，请检查收件箱' });
                                                                        } else {
                                                                            notify({ type: 'error', title: '发送失败', message: response?.message || '未知错误' });
                                                                        }
                                                                    } catch (err: unknown) {
                                                                        notify({ type: 'error', title: '发送失败', message: errorMessage(err, '网络错误') });
                                                                    }
                                                                }}
                                                                disabled={!settings.notification.email || !settings.notification.smtpUser}
                                                            >
                                                                发送测试邮件
                                                            </button>
                                                            <p className="settings__hint-text settings__hint-text--no-margin">
                                                                点击后会使用上方配置发送测试邮件
                                                            </p>
                                                        </div>

                                                    </div>
                                                )}

                                            </div>
                                        )}

                                        {/* 个人偏好配置 */}
                                        {activeSection === 'cloud' && (
                                            <section className="settings__section-content settings__form-group" aria-label="背景配色">
                                                <div className="settings__form-label-row"><label id="background-palette-label">背景配色</label></div>
                                                <div className="settings-background__choices" role="group" aria-labelledby="background-palette-label">
                                                    {([['blue', '雾蓝'], ['mint', '薄荷'], ['pink', '樱粉'], ['mixed', '奶杏混色'], ['aurora', '经典极光']] as const).map(([id, label]) => (
                                                        <button key={id} type="button" className={"settings-background__pill settings-background__pill--" + id} aria-pressed={backgroundPalette === id} onClick={() => setBackgroundPalette(id as BackgroundPalette)}>
                                                            <span>{label}</span><span aria-hidden="true">{backgroundPalette === id ? '✓' : ''}</span>
                                                        </button>
                                                    ))}
                                                </div>
                                            </section>
                                        )}

                                        {activeSection === 'cloud' && (
                                            <section className="settings__section-content settings__form-group" aria-label="用户头像">
                                                <div className="settings__form-label-row"><label>用户头像</label></div>
                                                <div style={{ display: 'flex', gap: 'var(--size-md)', alignItems: 'flex-start' }}>

                                                {/* 1. 预览与标题区域 (左侧垂直排布，顶齐) */}
                                                <div 
                                                    style={{ 
                                                        display: 'flex', 
                                                        flexDirection: 'column', 
                                                        gap: 'var(--size-xs)', 
                                                        alignItems: 'center', 
                                                        flexShrink: 0,
                                                        marginTop: '2px'
                                                    }}
                                                >

                                                    
                                                    <div 
                                                        className="avatar-uploader__preview glass" 
                                                        style={{ 
                                                            width: '64px', 
                                                            height: '64px', 
                                                            borderRadius: '50%', 
                                                            border: 'none', 
                                                            display: 'flex', 
                                                            alignItems: 'center', 
                                                            justifyContent: 'center',
                                                            background: 'var(--glass-bg)',
                                                            overflow: 'hidden',
                                                            boxShadow: 'inset 0 0 10px rgba(255, 255, 255, 0.05)'
                                                        }}
                                                    >
                                                        {settings.cloud.avatar ? (
                                                            <img 
                                                                src={resolveAvatarSrc(settings.cloud.avatar)}
                                                                alt="Avatar Preview" 
                                                                style={{ 
                                                                    width: '100%', 
                                                                    height: '100%', 
                                                                    objectFit: 'cover' 
                                                                }} 
                                                            />
                                                        ) : (
                                                            <div style={{ color: 'var(--text-muted)' }}>
                                                                <UiIconSvg name="user" className="avatar-uploader__fallback-icon" style={{ width: '32px', height: '32px', opacity: 0.5 }} />
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>

                                                {/* 2. 预设头像网格选择区 (右侧 — 自动高度无滚动平铺，顶齐) */}
                                                <div 
                                                    className="avatar-presets__wrapper" 
                                                    style={{ 
                                                        flex: 1, 
                                                        minWidth: 0, 
                                                        display: 'flex', 
                                                        flexDirection: 'column'
                                                    }}
                                                >
                                                    <div 
                                                        className="avatar-presets__grid"
                                                        style={{
                                                            display: 'grid',
                                                            gridTemplateColumns: 'repeat(auto-fill, minmax(30px, 1fr))',
                                                            gap: 'var(--size-2xs)',
                                                            height: 'auto', 
                                                            padding: '2px'
                                                        }}
                                                    >
                                                        {/* 精确分类与排序：先摆放 30 个经典人头，再摆放 15 个动物头像 */}
                                                        {CLASSIC_AVATARS.map((presetNum) => {
                                                            const url = presetAvatarUrl(presetNum);
                                                            const isSelected = resolveAvatarSrc(settings.cloud.avatar) === url;
                                                            return (
                                                                <div
                                                                    key={presetNum}
                                                                    onClick={() => updateCloud('avatar', url)}
                                                                    style={{
                                                                        width: '30px',
                                                                        height: '30px',
                                                                        borderRadius: '4px',
                                                                        overflow: 'hidden',
                                                                        cursor: 'pointer',
                                                                        border: isSelected ? '2px solid var(--color-warning)' : '1px solid var(--glass-border)',
                                                                        background: 'var(--glass-bg)',
                                                                        transition: 'var(--transition)',
                                                                        transform: isSelected ? 'scale(1.05)' : 'none',
                                                                        boxShadow: isSelected ? '0 0 8px rgba(245, 158, 11, 0.4)' : 'none'
                                                                    }}
                                                                    className="avatar-preset__item"
                                                                >
                                                                    <img
                                                                        src={url}
                                                                        alt=""
                                                                        style={{
                                                                            width: '100%',
                                                                            height: '100%',
                                                                            objectFit: 'cover'
                                                                        }}
                                                                    />
                                                                </div>
                                                            );
                                                        })}

                                                        {/* 追加在末尾的 30x30 +号上传按钮 */}
                                                        <div
                                                            onClick={() => avatarInputRef.current?.click()}
                                                            style={{
                                                                width: '30px',
                                                                height: '30px',
                                                                borderRadius: '4px',
                                                                cursor: 'pointer',
                                                                border: '1.5px dashed var(--glass-border)',
                                                                background: 'rgba(255, 255, 255, 0.03)',
                                                                display: 'flex',
                                                                alignItems: 'center',
                                                                justifyContent: 'center',
                                                                transition: 'var(--transition)'
                                                            }}
                                                            className="avatar-preset__upload-btn"
                                                            title="上传自定义头像"
                                                        >
                                                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.6, color: 'var(--text-primary)' }}>
                                                                <line x1="12" y1="5" x2="12" y2="19"></line>
                                                                <line x1="5" y1="12" x2="19" y2="12"></line>
                                                            </svg>
                                                        </div>
                                                    </div>
                                                    
                                                    <input
                                                        type="file"
                                                        ref={avatarInputRef}
                                                        onChange={handleAvatarUpload}
                                                        accept="image/*"
                                                        style={{ display: 'none' }}
                                                    />

                                                    <p className="settings__hint-text" style={{ marginTop: 'var(--size-xs)', fontSize: 'var(--size-2xs)' }}>
                                                        支持常见图片格式，系统将自动像素化为 60x60 像素存储；或者您可以直接点击选择头像，点击列表末尾的 “+” 号可上传自定义图片。
                                                    </p>
                                                </div>
                                                </div>
                                            </section>
                                        )}
                                    </>
                                ) : (
                                    <div className="settings__empty">请先选择用户</div>
                                )}

                                <div className="settings__save-indicator">
                                    {saving ? (
                                        <span className="save-status saving">保存中...</span>
                                    ) : (
                                        <span className="save-status saved">✓ 自动保存</span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 头像裁剪悬浮层 */}
                    {cropImage && <AvatarCropDialog src={cropImage} onClose={() => { cropIdentityRef.current = null; setCropImage(null); }} onConfirm={avatar => {
                        const identity = cropIdentityRef.current;
                        cropIdentityRef.current = null;
                        // 裁剪确认必须仍属于同一用户与同一工作区，避免旧用户或退出教学后把头像写入当前用户。
                        if (identity && identity.user === profileRef.current && identity.requestId === userLoadRequestRef.current) {
                            updateCloud('avatar', avatar);
                        }
                        setCropImage(null);
                    }} />}
                    <ConfirmDialog
                        open={pendingDeleteProject !== null}
                        title="删除项目"
                        message={`确定要删除项目 "${pendingDeleteProject ?? ''}" 吗？`}
                        confirmText="删除"
                        variant="danger"
                        onOpenChange={(open) => { if (!open) setPendingDeleteProject(null); }}
                        onConfirm={() => { if (pendingDeleteProject) void confirmDeleteProject(pendingDeleteProject); }}
                    />
                </>
            )}
        </ModalLayer>
    );
};
