FROM node:22-alpine AS build
WORKDIR /app
COPY . .
RUN npm ci --workspace @majitrack/frontend
RUN npm run build --workspace @majitrack/frontend

FROM nginx:1.27-alpine
COPY --from=build /app/frontend/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
