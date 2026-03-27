# 贡献指南

感谢您对 LIS 中间件错误语义归因器的关注！欢迎提交 Issue 和 Pull Request。

## 开发环境设置

```bash
# 克隆项目
git clone <repository-url>
cd lis-error-semantic-mapper

# 安装依赖
npm install

# 构建项目
npm run build

# 运行测试
npm test
```

## 开发流程

### 1. 创建功能分支

```bash
git checkout -b feature/your-feature-name
# 或修复 bug
git checkout -b fix/your-bug-fix-name
```

### 2. 开发与测试

- 编写新功能时，请同时编写对应的单元测试
- 确保所有测试通过：`npm test`
- 确保 TypeScript 编译无错误：`npm run build`

### 3. 代码规范

- 使用 TypeScript，遵循项目现有的类型定义规范
- 所有公开接口需要在 `src/types/` 中定义相应接口
- CLI 命令添加 i18n 支持（中英文）
- 代码行数限制：
  - 单文件不超过 500 行
  - CLI 主入口不超过 300 行

### 4. 提交代码

```bash
git add .
git commit -m "feat: 添加新功能描述"
git push origin feature/your-feature-name
```

### 5. Commit 消息规范

使用 Angular 提交规范：

- `feat:` 新功能
- `fix:` 修复 bug
- `docs:` 文档更新
- `style:` 代码格式（不影响功能）
- `refactor:` 重构
- `test:` 测试相关
- `chore:` 构建/工具相关

## 项目结构

```
src/
├── cli.ts              # CLI 主入口
├── types/              # 类型定义（必须为公开接口添加类型）
├── parsers/            # 解析器
├── classifiers/        # 分类器
├── analyzers/          # 分析器
├── services/           # 服务（LLM 等）
├── generators/         # 生成器（工单、报告）
├── exporters/          # 导出器
├── notifiers/          # 通知器
├── processors/         # 处理器
├── i18n/              # 国际化
└── commands/           # CLI 命令模块
```

## 模块开发规范

### 新增解析器 (src/parsers/)

```typescript
// src/parsers/myParser.ts
import { ParserResult } from '../types/myParser.js';

export interface MyParserOptions {
  // 解析器选项
}

export function parseMyFormat(input: string, options?: MyParserOptions): ParserResult {
  // 解析逻辑
}
```

### 新增分类器 (src/classifiers/)

```typescript
// src/classifiers/myClassifier.ts
import { ErrorType, ErrorClassification } from '../types/attribution.js';

export function classifyError(error: Error): ErrorClassification {
  // 分类逻辑
}
```

### 新增生成器 (src/generators/)

```typescript
// src/generators/myGenerator.ts
export interface GeneratorOptions {
  // 生成器选项
}

export function generateOutput(data: InputData, options?: GeneratorOptions): string {
  // 生成逻辑
}
```

### 新增 CLI 命令 (src/commands/)

```typescript
// src/commands/myCommand.ts
import { Command } from 'commander';

export function registerMyCommand(program: Command): void {
  program
    .command('mycommand')
    .description('命令描述')
    .option('-o, --option <value>', '选项描述')
    .action(async (options) => {
      // 命令实现
    });
}
```

## 测试规范

### 单元测试

- 使用 Jest 作为测试框架
- 测试文件命名：`*.test.ts`
- 放在 `tests/` 目录下

```typescript
// tests/myParser.test.ts
import { describe, it, expect } from '@jest/globals';

describe('MyParser', () => {
  it('should parse valid input', () => {
    const result = parseMyFormat('valid input');
    expect(result).toBeDefined();
  });
});
```

### 集成测试

- 在 `tests/integration.test.ts` 中添加端到端测试
- 测试完整流程：解析 → 归因 → 生成 → 输出

## Issue 反馈

提交 Issue 时，请包含：

- Node.js 版本
- 操作系统
- 复现步骤
- 预期行为 vs 实际行为
- 相关日志或截图

## 问题解答

如有问题，请在 GitHub Issues 中提问，我会尽快回复。

感谢您的贡献！
