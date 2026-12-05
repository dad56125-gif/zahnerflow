import { groupReportCharts, reportChartImages } from './reportCharts';
import { environmentKey } from './reportEnvironment';
import { getReportStatusText, reportErrorDetails } from './reportPresentation';
import { formatDateTime, formatDuration } from './reportDataBuilder';
import { STATUS_ICON_NAMES, type ReportData } from './types';
import { UI_ICON_PATHS } from '../shared/uiIcons';

function formatFileDate(primaryIsoString: string, fallbackIsoString?: string): string {
  const date = new Date(primaryIsoString);
  if (!Number.isNaN(date.getTime())) {
    return date.toISOString().slice(0, 10).replace(/-/g, '');
  }

  if (fallbackIsoString) {
    const fallbackDate = new Date(fallbackIsoString);
    if (!Number.isNaN(fallbackDate.getTime())) {
      return fallbackDate.toISOString().slice(0, 10).replace(/-/g, '');
    }
  }

  const now = new Date();
  if (!Number.isNaN(now.getTime())) {
    return now.toISOString().slice(0, 10).replace(/-/g, '');
  }

  return 'unknown';
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanFilePart(value: string): string {
  return value.trim().replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, '_') || '未命名工作流';
}

function statusIconMarkup(status: string): string {
  const iconName = STATUS_ICON_NAMES[status];
  if (!iconName) return '';

  const icon = UI_ICON_PATHS[iconName];
  const primary = icon.primary
    .map((path) => `<path class="report-status-icon__primary" d="${path}"></path>`)
    .join('');
  const secondary = icon.secondary
    .map((path) => `<path class="report-status-icon__secondary" d="${path}"></path>`)
    .join('');

  return `<svg class="report-status-icon" viewBox="0 0 24 24" aria-hidden="true">${primary}${secondary}</svg>`;
}

function statusLabelMarkup(status: string): string {
  return `${statusIconMarkup(status)} ${getReportStatusText(status)}`;
}

export async function exportToPdf(reportData: ReportData, containerElement: HTMLElement): Promise<void> {
  const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
  const chartImages = reportChartImages(reportData.charts, containerElement);
  await document.fonts.ready;
  await Promise.all(Array.from(containerElement.querySelectorAll('img')).map((img) => img.decode()));
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const imageWidth = pageWidth - 20;
  let position = 10;
  // Render each section/figure separately to avoid browser canvas height limits on long reports.
  const blocks = containerElement.querySelectorAll<HTMLElement>(
    ':scope > .report__cover, :scope > .report__section:not(.report__section--charts), .report__section--charts > h2, .report__chart-card',
  );
  for (const block of blocks) {
    const blockWidth = block.getBoundingClientRect().width;
    const canvas = await html2canvas(block, {
      scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff',
      onclone: (document, element) => {
        for (const target of element.querySelectorAll<HTMLElement>('[data-report-chart]')) {
          const image = chartImages.find((chart) => chart.key === target.dataset.reportChart)?.image;
          if (image) {
            const img = document.createElement('img');
            img.src = image;
            img.style.width = '100%';
            img.style.height = 'auto';
            target.replaceWith(img);
          }
        }
        // Export outside the modal's scroll/mask ancestors, including off-screen figures.
        document.body.appendChild(element);
        Object.assign(element.style, { position: 'absolute', top: '0', left: '0',
          width: `${blockWidth}px`, margin: '0', transform: 'none' });
      },
    });
    let renderWidth = imageWidth;
    let renderHeight = canvas.height * imageWidth / canvas.width;
    if (renderHeight > pageHeight - 20) {
      renderWidth *= (pageHeight - 20) / renderHeight;
      renderHeight = pageHeight - 20;
    }
    if (position + renderHeight > pageHeight - 10 && position > 10) {
      pdf.addPage();
      position = 10;
    }
    pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 10, position, renderWidth, renderHeight);
    position += renderHeight + 5;
  }

  pdf.save(`实验报告_${cleanFilePart(reportData.workflowName)}_${formatFileDate(reportData.startTime, reportData.generatedAt)}.pdf`);
}

export function generateReportHtml(reportData: ReportData): string {
  reportData = { ...reportData, charts: reportData.charts.every((chart) => chart.image || chart.error) ? reportData.charts : reportChartImages(reportData.charts) };
  const errors = reportErrorDetails(reportData);
  const warningRows = reportData.warningDetails
    .map((warning) => `
      <tr>
        <td>${escapeHtml(warning.type || 'warning')}</td>
        <td>${escapeHtml(warning.message)}</td>
      </tr>
    `)
    .join('');

  return `
    <div class="report-container">
      <div class="report-cover">
        <h1 class="report-title">实验报告</h1>
        <div class="report-cover-divider"></div>
        <div class="report-cover-info">
          <p><strong>项目名称:</strong> ${escapeHtml(reportData.projectName || '-')}</p>
          <p><strong>样品名称:</strong> ${escapeHtml(reportData.individualName || '-')}</p>
          <p><strong>有效电极面积:</strong> ${reportData.electrodeAreaCm2 != null ? `${reportData.electrodeAreaCm2} cm²` : '未填写'}</p>
          <p><strong>工作流:</strong> ${escapeHtml(reportData.workflowName || '-')}</p>
          <p><strong>执行时间:</strong> ${formatDateTime(reportData.startTime)}</p>
          <p><strong>操作人员:</strong> ${escapeHtml(reportData.user || '-')}</p>
        </div>
      </div>
      <div class="report-section">
        <h2 class="report-section-title">执行摘要</h2>
        <table class="report-summary-table">
          <tbody>
            <tr><td>状态</td><td>${statusLabelMarkup(reportData.status)}</td></tr>
            ${errors.map((field) => `<tr><td>${escapeHtml(field.label)}</td><td>${escapeHtml(field.value)}</td></tr>`).join('')}
            <tr><td>开始时间</td><td>${formatDateTime(reportData.startTime)}</td></tr>
            <tr><td>结束时间</td><td>${formatDateTime(reportData.endTime)}</td></tr>
            <tr><td>总耗时</td><td>${formatDuration(reportData.durationSeconds)}</td></tr>
            <tr><td>警告数</td><td>${reportData.warnings}</td></tr>
            <tr><td>产物数</td><td>${reportData.artifacts}</td></tr>
            <tr><td>展开步骤数</td><td>${reportData.nodes.length}</td></tr>
          </tbody>
        </table>
      </div>
      ${reportData.charts.length ? `
      <div class="report-section">
        <h2 class="report-section-title">${reportData.charts.some(chart => chart.key === environmentKey) ? '实验曲线' : '测量曲线'}</h2>
        ${groupReportCharts(reportData.charts).map((group) => `<section><h3>${escapeHtml(group.title)}</h3>${group.charts.map((chart) => `<figure class="report-chart">
          <figcaption>${escapeHtml(chart.title)}</figcaption>
          ${chart.image ? `<img src="${escapeHtml(chart.image)}" alt="${escapeHtml(chart.title)}" width="720" height="480">` : ''}
          <p>${chart.error ? escapeHtml(chart.error) : `${chart.pointCount} 个数据点`}</p>
        </figure>`).join('')}</section>`).join('')}
      </div>` : ''}
      ${warningRows ? `
      <div class="report-section">
        <h2 class="report-section-title">警告记录</h2>
        <table>
          <thead><tr><th>类型</th><th>内容</th></tr></thead>
          <tbody>${warningRows}</tbody>
        </table>
      </div>
      ` : ''}
</div>
  `;
}

export function exportToHtml(reportData: ReportData, container?: HTMLElement): void {
  reportData = { ...reportData, charts: reportChartImages(reportData.charts, container) };
  const body = generateReportHtml(reportData);
  const page = `
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <title>实验报告_${escapeHtml(reportData.workflowName)}</title>
  <style>
    :root {
      --font-latin: "Oxanium", sans-serif;
      --font-number: "Oxanium", sans-serif;
      --font-cjk: "Noto Sans SC Variable", "Microsoft YaHei UI", sans-serif;
      --font-ui: "Oxanium", "Noto Sans SC Variable", "Microsoft YaHei UI", sans-serif;
      --font-ui-tracking: 0.018em;
    }
    body {
      font-family: var(--font-ui);
      letter-spacing: var(--font-ui-tracking);
      background: #f3f4f6;
      margin: 0;
      padding: 32px;
      color: #111827;
    }
    .report-container {
      max-width: 860px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 16px;
      box-shadow: 0 24px 48px rgba(15, 23, 42, 0.12);
      padding: 48px;
    }
    .report-cover {
      text-align: center;
      padding-bottom: 40px;
      border-bottom: 1px solid #e5e7eb;
    }
    .report-title {
      margin: 0 0 16px;
      font-size: 40px;
    }
    .report-cover-divider {
      width: 96px;
      height: 4px;
      margin: 0 auto 24px;
      background: linear-gradient(90deg, #0f766e, #0891b2);
      border-radius: 999px;
    }
    .report-cover-info {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px 24px;
      text-align: left;
      line-height: 1.9;
      overflow-wrap: anywhere;
    }
    .report-cover-info p { margin: 0; }
    @media (max-width: 600px) {
      .report-cover-info { grid-template-columns: 1fr; }
    }
    .report-chart { margin: 20px 0; break-inside: avoid; }
    .report-chart img { width: 100%; height: auto; }
    .report-section {
      margin-top: 40px;
    }
    .report-section-title {
      font-size: 24px;
      margin: 0 0 16px;
      color: #0f766e;
    }
    .report-status-icon {
      width: 14px;
      height: 14px;
      display: inline-block;
      vertical-align: -2px;
      margin-right: 4px;
    }
    .report-status-icon__primary,
    .report-status-icon__secondary {
      fill: none;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .report-status-icon__primary {
      stroke: currentColor;
    }
    .report-status-icon__secondary {
      stroke: #6b7280;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th, td {
      border: 1px solid #d1d5db;
      padding: 12px 16px;
      text-align: left;
      vertical-align: top;
    }
    th {
      background: #f9fafb;
    }
    small {
      color: #6b7280;
      line-height: 1.6;
    }
    .indent-level-1 td:first-child { padding-left: 32px; }
    .indent-level-2 td:first-child { padding-left: 48px; }
    .report-footer {
      margin-top: 48px;
      padding-top: 24px;
      border-top: 1px solid #e5e7eb;
      text-align: center;
      color: #6b7280;
    }
  </style>
</head>
<body>${body}</body>
</html>
  `;

  const blob = new Blob([page], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `实验报告_${cleanFilePart(reportData.workflowName)}_${formatFileDate(reportData.startTime, reportData.generatedAt)}.html`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
