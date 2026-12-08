# ================================
# Stage 1: Build
# ================================
FROM node:22-alpine AS build

WORKDIR /app

ARG VITE_API_URL=/api
ENV VITE_API_URL=${VITE_API_URL}

# Copy package files dan install dependencies
COPY package*.json ./
RUN npm install

# Copy source code
COPY . .

# Build untuk production
RUN npm run build

# ================================
# Stage 2: Production (Nginx)
# ================================
FROM nginx:alpine AS production

# Copy hasil build ke folder nginx
COPY --from=build /app/dist /usr/share/nginx/html

# Copy konfigurasi nginx custom
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
