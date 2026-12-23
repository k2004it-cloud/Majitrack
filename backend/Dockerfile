FROM node:22-alpine
WORKDIR /app
COPY . .
RUN npm ci --omit=dev --workspace @majitrack/backend
RUN npm run build --workspace @majitrack/backend
ENV NODE_ENV=production
WORKDIR /app/backend
EXPOSE 3000
CMD ["node","dist/index.js"]
