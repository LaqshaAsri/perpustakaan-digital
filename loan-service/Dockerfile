# Stage 1: Build
FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm install --omit=dev

# Stage 2: Runner minimal
FROM node:20-alpine
WORKDIR /app
COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node . .
# Jalankan sebagai non-root user
USER node
ENV PORT=3001 APP_ENV=production
EXPOSE 3001
CMD ["node", "server.js"]
