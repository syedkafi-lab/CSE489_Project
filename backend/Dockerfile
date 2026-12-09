FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm ci
COPY src ./src
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S nexaops && adduser -S nexaops -G nexaops
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
COPY migrations ./migrations
RUN mkdir -p /app/uploads_isolated && chown -R nexaops:nexaops /app
USER nexaops
EXPOSE 8080
CMD ["node", "dist/server.js"]
