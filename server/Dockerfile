FROM node:20-alpine

WORKDIR /app

# Backend dependencies
COPY package.json package-lock.json ./
RUN npm ci --only=production

# Migration and seed scripts
COPY src ./src

# Create data directory for SQLite
RUN mkdir -p /app/data

# Run migration
RUN node src/db/migrate.js

EXPOSE 4001

CMD ["node", "src/app.js"]
