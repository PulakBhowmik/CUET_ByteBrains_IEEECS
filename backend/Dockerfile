FROM node:20-alpine

ENV NODE_ENV=production \
    PORT=3000

WORKDIR /app

# Install only production deps for a smaller image.
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy source.
COPY src ./src

EXPOSE 3000

# Run as the unprivileged node user that the base image ships with.
USER node

CMD ["node", "src/server.js"]
