/**
 * 输血安全规则核查系统 - HTML报告生成器
 */

import { OverallCheckResult, StatsSummary } from '../types/result';
import { SeverityLevel } from '../types/rule';
import * as fs from 'fs';
import * as path from 'path';

/**
 * HTML报告生成器类
 */
export class HtmlReporter {
  private outputDir: string;

  constructor(outputDir: string = 'output') {
    this.outputDir = outputDir;
    // 确保输出目录存在
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }
  }

  /**
   * 生成完整HTML报告
   */
  public generateReport(
    results: OverallCheckResult[],
    stats?: StatsSummary
  ): string {
    const passedCount = results.filter(r => r.allPassed).length;
    const blockedCount = results.length - passedCount;
    const passRate = results.length > 0 ? (passedCount / results.length * 100).toFixed(1) : '0';

    const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>输血安全规则核查报告</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: #f5f7fa;
      color: #333;
      line-height: 1.6;
      padding: 20px;
    }
    .container {
      max-width: 1200px;
      margin: 0 auto;
    }
    .header {
      background: linear-gradient(135deg, #1a73e8 0%, #0d47a1 100%);
      color: white;
      padding: 30px;
      border-radius: 12px;
      margin-bottom: 24px;
      box-shadow: 0 4px 12px rgba(26, 115, 232, 0.3);
    }
    .header h1 {
      font-size: 28px;
      margin-bottom: 8px;
    }
    .header .subtitle {
      opacity: 0.9;
      font-size: 14px;
    }
    .stats-row {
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
      text-align: center;
    }
    .stat-card.passed {
      border-left: 4px solid #4caf50;
    }
    .stat-card.blocked {
      border-left: 4px solid #f44336;
    }
    .stat-card.rate {
      border-left: 4px solid #2196f3;
    }
    .stat-card .number {
      font-size: 36px;
      font-weight: bold;
      margin-bottom: 4px;
    }
    .stat-card.passed .number { color: #4caf50; }
    .stat-card.blocked .number { color: #f44336; }
    .stat-card.rate .number { color: #2196f3; }
    .stat-card .label {
      color: #666;
      font-size: 14px;
    }
    .filter-bar {
      background: white;
      padding: 16px;
      border-radius: 10px;
      margin-bottom: 20px;
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      align-items: center;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    }
    .filter-bar label {
      font-weight: 500;
    }
    .filter-bar select, .filter-bar input {
      padding: 8px 12px;
      border: 1px solid #ddd;
      border-radius: 6px;
      font-size: 14px;
    }
    .filter-bar button {
      padding: 8px 16px;
      background: #1a73e8;
      color: white;
      border: none;
      border-radius: 6px;
      cursor: pointer;
      font-size: 14px;
    }
    .filter-bar button:hover {
      background: #1557b0;
    }
    .filter-bar button.active {
      background: #0d47a1;
    }
    .results-table {
      background: white;
      border-radius: 10px;
      overflow: hidden;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th {
      background: #f8f9fa;
      padding: 14px 12px;
      text-align: left;
      font-weight: 600;
      color: #555;
      border-bottom: 2px solid #e0e0e0;
      position: sticky;
      top: 0;
    }
    td {
      padding: 12px;
      border-bottom: 1px solid #eee;
    }
    tr:hover {
      background: #f8f9fa;
    }
    .status {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 500;
    }
    .status.pass {
      background: #e8f5e9;
      color: #2e7d32;
    }
    .status.block {
      background: #ffebee;
      color: #c62828;
    }
    .severity {
      display: inline-block;
      padding: 3px 8px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 500;
    }
    .severity.critical {
      background: #ffcdd2;
      color: #b71c1c;
    }
    .severity.blocking {
      background: #ffcdd2;
      color: #b71c1c;
    }
    .severity.warning {
      background: #fff9c4;
      color: #f57f17;
    }
    .severity.info {
      background: #e3f2fd;
      color: #1565c0;
    }
    .urgency {
      padding: 2px 6px;
      border-radius: 3px;
      font-size: 11px;
    }
    .urgency.emergency {
      background: #ffcdd2;
      color: #b71c1c;
    }
    .urgency.critical {
      background: #f3e5f5;
      color: #7b1fa2;
    }
    .urgency.normal {
      background: #e8f5e9;
      color: #2e7d32;
    }
    .blocked-reason {
      max-width: 300px;
      font-size: 13px;
      color: #c62828;
    }
    .time {
      color: #888;
      font-size: 12px;
    }
    .detail-row {
      background: #fff8e1;
      font-size: 13px;
    }
    .detail-row td {
      padding: 10px 12px;
      color: #555;
    }
    .pagination {
      display: flex;
      justify-content: center;
      gap: 8px;
      margin-top: 20px;
    }
    .pagination button {
      padding: 8px 14px;
      border: 1px solid #ddd;
      background: white;
      border-radius: 6px;
      cursor: pointer;
    }
    .pagination button:hover {
      background: #f0f0f0;
    }
    .pagination button.active {
      background: #1a73e8;
      color: white;
      border-color: #1a73e8;
    }
    .pagination button:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
    .chart-container {
      background: white;
      padding: 20px;
      border-radius: 10px;
      margin-bottom: 20px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
    }
    .chart-row {
      display: flex;
      gap: 20px;
      flex-wrap: wrap;
    }
    .chart-box {
      flex: 1;
      min-width: 300px;
    }
    .bar-chart {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      height: 150px;
      padding: 10px 0;
    }
    .bar {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .bar-fill {
      width: 100%;
      background: linear-gradient(180deg, #1a73e8 0%, #0d47a1 100%);
      border-radius: 4px 4px 0 0;
      transition: height 0.3s ease;
    }
    .bar-label {
      font-size: 11px;
      color: #666;
      margin-top: 4px;
      text-align: center;
    }
    .bar-value {
      font-size: 12px;
      font-weight: 600;
      color: #333;
    }
    .footer {
      text-align: center;
      margin-top: 30px;
      color: #888;
      font-size: 12px;
    }
    .no-data {
      text-align: center;
      padding: 60px 20px;
      color: #888;
    }
    .no-data .icon {
      font-size: 48px;
      margin-bottom: 16px;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>🩸 输血安全规则核查报告</h1>
      <div class="subtitle">生成时间: ${new Date().toLocaleString('zh-CN')}</div>
    <div class="stats-row">
      <div class="stat-card passed">
        <div class="number">${passedCount}</div>
        <div class="label">通过数</div>
      </div>
      <div class="stat-card blocked">
        <div class="number">${blockedCount}</div>
        <div class="label">拦截数</div>
      </div>
      <div class="stat-card rate">
        <div class="number">${passRate}%</div>
        <div class="label">通过率</div>
      </div>
      <div class="stat-card">
        <div class="number">${results.length}</div>
        <div class="label">总核查数</div>
      </div>
    </div>

    <div class="filter-bar">
      <label>显示筛选:</label>
      <button class="active" onclick="filterResults('all')">全部</button>
      <button onclick="filterResults('passed')">仅通过</button>
      <button onclick="filterResults('blocked')">仅拦截</button>
      <label style="margin-left: 20px;">严重级别:</label>
      <select id="severityFilter" onchange="filterResults('all')">
        <option value="all">全部</option>
        <option value="HIGH">高危</option>
        <option value="MEDIUM">中危</option>
        <option value="LOW">低危</option>
      </select>
    </div>

    <div class="chart-container">
      <div class="chart-row">
        <div class="chart-box">
          <h3 style="margin-bottom: 16px;">📊 通过/拦截分布</h3>
          <div class="bar-chart">
            <div class="bar">
              <div class="bar-fill" style="height: ${passedCount > 0 ? Math.max(passedCount / results.length * 120, 10) : 0}px; background: linear-gradient(180deg, #4caf50 0%, #2e7d32 100%);"></div>
              <div class="bar-value">${passedCount}</div>
              <div class="bar-label">通过</div>
            </div>
            <div class="bar">
              <div class="bar-fill" style="height: ${blockedCount > 0 ? Math.max(blockedCount / results.length * 120, 10) : 0}px; background: linear-gradient(180deg, #f44336 0%, #c62828 100%);"></div>
              <div class="bar-value">${blockedCount}</div>
              <div class="bar-label">拦截</div>
            </div>
          </div>
        </div>
        <div class="chart-box">
          <h3 style="margin-bottom: 16px;">⚠️ 拦截规则统计</h3>
          ${this.generateRuleStatsHtml(results)}
        </div>
      </div>
    </div>

    <div class="results-table">
      <table>
        <thead>
          <tr>
            <th>申请单ID</th>
            <th>患者ID</th>
            <th>血型</th>
            <th>血品类型</th>
            <th>用量</th>
            <th>紧急度</th>
            <th>状态</th>
            <th>拦截规则</th>
            <th>核查时间</th>
          </tr>
        </thead>
        <tbody id="resultsBody">
          ${this.generateTableRows(results)}
        </tbody>
      </table>
    </div>

    <div class="footer">
      <p>输血安全规则核查系统 | Blood Transfusion Safety Checker</p>
      <p>本报告由系统自动生成，仅供核查参考</p>
    </div>
  </div>

  <script>
    function filterResults(filter) {
      const buttons = document.querySelectorAll('.filter-bar button');
      buttons.forEach(btn => btn.classList.remove('active'));
      event.target.classList.add('active');

      const rows = document.querySelectorAll('tbody tr:not(.detail-row)');
      rows.forEach(row => {
        const isBlocked = row.dataset.status === 'blocked';
        if (filter === 'all') {
          row.style.display = '';
        } else if (filter === 'passed') {
          row.style.display = isBlocked ? 'none' : '';
        } else if (filter === 'blocked') {
          row.style.display = isBlocked ? '' : 'none';
        }
      });
    }

    function toggleDetail(requestId) {
      const detailRow = document.querySelector('tr[data-detail="' + requestId + '"]');
      if (detailRow) {
        detailRow.style.display = detailRow.style.display === 'none' ? '' : 'none';
      }
    }
  </script>
</body>
</html>`;

    return html;
  }

  /**
   * 生成表格行HTML
   */
  private generateTableRows(results: OverallCheckResult[]): string {
    if (results.length === 0) {
      return '<tr><td colspan="9" class="no-data"><div class="icon">📋</div>暂无核查数据</td></tr>';
    }

    return results.map(result => {
      const statusClass = result.allPassed ? 'pass' : 'block';
      const statusText = result.allPassed ? '通过' : '拦截';
      const urgency = result.requestSummary?.urgency || '常规';
      const urgencyClass = urgency === '危重' ? 'critical' : urgency === '急诊' ? 'emergency' : 'normal';

      // 收集拦截规则信息
      const blockedRules = result.results
        .filter(r => !r.passed)
        .map(r => `${r.ruleId}: ${r.ruleName}`)
        .join(', ');

      return `
        <tr data-status="${result.allPassed ? 'passed' : 'blocked'}" onclick="toggleDetail('${result.requestId}')" style="cursor: pointer;">
          <td>${result.requestId}</td>
          <td>${result.patientId}</td>
          <td>${result.requestSummary?.aboType || '-'}${result.requestSummary?.rhType || ''}</td>
          <td>${result.requestSummary?.bloodProductType || '-'}</td>
          <td>${result.requestSummary?.volume || '-'}单位</td>
          <td><span class="urgency ${urgencyClass}">${urgency}</span></td>
          <td><span class="status ${statusClass}">${statusText}</span></td>
          <td class="blocked-reason">${blockedRules || '-'}</td>
          <td class="time">${result.checkedAt}</td>
        </tr>
        <tr class="detail-row" data-detail="${result.requestId}" style="display: none;">
          <td colspan="9">
            <strong>核查详情:</strong><br/>
            ${result.allPassed ? '✓ 所有规则均已通过核查' : this.generateBlockedDetails(result)}
          </td>
        </tr>
      `;
    }).join('');
  }

  /**
   * 生成拦截详情HTML
   */
  private generateBlockedDetails(result: OverallCheckResult): string {
    const blockedRules = result.results.filter(r => !r.passed);
    return blockedRules.map(rule => {
      const severityClass = rule.severity.toLowerCase();
      let chainHtml = '';
      if (rule.chain && rule.chain.length > 0) {
        chainHtml = `
          <div style="margin-top: 8px; padding: 8px; background: #fff3e0; border-radius: 4px; font-size: 13px;">
            <div style="font-weight: bold; margin-bottom: 4px; color: #e65100;">完整消息链:</div>
            ${rule.chain.map((node, idx) => `
              <div style="margin-left: ${idx > 0 ? '12' : '0'}px; padding: 2px 0;">
                <span style="color: #888;">[${idx + 1}]</span> ${node.message}
              </div>
            `).join('')}
          </div>
        `;
      }
      return `
        <div style="margin: 8px 0; padding: 8px; background: #ffebee; border-radius: 4px;">
          <span class="severity ${severityClass}">${this.getSeverityText(rule.severity)}</span>
          <strong>${rule.ruleId}: ${rule.ruleName}</strong><br/>
          原因: ${rule.blockedReason || '未提供'}<br/>
          ${rule.suggestedAction ? '建议: ' + rule.suggestedAction + '<br/>' : ''}
          ${rule.reference ? '依据: ' + rule.reference + '<br/>' : ''}
          ${chainHtml}
        </div>
      `;
    }).join('');
  }

  /**
   * 生成规则统计HTML
   */
  private generateRuleStatsHtml(results: OverallCheckResult[]): string {
    const ruleStats: Record<string, number> = {};
    results.forEach(r => {
      r.results.forEach(rule => {
        if (!rule.passed) {
          const key = `${rule.ruleId}: ${rule.ruleName}`;
          ruleStats[key] = (ruleStats[key] || 0) + 1;
        }
      });
    });

    const sortedRules = Object.entries(ruleStats)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    if (sortedRules.length === 0) {
      return '<div style="color: #888;">暂无拦截记录</div>';
    }

    const maxCount = sortedRules[0][1];

    return sortedRules.map(([rule, count]) => {
      const barWidth = (count / maxCount * 100).toFixed(0);
      return `
        <div style="margin-bottom: 8px;">
          <div style="font-size: 13px; margin-bottom: 2px;">${rule}</div>
          <div style="display: flex; align-items: center; gap: 8px;">
            <div style="flex: 1; background: #eee; border-radius: 4px; height: 20px;">
              <div style="width: ${barWidth}%; background: linear-gradient(90deg, #ff7043 0%, #f44336 100%); height: 100%; border-radius: 4px;"></div>
            </div>
            <span style="font-weight: 600; min-width: 30px;">${count}次</span>
          </div>
        </div>
      `;
    }).join('');
  }

  /**
   * 获取严重级别中文文本
   */
  private getSeverityText(severity: SeverityLevel): string {
    switch (severity) {
      case SeverityLevel.CRITICAL: return '严重';
      case SeverityLevel.BLOCKING: return '拦截';
      case SeverityLevel.WARNING: return '警告';
      case SeverityLevel.INFO: return '提示';
      default: return '未知';
    }
  }

  /**
   * 保存报告到文件
   */
  public saveReport(html: string, filename?: string): string {
    const name = filename || `report-${Date.now()}.html`;
    const filepath = path.join(this.outputDir, name);
    fs.writeFileSync(filepath, html, 'utf-8');
    return filepath;
  }

  /**
   * 生成单条结果的HTML片段（用于实时展示）
   */
  public generateSingleResultHtml(result: OverallCheckResult): string {
    const statusClass = result.allPassed ? 'pass' : 'block';
    const statusText = result.allPassed ? '✓ 通过' : '✗ 拦截';
    const statusColor = result.allPassed ? '#4caf50' : '#f44336';

    const blockedResults = result.results.filter(r => !r.passed);
    let detailsHtml = '';
    if (blockedResults.length > 0) {
      detailsHtml = `
        <div style="margin-top: 8px; font-size: 13px;">
          ${blockedResults.map(r => {
            let chainPart = '';
            if (r.chain && r.chain.length > 0) {
              chainPart = r.chain.map((node, idx) => `<div style="margin-left: 8px; font-size: 12px; color: #888;">[${idx + 1}] ${node.message}</div>`).join('');
            }
            return `
              <div style="color: #c62828; margin-bottom: 4px;">
                ⚠ ${r.ruleId}: ${r.blockedReason}
                ${r.suggestedAction ? `<div style="color: #555; margin-left: 8px;">→ ${r.suggestedAction}</div>` : ''}
                ${r.reference ? `<div style="color: #888; margin-left: 8px;">依据: ${r.reference}</div>` : ''}
                ${chainPart ? `<div style="margin-top: 4px;">${chainPart}</div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    return `
      <div style="background: white; border-radius: 8px; padding: 16px; margin-bottom: 12px; border-left: 4px solid ${statusColor}; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
          <span style="font-weight: bold; font-size: 16px;">${result.requestId}</span>
          <span class="status ${statusClass}">${statusText}</span>
        </div>
        <div style="font-size: 13px; color: #666;">
          患者: ${result.patientId} |
          ${result.requestSummary?.aboType || ''}${result.requestSummary?.rhType || ''} |
          ${result.requestSummary?.bloodProductType || ''} |
          ${result.requestSummary?.volume || '-'}单位
        </div>
        ${!result.allPassed ? detailsHtml : ''}
      </div>
    `;
  }
}

export default HtmlReporter;