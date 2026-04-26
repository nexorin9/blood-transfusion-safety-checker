# 输血安全规则核查系统 - Docker 配置
FROM node:18-alpine

# 设置工作目录
WORKDIR /app

# 复制 package 文件
COPY package*.json ./

# 安装依赖
RUN npm install --production

# 复制项目文件
COPY . .

# 创建必要的目录
RUN mkdir -p data logs output config rules

# 暴露端口（API Server）
EXPOSE 3000

# 默认命令
CMD ["node", "bin/cli.js", "--help"]

# 辅助命令说明
# 构建镜像: docker build -t transfusion-check .
# 运行容器: docker run -p 3000:3000 -v ./config:/app/config transfusion-check
# 运行 CLI: docker run -v ./data:/app/data transfusion-check transfusion-check --request /app/data/sample-requests.csv
