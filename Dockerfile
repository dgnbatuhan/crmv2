FROM node:20-alpine

WORKDIR /app

# Frontend dependencies
COPY package.json package-lock.json ./
RUN npm ci

# Copy source
COPY . .

# Build TypeScript and Vite
RUN npm run build

# Serve with a simple static server
RUN npm install -g serve

EXPOSE 5173

CMD ["serve", "-s", "dist", "-l", "5173"]
