/**
 * ECharts 可视化报告生成器
 * 生成 HTML 格式的错误分析可视化报告
 */

import * as fs from 'fs';
import * as path from 'path';
import type {
  ReportData,
  PieChartData,
  PieChartItem,
  TimelineData,
  TimelinePoint,
  BarChartData,
  ErrorDetailRow,
  HTMLReportOptions
} from '../types/report.js';
import { ErrorAttribution, ErrorType } from '../types/attribution.js';
import type { WorkOrder, WorkOrderItem } from '../types/workorder.js';

/**
 * 构建错误类型分布饼图数据
 */
export function buildErrorDistributionData(attributions: ErrorAttribution[]): PieChartData {
  const counts: Record<string, number> = {};

  for (const attr of attributions) {
    const typeName = getErrorTypeName(attr.errorType);
    counts[typeName] = (counts[typeName] || 0) + 1;
  }

  const items: PieChartItem[] = Object.entries(counts).map(([name, value]) => ({
    name,
    value
  }));

  return {
    title: '错误类型分布',
    items
  };
}

/**
 * 构建责任方分布饼图数据
 */
export function buildResponsibilityData(attributions: ErrorAttribution[]): PieChartData {
  const counts: Record<string, number> = {};

  for (const attr of attributions) {
    const partyName = attr.responsibility.name;
    counts[partyName] = (counts[partyName] || 0) + 1;
  }

  const items: PieChartItem[] = Object.entries(counts).map(([name, value]) => ({
    name,
    value
  }));

  return {
    title: '责任方分布',
    items
  };
}

/**
 * 构建时序趋势数据
 */
export function buildTimelineData(attributions: ErrorAttribution[]): TimelineData {
  // 按时间分组
  const timeMap = new Map<string, TimelinePoint>();

  for (const attr of attributions) {
    // 从 MSA timestamp 提取日期
    const timestamp = attr.ack.msa.messageControlId.split('-')[0] || 'unknown';
    const dateMatch = timestamp.match(/^(\d{4})(\d{2})(\d{2})/);
    let dateKey = '未知时间';

    if (dateMatch) {
      dateKey = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
    } else {
      // 尝试从 raw 文本中提取时间
      const rawMatch = attr.ack.raw.match(/\|(\d{14})\|/);
      if (rawMatch) {
        const timeStr = rawMatch[1];
        dateKey = `${timeStr.slice(0, 4)}-${timeStr.slice(4, 6)}-${timeStr.slice(6, 8)}`;
      }
    }

    if (!timeMap.has(dateKey)) {
      timeMap.set(dateKey, {
        time: dateKey,
        count: 0,
        errorTypes: {}
      });
    }

    const point = timeMap.get(dateKey)!;
    point.count++;
    const typeName = getErrorTypeName(attr.errorType);
    point.errorTypes[typeName] = (point.errorTypes[typeName] || 0) + 1;
  }

  // 排序
  const points = Array.from(timeMap.values()).sort((a, b) =>
    a.time.localeCompare(b.time)
  );

  return {
    title: '错误时序趋势',
    points
  };
}

/**
 * 构建责任方按错误类型对比柱状图数据
 */
export function buildResponsibilityByErrorType(attributions: ErrorAttribution[]): BarChartData {
  // 获取所有责任方和错误类型
  const parties = new Set<string>();
  const errorTypes = new Set<string>();

  for (const attr of attributions) {
    parties.add(attr.responsibility.name);
    errorTypes.add(getErrorTypeName(attr.errorType));
  }

  // 构建堆叠柱状图数据
  const series: { name: string; data: number[] }[] = [];

  for (const type of errorTypes) {
    const data: number[] = [];
    for (const party of parties) {
      let count = 0;
      for (const attr of attributions) {
        if (attr.responsibility.name === party && getErrorTypeName(attr.errorType) === type) {
          count++;
        }
      }
      data.push(count);
    }
    series.push({ name: type, data });
  }

  return {
    title: '责任方错误类型对比',
    items: Array.from(parties).map(party => ({ name: party, value: 0 }))
  };
}

/**
 * 构建错误详情表格数据
 */
export function buildErrorDetails(attributions: ErrorAttribution[]): ErrorDetailRow[] {
  return attributions.map((attr, index) => {
    const msa = attr.ack.msa;
    const firstError = attr.ack.errors[0];

    return {
      id: `ERR-${String(index + 1).padStart(4, '0')}`,
      messageControlId: msa.messageControlId || 'N/A',
      errorCode: firstError?.errorCode || 'N/A',
      errorType: attr.errorType,
      responsibility: attr.responsibility.name,
      urgency: attr.urgency,
      severity: firstError?.severity || 'N/A',
      timestamp: extractTimestamp(attr.ack)
    };
  });
}

/**
 * 生成完整报告数据
 */
export function generateReportData(
  attributions: ErrorAttribution[],
  workOrders?: WorkOrder[]
): ReportData {
  const errorTypeDistribution = buildErrorDistributionData(attributions);
  const responsibilityDistribution = buildResponsibilityData(attributions);
  const timeline = buildTimelineData(attributions);
  const responsibilityByErrorType = buildResponsibilityByErrorType(attributions);
  const errorDetails = buildErrorDetails(attributions);

  // 汇总统计
  const byErrorType: Record<string, number> = {};
  const byResponsibility: Record<string, number> = {};
  let highPriorityCount = 0;
  const highPriorityItems: WorkOrderItem[] = [];

  for (const attr of attributions) {
    const typeName = getErrorTypeName(attr.errorType);
    byErrorType[typeName] = (byErrorType[typeName] || 0) + 1;
    byResponsibility[attr.responsibility.name] = (byResponsibility[attr.responsibility.name] || 0) + 1;

    if (attr.urgency <= 2) {
      highPriorityCount++;
    }
  }

  // 从工单中提取高优先级项
  if (workOrders) {
    for (const wo of workOrders) {
      for (const item of wo.items) {
        if (item.urgency <= 2) {
          highPriorityItems.push(item);
        }
      }
    }
  }

  return {
    title: 'LIS中间件错误分析报告',
    generatedAt: new Date().toLocaleString('zh-CN'),
    errorTypeDistribution,
    responsibilityDistribution,
    timeline,
    responsibilityByErrorType,
    errorDetails,
    highPriorityItems,
    summary: {
      totalErrors: attributions.length,
      totalWorkOrders: workOrders?.length || 0,
      highPriorityCount,
      byErrorType,
      byResponsibility
    }
  };
}

/**
 * 生成完整 HTML 报告
 */
export function generateHTMLReport(data: ReportData, options?: HTMLReportOptions): string {
  const themeColor = options?.themeColor || '#1a73e8';

  // 准备图表数据
  const errorTypePieData = JSON.stringify(data.errorTypeDistribution.items);
  const responsibilityPieData = JSON.stringify(data.responsibilityDistribution.items);

  // 时序图数据
  const timelineCategories = JSON.stringify(data.timeline.points.map(p => p.time));
  const timelineSeriesData = data.timeline.points.map(p => p.count);

  // 责任方按错误类型堆叠柱状图
  const parties = Array.from(new Set(data.errorDetails.map(d => d.responsibility)));
  const errorTypes = Array.from(new Set(data.errorDetails.map(d => getErrorTypeName(d.errorType))));

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${data.title}</title>
  <script src="https://cdn.jsdelivr.net/npm/echarts@5.4.3/dist/echarts.min.js"></script>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      background: #f5f7fa;
      color: #333;
      line-height: 1.6;
    }
    .container {
      max-width: 1400px;
      margin: 0 auto;
      padding: 20px;
    }
    .header {
      background: linear-gradient(135deg, ${themeColor}, #5c6bc0);
      color: white;
      padding: 30px;
      border-radius: 12px;
      margin-bottom: 24px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    }
    .header h1 {
      font-size: 28px;
      margin-bottom: 8px;
    }
    .header .subtitle {
      opacity: 0.9;
      font-size: 14px;
    }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }
    .stat-card {
      background: white;
      padding: 20px;
      border-radius: 10px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    }
    .stat-card .label {
      font-size: 13px;
      color: #666;
      margin-bottom: 6px;
    }
    .stat-card .value {
      font-size: 32px;
      font-weight: 700;
      color: ${themeColor};
    }
    .stat-card.high-priority .value {
      color: #e53935;
    }
    .charts-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(400px, 1fr));
      gap: 20px;
      margin-bottom: 24px;
    }
    .chart-card {
      background: white;
      border-radius: 10px;
      padding: 20px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    }
    .chart-card h3 {
      font-size: 16px;
      color: #333;
      margin-bottom: 16px;
      padding-bottom: 10px;
      border-bottom: 2px solid #f0f0f0;
    }
    .chart-container {
      height: 300px;
    }
    .timeline-chart {
      height: 250px;
    }
    .detail-section {
      background: white;
      border-radius: 10px;
      padding: 20px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
      margin-bottom: 24px;
    }
    .detail-section h3 {
      font-size: 16px;
      color: #333;
      margin-bottom: 16px;
      padding-bottom: 10px;
      border-bottom: 2px solid #f0f0f0;
    }
    .filter-bar {
      display: flex;
      gap: 12px;
      margin-bottom: 16px;
      flex-wrap: wrap;
    }
    .filter-bar select {
      padding: 8px 12px;
      border: 1px solid #ddd;
      border-radius: 6px;
      font-size: 13px;
      background: white;
      cursor: pointer;
    }
    .filter-bar select:hover {
      border-color: ${themeColor};
    }
    .table-wrapper {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th, td {
      padding: 12px;
      text-align: left;
      border-bottom: 1px solid #eee;
    }
    th {
      background: #f8f9fa;
      font-weight: 600;
      color: #555;
      position: sticky;
      top: 0;
    }
    tr:hover {
      background: #f8f9fa;
    }
    .badge {
      display: inline-block;
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 600;
    }
    .badge.data { background: #e3f2fd; color: #1565c0; }
    .badge.config { background: #fff3e0; color: #e65100; }
    .badge.network { background: #f3e5f5; color: #7b1fa2; }
    .badge.contract { background: #e8f5e9; color: #2e7d32; }
    .badge.p1 { background: #ffebee; color: #c62828; }
    .badge.p2 { background: #fff3e0; color: #ef6c00; }
    .badge.p3 { background: #e3f2fd; color: #1565c0; }
    .urgency-badge {
      display: inline-block;
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 600;
    }
    .urgency-1 { background: #ffcdd2; color: #b71c1c; }
    .urgency-2 { background: #ffecb3; color: #f57f17; }
    .urgency-3 { background: #c8e6c9; color: #2e7d32; }
    .urgency-4, .urgency-5 { background: #e0e0e0; color: #616161; }
    .footer {
      text-align: center;
      padding: 20px;
      color: #888;
      font-size: 12px;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${data.title}</h1>
      <div class="subtitle">生成时间: ${data.generatedAt}</div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="label">总错误数</div>
        <div class="value">${data.summary.totalErrors}</div>
      </div>
      <div class="stat-card">
        <div class="label">工单数</div>
        <div class="value">${data.summary.totalWorkOrders}</div>
      </div>
      <div class="stat-card high-priority">
        <div class="label">高优先级 (P1/P2)</div>
        <div class="value">${data.summary.highPriorityCount}</div>
      </div>
      <div class="stat-card">
        <div class="label">涉及责任方</div>
        <div class="value">${Object.keys(data.summary.byResponsibility).length}</div>
      </div>
    </div>

    <div class="charts-grid">
      <div class="chart-card">
        <h3>${data.errorTypeDistribution.title}</h3>
        <div id="errorTypePie" class="chart-container"></div>
      </div>
      <div class="chart-card">
        <h3>${data.responsibilityDistribution.title}</h3>
        <div id="responsibilityPie" class="chart-container"></div>
      </div>
    </div>

    <div class="detail-section">
      <h3>${data.timeline.title}</h3>
      <div id="timelineChart" class="timeline-chart"></div>
    </div>

    <div class="detail-section">
      <h3>错误详情列表</h3>
      <div class="filter-bar">
        <select id="filterErrorType">
          <option value="">全部错误类型</option>
          ${errorTypes.map(t => `<option value="${t}">${t}</option>`).join('')}
        </select>
        <select id="filterResponsibility">
          <option value="">全部责任方</option>
          ${parties.map(p => `<option value="${p}">${p}</option>`).join('')}
        </select>
        <select id="filterSeverity">
          <option value="">全部严重程度</option>
          <option value="E">错误 (E)</option>
          <option value="W">警告 (W)</option>
          <option value="I">信息 (I)</option>
        </select>
      </div>
      <div class="table-wrapper">
        <table id="errorTable">
          <thead>
            <tr>
              <th>ID</th>
              <th>消息ID</th>
              <th>错误码</th>
              <th>错误类型</th>
              <th>责任方</th>
              <th>紧急度</th>
              <th>严重度</th>
              <th>时间</th>
            </tr>
          </thead>
          <tbody>
            ${data.errorDetails.map(row => `
              <tr data-error-type="${getErrorTypeName(row.errorType)}"
                  data-responsibility="${row.responsibility}"
                  data-severity="${row.severity}">
                <td>${row.id}</td>
                <td>${row.messageControlId}</td>
                <td>${row.errorCode}</td>
                <td><span class="badge ${getErrorTypeCssClass(row.errorType)}">${getErrorTypeName(row.errorType)}</span></td>
                <td>${row.responsibility}</td>
                <td><span class="urgency-badge urgency-${row.urgency}">P${row.urgency}</span></td>
                <td>${row.severity}</td>
                <td>${row.timestamp}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>

    ${data.highPriorityItems.length > 0 ? `
    <div class="detail-section">
      <h3>高优先级工单</h3>
      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>工单ID</th>
              <th>问题概述</th>
              <th>责任人</th>
              <th>紧急度</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            ${data.highPriorityItems.map(item => `
              <tr>
                <td>${item.id}</td>
                <td>${item.problemSummary}</td>
                <td>${item.responsibleParty}</td>
                <td><span class="urgency-badge urgency-${item.urgency}">${getUrgencyName(item.urgency)}</span></td>
                <td>${item.status}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
    ` : ''}

    <div class="footer">
      由 LIS 中间件错误语义归因器自动生成
    </div>
  </div>

  <script>
    // 错误类型分布饼图
    var errorTypePie = echarts.init(document.getElementById('errorTypePie'));
    errorTypePie.setOption({
      tooltip: {
        trigger: 'item',
        formatter: '{b}: {c} ({d}%)'
      },
      legend: {
        orient: 'vertical',
        left: 'left'
      },
      series: [{
        type: 'pie',
        radius: ['40%', '70%'],
        avoidLabelOverlap: false,
        itemStyle: {
          borderRadius: 10,
          borderColor: '#fff',
          borderWidth: 2
        },
        label: {
          show: true,
          formatter: '{b}: {d}%'
        },
        data: ${errorTypePieData}
      }]
    });

    // 责任方分布饼图
    var responsibilityPie = echarts.init(document.getElementById('responsibilityPie'));
    responsibilityPie.setOption({
      tooltip: {
        trigger: 'item',
        formatter: '{b}: {c} ({d}%)'
      },
      legend: {
        orient: 'vertical',
        left: 'left'
      },
      series: [{
        type: 'pie',
        radius: ['40%', '70%'],
        avoidLabelOverlap: false,
        itemStyle: {
          borderRadius: 10,
          borderColor: '#fff',
          borderWidth: 2
        },
        label: {
          show: true,
          formatter: '{b}: {d}%'
        },
        data: ${responsibilityPieData}
      }]
    });

    // 时序趋势图
    var timelineChart = echarts.init(document.getElementById('timelineChart'));
    timelineChart.setOption({
      tooltip: {
        trigger: 'axis'
      },
      xAxis: {
        type: 'category',
        data: ${timelineCategories},
        boundaryGap: false
      },
      yAxis: {
        type: 'value',
        name: '错误数'
      },
      series: [{
        name: '错误数',
        type: 'line',
        smooth: true,
        areaStyle: {
          color: {
            type: 'linear',
            x: 0, y: 0, x2: 0, y2: 1,
            colorStops: [
              { offset: 0, color: 'rgba(26, 115, 232, 0.5)' },
              { offset: 1, color: 'rgba(26, 115, 232, 0.1)' }
            ]
          }
        },
        lineStyle: {
          color: '${themeColor}',
          width: 3
        },
        itemStyle: {
          color: '${themeColor}'
        },
        data: ${JSON.stringify(timelineSeriesData)}
      }]
    });

    // 表格筛选
    document.getElementById('filterErrorType').addEventListener('change', filterTable);
    document.getElementById('filterResponsibility').addEventListener('change', filterTable);
    document.getElementById('filterSeverity').addEventListener('change', filterTable);

    function filterTable() {
      var errorTypeFilter = document.getElementById('filterErrorType').value;
      var responsibilityFilter = document.getElementById('filterResponsibility').value;
      var severityFilter = document.getElementById('filterSeverity').value;

      var rows = document.querySelectorAll('#errorTable tbody tr');
      rows.forEach(function(row) {
        var show =
          (!errorTypeFilter || row.dataset.errorType === errorTypeFilter) &&
          (!responsibilityFilter || row.dataset.responsibility === responsibilityFilter) &&
          (!severityFilter || row.dataset.severity === severityFilter);
        row.style.display = show ? '' : 'none';
      });
    }

    // 响应窗口调整
    window.addEventListener('resize', function() {
      errorTypePie.resize();
      responsibilityPie.resize();
      timelineChart.resize();
    });
  </script>
</body>
</html>`;
}

/**
 * 保存 HTML 报告到文件
 */
export function saveHTMLReport(data: ReportData, outputPath: string, options?: HTMLReportOptions): void {
  const html = generateHTMLReport(data, options);
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(outputPath, html, 'utf-8');
}

// ============ 辅助函数 ============

function getErrorTypeName(errorType: ErrorType): string {
  const names: Record<ErrorType, string> = {
    [ErrorType.DATA_ISSUE]: '数据问题',
    [ErrorType.CONFIG_ISSUE]: '配置问题',
    [ErrorType.NETWORK_ISSUE]: '网络问题',
    [ErrorType.CONTRACT_ISSUE]: '接口契约问题'
  };
  return names[errorType] || String(errorType);
}

function getErrorTypeCssClass(errorType: ErrorType): string {
  const classes: Record<ErrorType, string> = {
    [ErrorType.DATA_ISSUE]: 'data',
    [ErrorType.CONFIG_ISSUE]: 'config',
    [ErrorType.NETWORK_ISSUE]: 'network',
    [ErrorType.CONTRACT_ISSUE]: 'contract'
  };
  return classes[errorType] || '';
}

function getUrgencyName(urgency: number): string {
  const names: Record<number, string> = {
    1: 'P1-紧急',
    2: 'P2-高',
    3: 'P3-中',
    4: 'P4-低',
    5: 'P5-计划'
  };
  return names[urgency] || `P${urgency}`;
}

function extractTimestamp(ack: import('../types/hl7.js').HL7Ack): string {
  // 尝试从 MSH 段的第7个字段提取时间（HL7标准格式）
  // MSH|^~\&|SendingApp|SendingFac|ReceivingApp|ReceivingFac|20260328120000||...
  const mshFields = ack.raw.split('|');
  if (mshFields.length >= 7 && mshFields[6] && /^\d{14}$/.test(mshFields[6])) {
    const timeStr = mshFields[6];
    return `${timeStr.slice(0, 4)}-${timeStr.slice(4, 6)}-${timeStr.slice(6, 8)} ${timeStr.slice(8, 10)}:${timeStr.slice(10, 12)}:${timeStr.slice(12, 14)}`;
  }

  // 尝试从原始文本提取时间（pipe包裹的14位数字）
  const rawMatch = ack.raw.match(/\|(\d{14})\|/);
  if (rawMatch && rawMatch[1]) {
    const timeStr = rawMatch[1];
    return `${timeStr.slice(0, 4)}-${timeStr.slice(4, 6)}-${timeStr.slice(6, 8)} ${timeStr.slice(8, 10)}:${timeStr.slice(10, 12)}:${timeStr.slice(12, 14)}`;
  }

  return '未知时间';
}


