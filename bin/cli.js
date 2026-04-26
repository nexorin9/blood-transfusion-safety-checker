#!/usr/bin/env node

/**
 * 输血安全规则核查系统 - CLI 入口
 * 用法: transfusion-check [选项]
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// 获取项目根目录
const projectRoot = path.resolve(__dirname, '..');
const tsConfigPath = path.join(projectRoot, 'tsconfig.json');
const hasTsConfig = fs.existsSync(tsConfigPath);

// 判断运行环境
if (hasTsConfig && fs.existsSync(path.join(projectRoot, 'node_modules', 'ts-node'))) {
  // 使用 ts-node 运行 TypeScript 源码
  const tsNodePath = path.join(projectRoot, 'node_modules', '.bin', 'ts-node');
  const mainScript = path.join(projectRoot, 'src', 'cli', 'main.ts');

  const child = spawn(tsNodePath, [mainScript, ...process.argv.slice(2)], {
    cwd: projectRoot,
    stdio: 'inherit',
    shell: true,
  });

  child.on('exit', (code) => {
    process.exit(code || 0);
  });
} else {
  // 使用编译后的 JavaScript
  const distMain = path.join(projectRoot, 'dist', 'cli', 'main.js');

  if (!fs.existsSync(distMain)) {
    console.error('错误: 未找到编译后的代码。请先运行 npm run build 构建项目。');
    process.exit(1);
  }

  const child = spawn(process.execPath, [distMain, ...process.argv.slice(2)], {
    cwd: projectRoot,
    stdio: 'inherit',
    shell: true,
  });

  child.on('exit', (code) => {
    process.exit(code || 0);
  });
}
