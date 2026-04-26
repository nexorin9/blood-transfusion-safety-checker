#!/bin/bash
# 输血安全规则引擎 - 集成测试运行脚本
# 用法: ./test-runner.sh

set -e

echo "========================================"
echo "  输血安全规则引擎 - 集成测试"
echo "========================================"
echo ""

# 检查Node.js环境
if ! command -v node &> /dev/null; then
    echo "错误: 未找到Node.js，请先安装Node.js (>=14)"
    exit 1
fi

# 检查项目依赖
if [ ! -d "node_modules" ]; then
    echo "正在安装项目依赖..."
    npm install
fi

# 确保TypeScript已编译
if [ ! -d "dist" ]; then
    echo "正在编译TypeScript..."
    npm run build
fi

# 运行测试
echo "开始运行测试..."
echo ""

npm test

# 检查退出码
if [ $? -eq 0 ]; then
    echo ""
    echo "========================================"
    echo "  所有测试通过!"
    echo "========================================"
else
    echo ""
    echo "========================================"
    echo "  测试失败，请检查上方输出"
    echo "========================================"
    exit 1
fi
