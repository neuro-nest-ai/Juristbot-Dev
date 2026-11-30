# Stage 1: Build the Vite React app

FROM node:20.14.0-alpine AS build

WORKDIR /app

# Copy only package files to cache deps
COPY package*.json ./

RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

# Copy source and build
COPY . .

# Which .env file to build with: "prod" (.env.prod) or "dev" (.env.dev)
#   docker build -t juristbot-admin .                                -> production
#   docker build --build-arg BUILD_ENV=dev -t juristbot-admin-dev .  -> dev
ARG BUILD_ENV=prod
RUN npm run build:${BUILD_ENV}

# Stage 2: Serve the build with Nginx

FROM nginx:alpine

WORKDIR /usr/share/nginx/html

# Remove nginx's default welcome page, then copy the build output
RUN rm -rf ./*
COPY --from=build /app/build ./

COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]