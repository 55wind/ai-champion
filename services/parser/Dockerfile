FROM node:22-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
# 잠금 파일로 의존성 버전을 고정한다(§9.3).
RUN npm ci --omit=dev && npm cache clean --force
COPY server.mjs main.mjs ./
USER node
EXPOSE 8080
ENV PORT=8080
CMD ["node", "main.mjs"]
