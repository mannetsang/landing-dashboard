# Cloud Run image for the Superhairpieces landing page dashboard.
FROM node:20-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY config ./config
COPY public ./public
COPY src ./src
COPY server.js ./
USER node
# Cloud Run sets $PORT (default 8080); server.js listens on it.
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server.js"]
