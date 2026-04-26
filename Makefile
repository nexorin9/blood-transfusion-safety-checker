# 输血安全规则核查系统 - Makefile

.PHONY: help install build test run clean lint doctor init benchmark docker-build docker-up docker-down

# 默认目标
help:
	@echo "输血安全规则核查系统 - 可用命令"
	@echo ""
	@echo "  make install       安装依赖 (npm install)"
	@echo "  make build        编译 TypeScript (npm run build)"
	@echo "  make test         运行测试 (npm run test)"
	@echo "  make run          运行 CLI (transfusion-check --help)"
	@echo "  make clean        清理临时文件"
	@echo "  make lint         类型检查"
	@echo "  make doctor       系统健康检查"
	@echo "  make init         初始化配置文件"
	@echo "  make benchmark    运行性能基准测试"
	@echo "  make docker-build 构建 Docker 镜像"
	@echo "  make docker-up    启动 Docker 服务"
	@echo "  make docker-down  停止 Docker 服务"

# 安装依赖
install:
	npm install

# 编译
build:
	npm run build

# 测试
test:
	npm run test

# 运行 CLI
run:
	node bin/cli.js --help

# 清理临时文件
clean:
	rm -rf dist/ build/ coverage/ *.log
	rm -rf .cache/ .pytest_cache/ .mypy_cache/ .ruff_cache/
	rm -rf __pycache__/ *.pyc *.pyo
	rm -rf node_modules/.cache/
	find . -name "*.tmp" -delete
	find . -name "*.temp" -delete
	find . -name "*.swp" -delete
	find . -name "*.swo" -delete

# 类型检查
lint:
	npx tsc --noEmit

# 系统健康检查
doctor:
	node bin/cli.js doctor

# 初始化配置
init:
	node bin/cli.js init --yes

# 性能基准测试
benchmark:
	npx ts-node bench/benchmark.ts

# Docker 构建
docker-build:
	docker build -t transfusion-check .

# Docker 启动
docker-up:
	docker-compose up -d

# Docker 停止
docker-down:
	docker-compose down

# Docker 构建并启动
docker: docker-build docker-up
