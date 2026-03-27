# 路线图

LIS 中间件错误语义归因器未来版本规划。

## v1.1.0（规划中）

### 错误匹配增强

#### FAISS 索引支持

基于向量相似度的快速错误匹配，使用 FAISS（Facebook AI Similarity Search）实现：

- **功能描述**：将历史错误案例和解决方案编码为向量，存入 FAISS 索引库，新错误通过向量相似度搜索快速找到相似案例和解决方案
- **实现方式**：
  - 使用嵌入模型（如 text-embedding-ada-002）将错误描述、错误码、堆栈信息编码为向量
  - 使用 FAISS IndexFlatIP（内积）或 IndexIVFFlat 建立索引
  - 支持按相似度阈值过滤，返回 Top-K 相似案例
- **预期收益**：
  - 常见错误响应时间从 LLM 调用延迟降至 <10ms
  - 降低 LLM API 调用成本
  - 提供可解释的"历史相似案例"作为归因参考

```typescript
// 伪代码示例
interface ErrorCase {
  errorCode: string;
  description: string;
  rootCause: string;
  solution: string;
  embeddings: number[];
}

// 索引操作
buildIndex(cases: ErrorCase[]): void;
searchSimilar(embeddings: number[], k: number): ErrorCase[];
```

#### 相似案例数据库

- 支持 SQLite 存储历史错误案例
- 提供案例 CRUD API
- 支持案例标注和反馈

### 交互增强

#### 增量学习机制

- 用户对归因结果的反馈（正确/错误）自动更新分类器
- 积累足够反馈后重新训练规则权重
- 无需重新标注全部数据

#### 可配置归因规则

- 支持用户自定义错误码到责任方的映射
- 支持规则优先级配置
- 支持规则生效时间窗口

### 报告增强

#### 自定义报告模板

- 支持用户定义报告模板（Handlebars）
- 支持自定义 Logo 和配色
- 支持多格式导出配置

## v1.2.0（规划中）

### 多数据源支持

#### 直接连接 LIS 系统

- 支持通过 ODBC/JDBC 连接 LIS 数据库
- 支持读取 LIS 错误日志表
- 支持定时自动同步

#### 监控系统集成

- 支持 Prometheus 指标导出
- 支持 Grafana Dashboard
- 支持钉钉/企业微信/飞书告警规则配置

### 高级分析

#### 趋势预测

- 基于历史错误模式预测未来错误趋势
- 识别周期性错误高峰
- 提前预警潜在问题

#### 根因分析增强

- 支持多维度下钻分析
- 自动生成故障传播链
- 提供修复优先级建议

### 协作功能

#### 团队工单管理

- 工单分配和跟踪
- 处理状态流转
- 内部讨论和备注

#### 知识库

- 自动从已解决工单提取知识
- 常见错误知识卡片
- 搜索和检索

## 长期规划

### 云服务化

- 提供 SaaS 版本，无需本地部署
- 多租户支持
- 订阅制收费

### 生态集成

- 集成更多 HIS/EMR 系统
- 支持更多消息协议（FHIR、MLLP）
- 开放 API 供第三方集成

## 已完成功能

- [x] v1.0.0 核心功能发布
  - [x] HL7 解析
  - [x] 错误分类归因
  - [x] LLM 语义增强
  - [x] 工单生成
  - [x] HTML/Markdown/JSON 报告
  - [x] CLI 工具
  - [x] API 服务器
  - [x] 批量处理
  - [x] 多语言支持
  - [x] 导出功能
  - [x] Webhook 通知
  - [x] 交互式 Web 面板

---

如果您有功能建议，请在 GitHub Issues 中提交！
