FROM node:22-alpine

WORKDIR /app

# Copy package manifests
COPY package.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/

# Install dependencies
RUN npm --prefix server install && npm --prefix client install

# Copy source code
COPY server ./server
COPY client ./client

# Build frontend and backend
RUN npm --prefix client run build && npm --prefix server run build

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000

CMD ["node", "server/dist/index.js"]
